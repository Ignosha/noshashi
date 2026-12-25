import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { loadPolicy } from "./guard.ts";
import { issueHybridPassport, verifyHybridPassport } from "./hybrid-passport.ts";
import { gather } from "./ledger.ts";
import { checkRequest } from "./server.ts";

const hash = "A".repeat(64), other = "B".repeat(64);
const policy = loadPolicy({ ...JSON.parse(readFileSync(new URL("./policy.example.json", import.meta.url))), mode: "enforce" });
const payment = { TransactionType: "Payment", Account: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
  Destination: "rrpNnNLKrartuEqfJGpqyDwPj1AFPg9vn1", Amount: "1000000", DestinationTag: 4, Fee: "12", Sequence: 1, SigningPubKey: "" };
const servers = ["https://one.invalid/private", "https://two.invalid/private"];
afterEach(() => vi.unstubAllGlobals());

function assess(change = () => {}, tx = payment, nodes = servers) {
  const anchor = { validated: true, ledger_index: 100000000, ledger_hash: hash };
  vi.stubGlobal("fetch", async (url, options) => {
    if (options.redirect !== "error") throw new Error("Unpinned redirect policy");
    if (!options.body) {
      const sanctions = url.includes("/sanctions?");
      const result = sanctions ? { list: "OFAC SDN", list_as_of: new Date().toISOString(), listed: 1, hits: [] }
        : { registry: "NOSHASHI shared scam registry", hits: [] };
      change(sanctions ? "sanctions" : "threats", result);
      return Response.json(result);
    }
    const { method, params: [params] } = JSON.parse(options.body);
    const result = {
      ledger: { ...anchor, ledger: { close_time: Math.floor(Date.now() / 1000) - 946684800 } },
      server_info: { info: { network_id: 0, validated_ledger: { age: 0, seq: 100000000, reserve_base_xrp: 1 } } },
      simulate: { engine_result: "tesSUCCESS", ledger_index: 100000001 },
      account_info: { ...anchor, account_data: { Account: params.account, Flags: 0 } },
      account_tx: { account: params.account, validated: true, transactions: [{ validated: true, ledger_index: 100,
        tx: { Account: payment.Account }, meta: { AffectedNodes: [
          { CreatedNode: { LedgerEntryType: "AccountRoot", NewFields: { Account: payment.Destination } } },
        ] } }] },
    }[method];
    if (method === "account_info" && params.ledger_hash !== hash) throw new Error("Unpinned account");
    change(method, result, url, params);
    return Response.json({ result });
  });
  return checkRequest({ tx_json: tx }, { policy, policyHash: "test", now: () => new Date(),
    gather: input => gather(input, { servers: nodes, noshashiApi: "https://api.invalid", deadlineMs: 2000 }) });
}

it("binds corroborated ledger state to both evidence signatures and omits RPC paths", async () => {
  const decision = await assess();
  expect(decision.enforced).toBe("APPROVE");
  expect(decision.receipt).toMatchObject({ ledgerIndex: 100000000, ledgerHash: hash, networkId: 0 });
  expect(JSON.stringify(decision)).not.toContain("/private");
  const ed = generateKeyPairSync("ed25519"), pq = generateKeyPairSync("ml-dsa-65");
  const keys = { ed25519: ed.publicKey, mlDsa65: pq.publicKey };
  const passport = issueHybridPassport(decision, { ed25519: ed.privateKey, mlDsa65: pq.privateKey }, keys);
  expect(verifyHybridPassport(passport, keys)).toBe(true);
  expect(verifyHybridPassport({ ...passport, receipt: { ...passport.receipt, ledgerHash: other } }, keys)).toBe(false);
});

