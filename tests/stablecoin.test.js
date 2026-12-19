import { describe, it, expect, vi } from "vitest";
import { createHash } from "node:crypto";
import {
  ASSETS, assetFor, controlMap, ammBand, bookLevels, depthLadder, compareDecimal,
  paymentProof, parseExpectation, readDepth,
} from "../api/_lib/stablecoin.js";
import { stablecoinPlanFor, parseKeys, upgradeOffer } from "../api/_lib/stablecoin-keys.js";
import { controls, payment, reconcile, report, sumDecimals } from "../api/_lib/routes/stablecoin.js";

const RL = ASSETS.rlusd;
const HASH = "A".repeat(64);
const DEST = "ra9b6JX5aPVbdJhogDDddsRAcasWg7gzC3";
const OTHER = "rBNFYYfddmaZpW8CeS3b5f6d1tjNC8Vrv4";

const res = () => ({
  headers: {}, setHeader(k, v) { this.headers[k] = v; },
  status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; },
});

// The RLUSD issuer as read on 2026-11-30 (ledger 108663160): 26 signers,
// quorum 25, two of them at weight 24.
const issuerInfo = (over = {}) => ({
  validated: true,
  account_data: { Account: RL.issuer, Flags: 0, ...over.account_data },
  account_flags: { allowTrustLineClawback: true, noFreeze: false, globalFreeze: false, requireAuthorization: false, depositAuth: true, disableMasterKey: true, defaultRipple: true, requireDestinationTag: true, ...over.account_flags },
  signer_lists: over.signer_lists ?? [{
    SignerQuorum: 25,
    SignerEntries: [24, 24, ...Array(24).fill(6.75 | 0)].map((w, i) => ({ SignerEntry: { Account: `r${String(i).padStart(3, "0")}${"x".repeat(26)}`, SignerWeight: w } })),
  }],
});

describe("issuer control map", () => {
  it("answers how many keys must agree, from the heaviest signers", () => {
    const m = controlMap(issuerInfo());
    expect(m.authorization.paths).toEqual(["MULTISIG"]);
    expect(m.authorization.signer_list).toMatchObject({ quorum: 25, signers: 26, min_signers_for_quorum: 2 });
    expect(m.answers).toEqual({ can_the_issuer_take_tokens_back: true, can_the_issuer_freeze_a_holder: true, keys_needed_to_act: 2 });
    expect(m.findings).toEqual(["CLAWBACK_ENABLED", "FREEZE_RETAINED"]);
  });

  it("flags a single key that can act", () => {
    const m = controlMap(issuerInfo({ account_flags: { disableMasterKey: false }, signer_lists: [] }));
    expect(m.authorization.one_key_can_act).toBe(true);
    expect(m.answers.keys_needed_to_act).toBe(1);
    expect(m.findings).toContain("ONE_KEY_CAN_ACT");
  });

  it("decodes raw Flags when account_flags is absent, and never claims a missing list is none", () => {
    const m = controlMap({ account_data: { Account: RL.issuer, Flags: (0x80000000 | 0x00200000 | 0x00100000) >>> 0 } });
    expect(m.powers.clawback).toBe(true);
    expect(m.powers.freeze_individual).toBe(false);
    expect(m.findings).toContain("SIGNER_LIST_UNREADABLE");
  });
});

