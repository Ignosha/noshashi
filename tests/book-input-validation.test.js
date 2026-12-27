import { afterEach, describe, expect, it, vi } from "vitest";
import bookHandler from "../api/_lib/routes/book.js";
import { assembleBook, requireOffers, toLevels } from "../api/_lib/book.js";

const address = "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const offer = { TakerGets: { currency: "USD", issuer: address, value: "10" }, TakerPays: "10000000" };

afterEach(() => vi.unstubAllGlobals());

describe("order-book input validation", () => {
  it.each([null, undefined, {}, "not an array", 42])("handles incorrect helper input %s without throwing", value => {
    expect(toLevels(value, false)).toEqual([]);
    expect(() => assembleBook(value, [], 123)).toThrow(/Invalid order-book offers/);
  });

  it("keeps genuinely empty and malformed books distinct", () => {
    expect(assembleBook([], [], 123).bids).toEqual([]);
    expect(requireOffers([offer])).toEqual([offer]);
    expect(() => assembleBook([null], [], 123)).toThrow(/Invalid order-book offers/);
    expect(() => assembleBook([{}], [], 123)).toThrow(/Invalid order-book offers/);
    expect(() => assembleBook([{ TakerGets: null, TakerPays: "100" }], [], 123)).toThrow(/Invalid order-book offers/);
  });

  async function invoke(offers, format) {
    const statuses = [];
    vi.stubGlobal("fetch", vi.fn(async (_url, opts) => {
      const request = JSON.parse(opts.body);
      return new Response(JSON.stringify({ result: request.method === "ledger"
        ? { status: "success", validated: true, ledger_index: 32570, ledger_hash: "A".repeat(64), ledger: { close_time: 800000000 } }
        : { status: "success", ledger_index: 32570, validated: true, ...(offers === undefined ? {} : { offers }) }
      }), { status: 200 });
    }));
    const res = { headers: {}, setHeader(k,v){this.headers[k]=v;}, status(code){statuses.push(code);return this;}, json(body){this.body=body;return this;} };
    await bookHandler({ method: "GET", query: { currency:"USD", issuer:"rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B", ...(format ? {format}: {}) }, headers:{} },res);
    return { code: statuses.at(-1), ...res };
  }

  it.each([null, undefined, {}, [null]])("fails closed at public route for malformed offer list %s", async value => {
    for (const format of [undefined, "raw"]) {
      const r = await invoke(value, format);
      expect(r.code).toBe(502);
      expect(r.headers["Cache-Control"]).toBe("no-store");
      expect(r.body.quoted).toBeUndefined();
    }
  });

  it("still returns an observed empty book", async () => {
    const r = await invoke([]);
    expect(r.code).toBe(200);
    expect(r.body.offers_read).toEqual({ bids:0, asks:0 });
    expect(r.body.fillable).toEqual({ bid:0, ask:0 });
  });
});
