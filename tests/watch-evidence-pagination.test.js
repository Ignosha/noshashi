import { describe, it, expect } from "vitest";
import { validatedWatchPage, watchFrontier, freshSanctionsSnapshot } from "../supabase/functions/_shared/watchEvidence.ts";

const account = "rsoLo2S1kiGeCcn6hCUXVrCpGMWLrRrLZz";
const row = (index) => ({ hash: index.toString(16).padStart(64,"0"), validated:true, ledger_index:index, tx_json:{Account:account,TransactionType:"Payment"},meta:{TransactionResult:"tesSUCCESS"} });
const page = (txs) => ({account,ledger_index_min:10,ledger_index_max:20,validated:true,transactions:txs});
const check = (reply, previous=9) => validatedWatchPage(reply,account,10,20,previous);

describe("watch coverage is fail-closed", () => {
  it("allows a validated genuinely empty range", () => expect(check(page([]))).toMatchObject({lastLedger:9,rows:[]}));
  it.each([
    { account: "wrong" }, { ledger_index_min:11 }, { ledger_index_max:19 }, { validated:false }, { transactions:null },
  ])("rejects missing or unbound coverage %j", bad => expect(() => check({...page([row(10)]),...bad})).toThrow());
  it("rejects unvalidated/malformed/out-of-order rows", () => {
    for (const txs of [[{...row(10),validated:false}], [{...row(10),hash:""}], [row(12),row(11)], [row(21)]]) expect(() => check(page(txs))).toThrow();
    expect(() => check(page([row(11)]),12)).toThrow();
  });
  it("rejects empty paginated responses", () => expect(() => check({...page([]),marker:"m"})).toThrow());
  it("only records complete prior ledgers and never skips a saturated first ledger", () => {
    expect(watchFrontier(10,20,15,false)).toBe(14);
    expect(watchFrontier(10,20,15,true)).toBe(20);
    expect(() => watchFrontier(10,20,10,false)).toThrow(/cursor retained/);
  });
});

describe("sanctions evidence freshness is not clearance", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  it("requires a successful nonempty snapshot within local policy", () => {
    expect(freshSanctionsSnapshot("2026-12-24T12:00:00Z",10,now)).toBe(true);
    for (const asOf of [null,"nonsense","2026-12-24T00:00:00Z","2026-12-26T00:00:00Z"]) expect(freshSanctionsSnapshot(asOf,10,now)).toBe(false);
    expect(freshSanctionsSnapshot("2026-12-25T11:00:00Z",0,now)).toBe(false);
  });
});
