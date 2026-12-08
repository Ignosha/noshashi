import { describe, it, expect } from "vitest";
import handler, { screen } from "../api/_lib/routes/xrp-corridor.js";
import { assetFor } from "../api/_lib/stablecoin.js";
import { receiptFor } from "../api/_lib/asset-risk-receipt.js";

const {currency, issuer} = assetFor("rlusd");
const hash = "A".repeat(64), index = 108_999_999;
const coin = (value) => ({currency, issuer, value});
const offer = (Account, funds, price = "10000000") => ({
  Account, TakerGets: coin("10"), TakerPays: price,
  ...(funds === undefined ? {} : { owner_funds: funds }),
});
function fakeRpc({age = 4, bookIndex = index, bookHash = hash} = {}) {
  return async (cmd, params) => {
    const endpoint = "https://ledger.example";
    if (cmd === "ledger") {
      expect(params.ledger_index).toBe("validated");
      return { endpoint, result: { ledger_index: index, ledger_hash: hash, validated: true,
        ledger: { close_time: Math.floor(Date.now()/1000) - 946684800 - age } } };
    }
    expect(cmd).toBe("book_offers");
    expect(params).toMatchObject({taker_gets: {currency, issuer}, taker_pays: {currency: "XRP"}, ledger_index: index});
    return { endpoint, result: { ledger_index: bookIndex, ledger_hash: bookHash, offers: [offer("maker1","10")] } };
  };
}
async function call(query, rpc, method = "GET") {
  const r = { headers: {}, setHeader(k,v){this.headers[k]=v;}, status(code){this.code=code;return this;}, json(body){this.body=body;return this;} };
  await handler({method, query, headers:{}}, r, {rpc});
  return r;
}

describe("live corridor market screen", () => {
  it("excludes unfunded, repeat maker and out-of-band offers", () => {
    const result = screen([offer("maker1","3"), offer("maker1","10"), offer("maker2"),
      offer("maker3","10","11000000"), {...offer("lookalike","10"),TakerGets:{...coin("10"),issuer:"other"}},
      {...offer("maker4","10"),taker_gets_funded:coin("2.5")}], 6, 100);
    expect(result).toMatchObject({ status:"TARGET_NOT_MET_IN_OBSERVED_BOOK", observed_depth_rlusd_whole:5, eligible_makers:2 });
  });
  it("never treats missing explicit funding as a shortfall", () => {
    expect(screen([offer("maker1")], 1, 100)).toMatchObject({status:"INSUFFICIENT_DATA", observed_depth_rlusd_whole:null});
  });
  it("returns live evidence but does not establish bank readiness", async () => {
    const {code,body} = await call({targetRlusd:"5",bandBps:"100"}, fakeRpc());
    const {receipt,...report}=body;
    expect(code).toBe(200);
    expect(report).toMatchObject({mode:"live", corridor_status:"UNVERIFIED", market_screen:{status:"VISIBLE_DEPTH_MEETS_TARGET"}});
    expect(receipt.digest).toBe(await receiptFor(report));
  });
  it("rejects stale or mismatched market snapshots", async () => {
    const r = await call({}, fakeRpc({age:95}));
    const s = await call({}, fakeRpc({bookIndex:index-1}));
    const t = await call({}, fakeRpc({bookHash:"B".repeat(64)}));
    expect([r.code,s.code,t.code]).toEqual([503,503,503]);
  });
  it("rejects invalid input and non-GET without calling XRPL", async () => {
    const bad = () => {throw Error("unexpected RPC call");};
    expect((await call({targetRlusd:"5e6"},bad)).code).toBe(400);
    expect((await call({},bad,"POST")).code).toBe(405);
  });
});