describe("exit depth ladder", () => {
  const pool = { x: 1_000_000, y: 1_000_000, fee: 0.003 };

  it("stops the AMM exactly where the marginal price reaches the band", () => {
    const b = 0.02;
    const { sell, buy } = ammBand(pool, b);
    const ySell = pool.y + sell * (1 - pool.fee);
    const marginalSell = ((1 - pool.fee) * pool.x * pool.y) / ySell ** 2;
    expect(marginalSell).toBeCloseTo((pool.x / pool.y) * (1 - b), 9);
    const xBuy = (pool.x * pool.y) / (pool.y - buy);
    expect(xBuy ** 2 / ((1 - pool.fee) * pool.x * pool.y)).toBeCloseTo((pool.x / pool.y) * (1 + b), 9);
  });

  it("gives no AMM depth inside the fee", () => {
    expect(ammBand(pool, 0.001)).toMatchObject({ sell: 0, buy: 0 });
  });

  it("counts only funded book quantity within each band and reports truncation", () => {
    const bidOffers = [
      { TakerGets: "1000000000", TakerPays: { currency: RL.currency, issuer: RL.issuer, value: "1000" }, taker_gets_funded: "500000000", taker_pays_funded: { value: "500" } },
      { TakerGets: "900000000", TakerPays: { value: "1000" } },
    ];
    const askOffers = [{ TakerGets: { value: "2000" }, TakerPays: "2020000000" }];
    const book = bookLevels(bidOffers, askOffers);
    expect(book.bids.map((l) => l.coin)).toEqual([500, 1000]);
    const d = depthLadder({ amm: null, book, supply: 100_000, bookTruncated: { bids: true, asks: false } });
    expect(d.reference_source).toBe("BOOK_MID");
    const one = d.ladder.find((r) => r.band === 0.01);
    expect(one.sell.book).toBe(500);
    expect(one.buy.book).toBe(2000);
    expect(d.ladder.at(-1).sell.book).toBe(500);
    expect(d.ladder.find((r) => r.band === 0.05).sell.share_of_supply).toBe(0.5);
    expect(d.book.bids_truncated).toBe(true);
  });

  it("reads venues one after another, pinned to one ledger", async () => {
    const calls = [];
    const rpc = vi.fn(async (cmd, params) => {
      calls.push([cmd, params.ledger_index]);
      if (cmd === "ledger") return { result: { validated: true, ledger_hash: HASH, ledger_index: 9, ledger: { close_time: 1 } } };
      if (cmd === "amm_info") return { endpoint: "n", result: { amm: { account: "rAMM", amount: "2000000", amount2: { currency: RL.currency, issuer: RL.issuer, value: "2" }, trading_fee: 300 } } };
      if (cmd === "book_offers") return { result: { offers: [] } };
      return { result: { obligations: { [RL.currency]: "1e3" } } };
    });
    const r = await readDepth(RL, rpc);
    expect(r.supply_on_xrpl).toBe("1000");
    expect(r.depth.amm).toMatchObject({ xrp: 2, coin: 2, trading_fee: 0.003 });
    expect(calls.slice(1).every(([, i]) => i === 9)).toBe(true);
  });
});

describe("payment proof", () => {
  const tx = (over = {}) => ({
    validated: true, hash: HASH, ledger_index: 5,
    tx_json: { TransactionType: "Payment", Account: OTHER, Destination: DEST, DestinationTag: 7, Flags: 0, ...over.tx },
    meta: { TransactionResult: "tesSUCCESS", delivered_amount: { currency: RL.currency, issuer: RL.issuer, value: "1250.5" }, ...over.meta },
  });

  it("compares money exactly", () => {
    expect(compareDecimal("1250.50", "1250.5")).toBe(0);
    expect(compareDecimal("0.1", "0.09999999999999999")).toBe(1);
    expect(sumDecimals(["0.1", "0.2", "1e2"])).toBe("100.3");
  });

  it.each([
    [{ amount: "1250.50", destination: DEST, tag: 7 }, {}, "PAID_IN_FULL"],
    [{ amount: "1300" }, {}, "UNDERPAID"],
    [{ amount: "1000" }, {}, "OVERPAID"],
    [{ destination: OTHER }, {}, "WRONG_DESTINATION"],
    [{ tag: 8 }, {}, "WRONG_TAG"],
    [{}, { meta: { delivered_amount: { currency: RL.currency, issuer: OTHER, value: "1250.5" } } }, "LOOKALIKE_ISSUER"],
    [{}, { meta: { delivered_amount: "1000000" } }, "WRONG_ASSET"],
    [{}, { meta: { TransactionResult: "tecPATH_DRY", delivered_amount: undefined } }, "FAILED"],
    [{}, { tx: { TransactionType: "OfferCreate" } }, "NOT_A_PAYMENT"],
  ])("expected %j with %j → %s", (expected, over, verdict) => {
    expect(paymentProof(tx(over), RL, expected).verdict).toBe(verdict);
  });

  it("refuses an unvalidated transaction and notes the partial-payment flag", () => {
    expect(paymentProof({ ...tx(), validated: false }, RL).verdict).toBe("NOT_VALIDATED");
    expect(paymentProof(tx({ tx: { Flags: 0x00020000 } }), RL, { amount: "1250.5" }).findings).toContain("PARTIAL_PAYMENT_FLAG");
  });

  it("validates what a caller expects", () => {
    const ok = (a) => a === DEST;
    expect(parseExpectation({ amount: "12.50", destination: DEST, tag: "0" }, ok).expected).toEqual({ amount: "12.5", destination: DEST, tag: 0 });
    for (const bad of [{ amount: "-1" }, { amount: "1e9" }, { destination: "x" }, { tag: "4294967296" }]) expect(parseExpectation(bad, ok).error).toBeTruthy();
  });
});

