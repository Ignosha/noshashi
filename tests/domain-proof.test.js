import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { rippleRpcWithSource } from "../api/_lib/authority.js";
import { canonical, receiptFor } from "../api/_lib/asset-risk-receipt.js";
import { credentialStatus, judge, overall, partiesOf } from "../api/_lib/domain-proof.js";
import domainProof from "../api/_lib/routes/domain-proof.js";
import { admission, credentialFromEntry, domainFromEntry } from "../supabase/functions/_shared/ledgerRegistry.ts";

vi.mock("../api/_lib/authority.js", async (original) => ({ ...(await original()), rippleRpcWithSource: vi.fn() }));

const live = JSON.parse(readFileSync(new URL("./fixtures/domain-proof-live.json", import.meta.url), "utf8"));
const endpoint = live.cases.filled.body.read_from[0];

/** Answer from the recorded mainnet replies, refusals included. */
const replay = (edit = (r) => r) => async (command, params) => {
  const recorded = live.rpc[JSON.stringify([command, params])];
  if (!recorded) throw new Error(`Not recorded: ${command} ${JSON.stringify(params)}`);
  const result = edit(structuredClone(recorded), command);
  if (result.error) throw Object.assign(new Error(result.error), { code: result.error });
  return { result, endpoint };
};

let caller = 0;
async function ask(query) {
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await domainProof({ method: "GET", query, headers: { "x-forwarded-for": `10.0.0.${caller++}` } }, res);
  return res;
}
beforeEach(() => {
  rippleRpcWithSource.mockReset().mockImplementation(replay());
});

const entries = () => Object.values(live.rpc).map((r) => r.node).filter(Boolean);
const changed = live.cases.changed.query;
const domain = entries().find((n) => n.LedgerEntryType === "PermissionedDomain" && n.index === changed.domain);
const credential = entries().find((n) => n.LedgerEntryType === "Credential" && n.Subject === changed.account && n.Flags & 0x10000);

describe("domain proof, on recorded mainnet history", () => {
  it("gives the same answers and digests as when it was recorded", async () => {
    for (const [name, { query, status, body }] of Object.entries(live.cases)) {
      const res = await ask(query);
      expect(res.code, name).toBe(status);
      expect({ ...res.body, read_from: null }, name).toEqual({ ...body, read_from: null });
    }
  });

  it("agrees with the ledger: a filled trade was allowed, a refused order was not", async () => {
    const filled = (await ask(live.cases.filled.query)).body;
    expect(filled.transaction.result).toBe("tesSUCCESS");
    expect(filled.verdict).toBe("IN_DOMAIN");
    expect(filled.accounts.map((a) => a.roles)).toEqual([["SENDER"], ["FILLED_OFFER_OWNER"]]);
    const refused = (await ask(live.cases.refused.query)).body;
    expect(refused.transaction.result).toBe("tecNO_PERMISSION");
    expect(refused.verdict).toBe("NOT_IN_DOMAIN");
  });

  it("does not guess when access changed inside the ledger", async () => {
    expect((await ask(changed)).body).toMatchObject({ verdict: "UNDETERMINED", accounts: [{ basis: "CHANGED_IN_THIS_LEDGER" }] });
    expect((await ask(live.cases.after.query)).body.verdict).toBe("IN_DOMAIN");
  });

  it("digests every field except the receipt and the nodes read", async () => {
    const { receipt, read_from, ...report } = (await ask(live.cases.filled.query)).body;
    expect(read_from).toEqual([endpoint]);
    expect(receipt.digest).toBe(await receiptFor(report));
    expect(canonical(report)).toContain(report.ledger.hash);
  });

  it("never turns a failed or odd read into an answer", async () => {
    rippleRpcWithSource.mockImplementation(async (command, params) => {
      if (params.credential) throw new Error("timeout");
      return replay()(command, params);
    });
    expect((await ask(live.cases.filled.query)).code).toBe(503);
    rippleRpcWithSource.mockImplementation(replay((r, command) => (command === "ledger_entry" ? { ...r, validated: false } : r)));
    expect((await ask(live.cases.filled.query)).code).toBe(503);
    rippleRpcWithSource.mockImplementation(replay((r, command) => (command === "tx" ? { ...r, validated: false } : r)));
    expect((await ask(live.cases.filled.query)).code).toBe(409);
    rippleRpcWithSource.mockRejectedValue(Object.assign(new Error("lgrNotFound"), { code: "lgrNotFound" }));
    expect((await ask(changed)).code).toBe(404);
  });

  it("refuses incomplete input", async () => {
    for (const q of [{}, { tx: "abc" }, { domain: changed.domain, account: changed.account }, { ...changed, ledger: "-1" }, { ...changed, account: "rBad" }]) {
      expect((await ask(q)).code).toBe(400);
    }
  });
});

describe("the rule", () => {
  const { account } = changed;
  const state = (c = credential, d = domain) => ({ domain: d, held: [c] });

  it("expires a credential only once the clock is past its expiration, as rippled does", () => {
    expect(credentialStatus(credential, credential.Expiration)).toBe("VALID");
    expect(credentialStatus(credential, credential.Expiration + 1)).toBe("EXPIRED");
  });

  it("matches the desktop app's rule on the same entries", () => {
    for (const clock of [credential.Expiration - 1, credential.Expiration + 1]) {
      const shared = admission(domainFromEntry(domain), account, [credentialFromEntry(credential)], clock);
      expect(judge(account, state(), state(), clock).verdict === "IN_DOMAIN").toBe(shared.admitted);
    }
  });

  it("does not count a credential the holder never accepted", () => {
    const pending = { ...credential, Flags: 0 };
    expect(judge(account, state(pending), state(pending), 0)).toMatchObject({ verdict: "NOT_IN_DOMAIN", credentials: [{ status: "NOT_ACCEPTED" }] });
  });

  it("lets the owner in without a credential", () => {
    expect(judge(domain.Owner, state(null), state(null), 0)).toMatchObject({ verdict: "IN_DOMAIN", basis: "DOMAIN_OWNER" });
  });

  it("is undetermined when a valid credential or the domain was edited in the ledger", () => {
    const touched = { PreviousTxnID: "0".repeat(64) };
    expect(judge(account, state(), state({ ...credential, ...touched }), 0).verdict).toBe("UNDETERMINED");
    expect(judge(account, state(), state(credential, { ...domain, ...touched }), 0).verdict).toBe("UNDETERMINED");
  });

  it("needs every account, and all of them checked, for a yes", () => {
    const [yes, no, unsure] = ["IN_DOMAIN", "NOT_IN_DOMAIN", "UNDETERMINED"].map((verdict) => ({ verdict }));
    expect(overall([yes, yes])).toBe("IN_DOMAIN");
    expect(overall([yes, yes], false)).toBe("UNDETERMINED");
    expect(overall([yes, unsure])).toBe("UNDETERMINED");
    expect(overall([yes, unsure, no])).toBe("NOT_IN_DOMAIN");
    expect(overall([])).toBe("UNDETERMINED");
  });

  it("counts only offers that were filled, not ones the ledger just removed", () => {
    const [, recorded] = Object.entries(live.rpc).find(([k]) => k.includes(live.cases.filled.query.tx));
    const tx = recorded.tx_json ?? recorded;
    const meta = structuredClone(recorded.meta);
    expect(partiesOf(tx, meta)).toHaveLength(2);
    for (const w of meta.AffectedNodes) delete (w.ModifiedNode ?? w.DeletedNode)?.PreviousFields;
    expect(partiesOf(tx, meta)).toEqual([{ account: tx.Account, roles: ["SENDER"] }]);
  });
});
