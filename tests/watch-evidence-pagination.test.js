import { describe, it, expect, vi } from "vitest";
import { validatedWatchPage, watchFrontier, freshSanctionsSnapshot, readValidatedWatchPages } from "../supabase/functions/_shared/watchEvidence.ts";

import { normalizeTx } from "../supabase/functions/_shared/xrplEvents.ts";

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

describe("watch page orchestration and API version compatibility", () => {
  it.each([1, 2])("accepts a v%d validated transaction even when page-level validated is omitted", version => {
    const v2 = row(10);
    const v1 = { validated:true,tx:{...v2.tx_json,ledger_index:10,hash:v2.hash},meta:v2.meta };
    const reply = {...page([version===2 ? v2:v1]),validated:undefined};
    const parsed = check(reply);
    expect(normalizeTx(parsed.rows[0])).toMatchObject({ledgerIndex:10,tx:{hash:v2.hash,Account:account},meta:{TransactionResult:"tesSUCCESS"}});
  });
  it("rejects rows without validation when page-level validated is omitted", () => {
    expect(() => check({...page([{...row(10),validated:undefined}]),validated:undefined})).toThrow();
  });
  const scan = fetchPage => readValidatedWatchPages({address:account,from:10,to:20,fetchPage,maxPages:2,hardPageCap:3});
  it("an exhausted final page advances to end of the searched range", async () => {
    const fetchPage = vi.fn().mockResolvedValueOnce({...page([row(12)]),marker:"m"}).mockResolvedValueOnce(page([row(15)]));
    const result = await scan(fetchPage);
    expect(fetchPage.mock.calls).toEqual([[undefined],["m"]]);
    expect(result).toMatchObject({complete:true,processedTo:20});
    expect(result.rows).toHaveLength(2);
  });
  it("partial final ledger is retained for next cursor and never returned to persistence", async () => {
    const fetchPage = vi.fn().mockResolvedValueOnce({...page([row(12)]),marker:"m"}).mockResolvedValueOnce({...page([row(15)]),marker:"next"});
    const result = await scan(fetchPage);
    expect(result).toMatchObject({complete:false,processedTo:14,rows:[row(12)]});
  });
  it("a saturated first ledger never advances the cursor or emits a partial result", async () => {
    const fetchPage = vi.fn().mockImplementation(async marker => {
      const i = Number(marker??0)+1;
      return {...page([{...row(10),hash:i.toString(16).padStart(64,"0")}]),marker:String(i)};
    });
    await expect(scan(fetchPage)).rejects.toThrow(/cursor retained/);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });
  it("repeated markers or transactions refuse the entire scan", async () => {
    const a = {...page([row(12)]),marker:"m"};
    const repeated = vi.fn().mockResolvedValueOnce(a).mockResolvedValueOnce({...page([row(13)]),marker:"m"});
    await expect(scan(repeated)).rejects.toThrow(/marker repeated/);
    const duplicate = vi.fn().mockResolvedValueOnce(a).mockResolvedValueOnce(page([row(12)]));
    await expect(scan(duplicate)).rejects.toThrow(/Duplicate/);
  });
});

describe("legacy account alert evidence",()=>{
  it("never mistakes malformed or mismatched flags for a clear validated account",async()=>{
    const {validatedAlertAccount}=await import("../supabase/functions/_shared/watchEvidence.ts");
    const data={Account:account,LedgerEntryType:"AccountRoot",Flags:0};
    const result={account_data:data,ledger_index:20,validated:true};
    expect(validatedAlertAccount(result,account)).toBe(20);
    for(const bad of [{...result,validated:false},{...result,ledger_current_index:20},{...result,account_data:{...data,Account:"wrong"}},{...result,account_data:{...data,Flags:null}},{...result,account_data:{...data,Flags:"0"}},{...result,signer_lists:[{SignerQuorum:0,SignerEntries:[]}]}]) expect(()=>validatedAlertAccount(bad,account)).toThrow();
  });
  it("checks anchor and rejects stale/rollback issuer baselines",async()=>{
    const {validatedAlertLedger,advancingAlertLedger}=await import("../supabase/functions/_shared/watchEvidence.ts");
    const header={ledger_index:20,validated:true,ledger_hash:"a".repeat(64)};
    expect(validatedAlertLedger(header)).toBe(20);
    expect(()=>validatedAlertLedger({...header,ledger_hash:""})).toThrow();
    expect(()=>validatedAlertLedger({...header,ledger:{ledger_index:"19"}})).toThrow();
    expect(advancingAlertLedger(19,20)).toBe(true);
    expect(advancingAlertLedger(null,20)).toBe(true);
    expect(advancingAlertLedger(20,20)).toBe(false);
    expect(advancingAlertLedger(21,20)).toBe(false);
  });
});