describe("plans and paid routes", () => {
  const token = "nsh_stc_" + "k".repeat(30);
  const env = { STABLECOIN_API_KEYS: `team:${createHash("sha256").update(token).digest("hex")},bogus:zz` };

  it("resolves a key to its plan without storing the key", () => {
    expect(parseKeys(env.STABLECOIN_API_KEYS)).toHaveLength(1);
    expect(stablecoinPlanFor({ headers: {} }, env)).toBe("free");
    expect(stablecoinPlanFor({ headers: { authorization: `Bearer ${token}` } }, env)).toBe("team");
    expect(stablecoinPlanFor({ headers: { authorization: "Bearer nsh_stc_" + "z".repeat(30) } }, env)).toBeNull();
    expect(upgradeOffer("builder").plans.map((p) => p.id)).toEqual(["team", "institution"]);
  });

  it("answers 402 with how to buy for paid routes without a key", async () => {
    const a = res();
    await reconcile({ method: "POST", headers: {}, body: { asset: "rlusd", payments: [] } }, a);
    expect(a.code).toBe(402);
    expect(a.body.upgrade.plans).toHaveLength(3);
    const b = res();
    await report({ method: "GET", headers: {}, query: { asset: "rlusd" } }, b);
    expect(b.code).toBe(402);
    expect(b.body.error).toContain("institutions@noshashi.app");
    expect(b.body.error).not.toMatch(/immediately|buy by card/i);
    expect(b.body.upgrade.compare_url).toBe("https://www.noshashi.app/stablecoins/#plans");
  });

  it("validates free payment checks before reading the ledger", async () => {
    const rpc = vi.fn();
    const a = res();
    await payment({ method: "GET", headers: {}, query: { asset: "rlusd", hash: "nope" } }, a, { rpc });
    expect(a.code).toBe(400);
    const b = res();
    await payment({ method: "GET", headers: {}, query: { asset: "tether", hash: HASH } }, b, { rpc });
    expect(b.code).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    expect(assetFor("RLUSD")).toBe(RL);
  });

  it("returns controls with a receipt and limitation", async () => {
    const rpc = vi.fn(async (cmd) => cmd === "ledger"
      ? { result: { validated: true, ledger_hash: HASH, ledger_index: 9, ledger: { close_time: 1 } } }
      : { endpoint: "https://node", result: issuerInfo() });
    const a = res();
    await controls({ method: "GET", headers: {}, query: { asset: "rlusd" } }, a, { rpc });
    expect(a.code).toBe(200);
    expect(a.body.answers.keys_needed_to_act).toBe(2);
    expect(a.body.receipt.digest).toMatch(/^[A-F0-9]{64}$/);
    expect(a.body.limitation).toMatch(/one validated ledger/);
  });
});
