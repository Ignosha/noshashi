import { commercialHistoryUnavailable, HISTORY_UNAVAILABLE } from "../ledger-provider.js";
/*
 * GET /api/v1/domain-proof?tx=<hash>
 * GET /api/v1/domain-proof?domain=<id>&account=<r…>&ledger=<index>
 *
 * Point-in-time proof of permissioned-domain access. Every read is pinned
 * to a ledger hash, so two nodes cannot mix two states in one answer. The
 * report holds only ledger facts, so asking again gives the same digest.
 */

import { rippleRpcWithSource } from "../authority.js";
import { receiptFor } from "../asset-risk-receipt.js";
import { isValidClassicAddress } from "../classic-address.js";
import { acceptedBy, hexText, iso, judge, overall, partiesOf } from "../domain-proof.js";
import { begin } from "../ledger-response.js";
import { queryOf } from "../query.js";

const HEX64 = /^[A-Fa-f0-9]{64}$/;
const MAX_ACCOUNTS = 6;
const SCOPE =
  "Whether each account met the domain's on-ledger rule when this ledger was built. It does not say who an account belongs to, " +
  "whether an issuer's off-ledger checks were sound, or whether a trade was lawful. Not legal advice.";

class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function reader() {
  const nodes = new Set();
  const call = async (command, params) => {
    const { result, endpoint } = await rippleRpcWithSource(command, params, 6000, { elsewhere: ["lgrNotFound"] });
    nodes.add(endpoint);
    return result;
  };
  /** One ledger entry at one ledger hash, or null when it was not there. */
  const entry = async (hash, selector, type) => {
    let result;
    try {
      result = await call("ledger_entry", { ...selector, ledger_hash: hash });
    } catch (error) {
      if (error?.code === "entryNotFound") return null;
      throw error;
    }
    if (result.validated !== true || result.node?.LedgerEntryType !== type) throw new Error("Unexpected ledger entry");
    return { ...result.node, index: result.index ?? result.node.index };
  };
  return { nodes, call, entry };
}

async function headerAt(read, index) {
  const result = await read.call("ledger", { ledger_index: index });
  const l = result.ledger;
  if (result.validated !== true || Number(l?.ledger_index ?? result.ledger_index) !== index ||
      !HEX64.test(l?.ledger_hash ?? "") || !HEX64.test(l?.parent_hash ?? "") ||
      !Number.isInteger(l.close_time) || !Number.isInteger(l.parent_close_time)) {
    throw new Error("Ledger header could not be verified");
  }
  return l;
}

const heldBy = (read, hash, domain, account) =>
  Promise.all(acceptedBy(domain).map((c) =>
    read.entry(hash, { credential: { subject: account, issuer: c.issuer, credential_type: c.type } }, "Credential")));

async function transaction(read, hash) {
  const result = await read.call("tx", { transaction: hash, binary: false });
  const tx = result.tx_json ?? result;
  const index = Number(result.ledger_index ?? tx.ledger_index);
  if (result.validated !== true || !Number.isSafeInteger(index) || String(result.hash ?? tx.hash).toUpperCase() !== hash ||
      typeof result.meta?.TransactionResult !== "string") {
    throw new Refusal(409, "The transaction could not be confirmed in a validated ledger.");
  }
  if (!HEX64.test(tx.DomainID ?? "") || !["OfferCreate", "Payment"].includes(tx.TransactionType)) {
    throw new Refusal(422, "This transaction did not trade or pay inside a permissioned domain.");
  }
  return { tx, meta: result.meta, index };
}

export default async function domainProof(req, res) {
  if (!begin(req, res, "domain-proof")) return;
  const q = queryOf(req);
  const text = (name) => String(q[name] ?? "").trim();
  const hash = text("tx").toUpperCase();
  let domainId = text("domain").toUpperCase();
  let index = /^\d{1,10}$/.test(text("ledger")) ? Number(text("ledger")) : 0;
  let parties = [{ account: text("account"), roles: [] }];
  if (hash ? !HEX64.test(hash) : !HEX64.test(domainId) || !isValidClassicAddress(parties[0].account) || index < 2) {
    return res.status(400).json({ error: "Send tx (a transaction hash), or domain, account and ledger together." });
  }

  const read = reader();
  try {
    let trade = null;
    if (hash) {
      const found = await transaction(read, hash);
      index = found.index;
      domainId = found.tx.DomainID.toUpperCase();
      parties = partiesOf(found.tx, found.meta);
      trade = { hash, type: found.tx.TransactionType, result: found.meta.TransactionResult, accounts_involved: parties.length };
    }
    const checked = parties.slice(0, MAX_ACCOUNTS);
    const header = await headerAt(read, index);
    const states = [header.parent_hash, header.ledger_hash];
    const domains = await Promise.all(states.map((h) => read.entry(h, { index: domainId }, "PermissionedDomain")));
    const accounts = [];
    for (const { account, roles } of checked) {
      const held = await Promise.all(states.map((h, n) => heldBy(read, h, domains[n], account)));
      const answer = judge(account, { domain: domains[0], held: held[0] }, { domain: domains[1], held: held[1] }, header.parent_close_time);
      accounts.push(roles.length ? { ...answer, roles } : answer);
    }
    const complete = checked.length === parties.length;
    const domain = domains[0] ?? domains[1];
    const report = {
      schema: "noshashi.domain-proof.v1",
      network: "XRPL Mainnet",
      verdict: overall(accounts, complete),
      domain: {
        id: domainId,
        existed: Boolean(domain),
        owner: domain?.Owner ?? null,
        accepts: acceptedBy(domain).map((c) => ({ issuer: c.issuer, credential_type: hexText(c.type), credential_type_hex: c.type })),
      },
      ledger: {
        index,
        hash: header.ledger_hash,
        parent_hash: header.parent_hash,
        closed_at: iso(header.close_time),
        expiry_judged_at: iso(header.parent_close_time),
      },
      transaction: trade,
      accounts,
      complete,
      scope: SCOPE,
    };
    return res.status(200).json({
      ...report,
      receipt: { algorithm: "SHA-256", digest: await receiptFor(report), covers: "every field except receipt and read_from" },
      read_from: [...read.nodes].sort(),
    });
  } catch (error) {
    if (error instanceof Refusal) return res.status(error.status).json({ error: error.message });
    if (commercialHistoryUnavailable(error)) return res.status(503).json({ status: "UNRESOLVED", code: "HISTORY_UNAVAILABLE", complete: false, error: HISTORY_UNAVAILABLE });
    if (error?.code === "txnNotFound") return res.status(404).json({ error: "Transaction not found on the public nodes we read." });
    if (error?.code === "lgrNotFound") return res.status(404).json({ error: "None of the public nodes we read holds that ledger." });
    return res.status(503).json({ error: "The ledger could not be read in full, so there is no finding. Try again shortly." });
  }
}