it.each([
  ["account_info", { ledger_hash: other }], ["account_info", { validated: false }],
  ["account_info", { account_data: { Account: payment.Account, Flags: 0 } }],
  ["account_info", { account_data: { Account: payment.Destination, Flags: 131072 } }],
  ["account_info", { error: "actNotFound" }], ["account_info", { ledger_index: 99 }],
  ["account_tx", { validated: false }], ["account_tx", { account: payment.Account }],
  ["simulate", { engine_result: "telCAN_NOT_QUEUE" }], ["simulate", { engine_result: "terQUEUED" }],
  ["simulate", { ledger_index: 50 }], ["simulate", { engine_result: "tesSomething" }],
  ["simulate", { engine_result: ["tesSUCCESS"] }], ["simulate", { engine_result: "unknown" }],
  ["sanctions", { hits: undefined }], ["sanctions", { list_as_of: "2020-01-01T00:00:00Z" }],
  ["threats", { hits: null }], ["threats", { hits: [{ address: payment.Account }] }],
])("withholds approval on invalid %s evidence %j", async (method, fields) => {
  const decision = await assess((m, result, url) => {
    if (method === m && (m !== "account_info" || url === servers[1])) Object.assign(result, fields);
  });
  expect(decision.enforced).toBe("RETRY");
});

it("requires distinct hosts and corroborates issuer controls independently", async () => {
  expect((await assess(undefined, payment, [servers[0], "https://one.invalid:8443"])).enforced).toBe("RETRY");
  const issuer = policy.acceptedIssuers.RLUSD[0];
  const decision = await assess((m, result, url, params) => {
    if (m === "account_info" && params.account === issuer && url === servers[1]) result.ledger_hash = other;
  }, { ...payment, Amount: { currency: "524C555344000000000000000000000000000000", issuer, value: "1" } });
  expect(decision.enforced).toBe("RETRY");
  expect(decision.findings.map(f => f.id)).toContain("issuer_unread_" + issuer);
});


it("flags limited history for operator review without inventing a funder", async () => {
  const decision = await assess((m, result) => { if (m === "account_tx") result.transactions = []; });
  expect(decision.enforced).toBe("REJECT");
  expect(decision.findings.map(f => f.id)).toContain("funding_history_limited");
});


it.each(["network", "missing network", "reserve"])("refuses inconsistent %s evidence", async condition => {
  const d = await assess((method, result, url) => {
    if (method !== "server_info" || url !== servers[1]) return;
    if (condition === "network") result.info.network_id = 1;
    if (condition === "missing network") delete result.info.network_id;
    if (condition === "reserve") result.info.validated_ledger.reserve_base_xrp = 10;
  });
  expect(d.enforced).toBe("RETRY");
});

it("withholds approval for two sources on the same foreign network", async () => {
  let simulated = false;
  const d = await assess((method, result) => {
    if (method === "server_info") result.info.network_id = 1;
    if (method === "simulate") simulated = true;
  });
  expect(d.enforced).toBe("RETRY");
  expect(simulated).toBe(false);
});

it("does not treat a fully-qualified hostname spelling as an independent source", async () => {
  expect((await assess(undefined, payment, [servers[0], "https://one.invalid.:8443"])).enforced).toBe("RETRY");
});

it.each([0, 1025])("refuses a NetworkID field (%i) on a Mainnet-only pre-sign request", async networkId => {
  let rpcSeen = false;
  const d = await assess(() => { rpcSeen = true; }, { ...payment, NetworkID: networkId });
  expect(d.enforced).not.toBe("APPROVE");
  expect(rpcSeen).toBe(false);
});

it("withholds approval before reading a cleartext evidence source", async () => {
  let rpcSeen = false;
  const d = await assess(() => { rpcSeen = true; }, payment, [servers[0], "http://two.invalid/"]);
  expect(d.enforced).toBe("RETRY");
  expect(rpcSeen).toBe(false);
});

it("withholds approval if process-wide TLS certificate verification is disabled", async () => {
  vi.stubEnv("NODE_TLS_REJECT_UNAUTHORIZED", "0");
  let rpcSeen = false;
  try {
    const d = await assess(() => { rpcSeen = true; });
    expect(d.enforced).toBe("RETRY");
    expect(rpcSeen).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});
