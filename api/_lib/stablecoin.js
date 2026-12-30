/*
 * The Stablecoin Desk: what a team holding, accepting or listing an XRPL
 * stablecoin needs to know, read from validated ledger state.
 *
 *   controlMap()   what the issuer can do to a holder's balance, and how
 *                  many keys have to agree before it can.
 *   depthLadder()  how much of the coin can actually be exchanged for XRP
 *                  on the ledger before the price moves by a given amount,
 *                  across the AMM pool and the funded order book.
 *   paymentProof() whether one transaction paid an invoice: the right
 *                  coin from the right issuer, to the right account and
 *                  tag, for the full amount.
 *
 * Pure except the read* functions, which do the ledger reads. Money in
 * payment proof is compared as exact decimal strings. Depth is an
 * estimate in floating point and says so: it describes the venues at one
 * ledger, not an executable quote.
 */

import { rippleRpcWithSource, minimumSignersForQuorum, signerListOf } from "./authority.js";
import { decimal } from "./rlusd.js";
import { parseAmount } from "./delivered.js";

export const STABLECOIN_SCHEMA = "noshashi.stablecoin.v1";

/**
 * Coins the desk reads. Only identities the issuer has published are
 * listed, with the page that publishes them.
 */
export const ASSETS = Object.freeze({
  rlusd: Object.freeze({
    id: "rlusd",
    symbol: "RLUSD",
    name: "Ripple USD",
    issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De",
    currency: "524C555344000000000000000000000000000000",
    identity_source: "https://docs.ripple.com/products/stablecoin/overview/token-addresses",
  }),
  usdc: Object.freeze({
    id: "usdc",
    symbol: "USDC",
    name: "USD Coin",
    issuer: "rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE",
    currency: "5553444300000000000000000000000000000000",
    identity_source: "https://ripple.com/ripple-press/ripple-and-circle-launch-usdc-on-the-xrp-ledger/",
  }),
});

export function assetFor(id) {
  const key = String(id ?? "rlusd").trim().toLowerCase();
  return Object.hasOwn(ASSETS, key) ? ASSETS[key] : null;
}

/** Price-impact bands for the depth ladder. Chosen parameters, stated in every output. */
export const BANDS = Object.freeze([0.0025, 0.005, 0.01, 0.02, 0.05]);

/* ── Issuer control map ───────────────────────────────────────────── */

// AccountRoot flags, used when a server does not return account_flags.
const F = {
  defaultRipple: 0x00800000,
  depositAuth: 0x01000000,
  disableMasterKey: 0x00100000,
  globalFreeze: 0x00400000,
  noFreeze: 0x00200000,
  requireAuthorization: 0x00040000,
  requireDestinationTag: 0x00020000,
  allowTrustLineClawback: 0x80000000,
};

export function flagsOf(info) {
  const named = info?.account_flags;
  const raw = Number(info?.account_data?.Flags);
  const read = (name) =>
    named && typeof named[name] === "boolean" ? named[name] : Number.isInteger(raw) ? (raw & F[name]) >>> 0 !== 0 : null;
  return Object.fromEntries(Object.keys(F).map((k) => [k, read(k)]));
}

/**
 * What the issuer can do and who has to agree. `info` is an account_info
 * result requested with signer_lists: true.
 */
export function controlMap(info) {
  const flags = flagsOf(info);
  const { list, unreadable } = signerListOf(info);
  const signers = (list?.SignerEntries ?? [])
    .map((e) => ({ account: e.SignerEntry?.Account, weight: Number(e.SignerEntry?.SignerWeight) }))
    .filter((s) => typeof s.account === "string" && Number.isInteger(s.weight) && s.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.account.localeCompare(b.account));
  const quorum = list ? Number(list.SignerQuorum) : null;
  const totalWeight = signers.reduce((a, s) => a + s.weight, 0);
  const minSigners = list && Number.isInteger(quorum) ? minimumSignersForQuorum(signers, quorum) : null;
  const regularKey = info?.account_data?.RegularKey ?? null;

  // Every way a transaction from the issuer can be authorized today.
  const authorizers = [];
  if (flags.disableMasterKey === false) authorizers.push("MASTER_KEY");
  if (regularKey) authorizers.push("REGULAR_KEY");
  if (list) authorizers.push("MULTISIG");
  const singleKey = authorizers.includes("MASTER_KEY") || authorizers.includes("REGULAR_KEY") || minSigners === 1;

  const powers = {
    clawback: flags.allowTrustLineClawback,
    freeze_individual: flags.noFreeze === null ? null : !flags.noFreeze,
    global_freeze_possible: flags.noFreeze === null ? null : !flags.noFreeze,
    global_freeze_active: flags.globalFreeze,
    holding_needs_approval: flags.requireAuthorization,
  };

  const findings = [];
  if (powers.clawback) findings.push("CLAWBACK_ENABLED");
  if (powers.freeze_individual) findings.push("FREEZE_RETAINED");
  if (powers.global_freeze_active) findings.push("GLOBAL_FREEZE_ACTIVE");
  if (singleKey) findings.push("ONE_KEY_CAN_ACT");
  if (unreadable) findings.push("SIGNER_LIST_UNREADABLE");

  return {
    flags,
    powers,
    authorization: {
      paths: authorizers,
      master_key_disabled: flags.disableMasterKey,
      regular_key: regularKey,
      signer_list: list
        ? { quorum, total_weight: totalWeight, signers: signers.length, min_signers_for_quorum: Number.isFinite(minSigners) ? minSigners : null, entries: signers }
        : null,
      signer_list_unreadable: unreadable ?? null,
      one_key_can_act: singleKey,
    },
    answers: {
      can_the_issuer_take_tokens_back: powers.clawback,
      can_the_issuer_freeze_a_holder: powers.freeze_individual,
      keys_needed_to_act:
        singleKey ? 1 : Number.isFinite(minSigners) ? minSigners : null,
    },
    findings,
  };
}

/* ── Exit depth ladder ────────────────────────────────────────────── */

const xrp = (v) => (typeof v === "string" ? Number(v) / 1e6 : Number(v?.value));
const iou = (v) => (typeof v === "object" && v ? Number(v.value) : NaN);

/**
 * Constant-product pool. `x` XRP and `y` coin, `fee` as a fraction.
 * For a price band b, how much coin can be sold into the pool (or
 * bought from it) before the marginal price the taker gets is b away
 * from the pool's spot price.
 */
export function ammBand({ x, y, fee }, b) {
  if (!(x > 0 && y > 0) || !(fee >= 0 && fee < 1) || !(b > 0 && b < 1)) return { sell: 0, buy: 0, sell_proceeds_xrp: 0, buy_cost_xrp: 0 };
  // Selling coin: marginal received (1-f)·x·y/y'^2 ≥ (x/y)(1-b)  ⇒  y' = y·√((1-f)/(1-b)).
  const ySell = y * Math.sqrt((1 - fee) / (1 - b));
  const sellNet = Math.max(0, ySell - y);
  const sellGross = sellNet / (1 - fee);
  const sellProceeds = sellNet > 0 ? x - (x * y) / ySell : 0;
  // Buying coin: marginal cost x'^2/((1-f)·x·y) ≤ (x/y)(1+b)  ⇒  x' = x·√((1-f)(1+b)).
  const xBuy = x * Math.sqrt((1 - fee) * (1 + b));
  const buy = xBuy > x ? y - (x * y) / xBuy : 0;
  const buyCost = xBuy > x ? (xBuy - x) / (1 - fee) : 0;
  return { sell: sellGross, buy, sell_proceeds_xrp: sellProceeds, buy_cost_xrp: buyCost };
}

/**
 * Funded order-book levels, price in XRP per coin.
 *  bids: offers paying XRP for the coin (a taker sells coin into them).
 *  asks: offers selling the coin for XRP (a taker buys coin from them).
 * Quantities are what the owner can actually deliver (taker_*_funded).
 */
export function bookLevels(bidOffers = [], askOffers = []) {
  const bids = [];
  for (const o of bidOffers) {
    const gets = xrp(o.taker_gets_funded ?? o.TakerGets);
    const pays = iou(o.taker_pays_funded ?? o.TakerPays);
    const price = xrp(o.TakerGets) / iou(o.TakerPays);
    if (gets > 0 && pays > 0 && Number.isFinite(price) && price > 0) bids.push({ price, coin: pays });
  }
  const asks = [];
  for (const o of askOffers) {
    const gets = iou(o.taker_gets_funded ?? o.TakerGets);
    const price = xrp(o.TakerPays) / iou(o.TakerGets);
    if (gets > 0 && Number.isFinite(price) && price > 0) asks.push({ price, coin: gets });
  }
  bids.sort((a, b) => b.price - a.price);
  asks.sort((a, b) => a.price - b.price);
  return { bids, asks };
}

const round = (n, places = 2) => (Number.isFinite(n) ? Number(n.toFixed(places)) : null);

/**
 * The ladder. `amm` is { x, y, fee } or null; `book` from bookLevels;
 * `supply` the coin's outstanding amount on this ledger (a number), used
 * only to express depth as a share of it.
 */
export function depthLadder({ amm, book, supply, bookTruncated = { bids: false, asks: false } }) {
  const spot = amm ? amm.x / amm.y : null;
  const bestBid = book.bids[0]?.price ?? null;
  const bestAsk = book.asks[0]?.price ?? null;
  const reference = spot ?? (bestBid && bestAsk ? (bestBid + bestAsk) / 2 : bestBid ?? bestAsk);
  const rungs = BANDS.map((b) => {
    const pool = amm ? ammBand(amm, b) : { sell: 0, buy: 0 };
    const bookSell = reference ? book.bids.filter((l) => l.price >= reference * (1 - b)).reduce((a, l) => a + l.coin, 0) : 0;
    const bookBuy = reference ? book.asks.filter((l) => l.price <= reference * (1 + b)).reduce((a, l) => a + l.coin, 0) : 0;
    const sell = pool.sell + bookSell;
    const buy = pool.buy + bookBuy;
    return {
      band: b,
      band_label: `${round(b * 100, 2)}%`,
      sell: { amm: round(pool.sell), book: round(bookSell), total: round(sell), share_of_supply: supply > 0 ? round((sell / supply) * 100, 4) : null },
      buy: { amm: round(pool.buy), book: round(bookBuy), total: round(buy), share_of_supply: supply > 0 ? round((buy / supply) * 100, 4) : null },
    };
  });
  return {
    reference_price_xrp: round(reference, 8),
    reference_source: spot ? "AMM_SPOT" : reference ? "BOOK_MID" : null,
    amm: amm ? { xrp: round(amm.x, 6), coin: round(amm.y, 6), trading_fee: amm.fee, spot_price_xrp: round(spot, 8) } : null,
    book: {
      best_bid_xrp: round(bestBid, 8),
      best_ask_xrp: round(bestAsk, 8),
      bid_levels: book.bids.length,
      ask_levels: book.asks.length,
      bids_truncated: Boolean(bookTruncated.bids),
      asks_truncated: Boolean(bookTruncated.asks),
    },
    ladder: rungs,
    method:
      "Sell = coin a taker can sell for XRP before the marginal price falls by the band; buy = coin a taker can buy before it rises by the band. " +
      "AMM from the constant-product formula with its trading fee; book from funded offers only. The two venues are added, which assumes a router fills both up to the band price.",
  };
}

/* ── Payment proof ────────────────────────────────────────────────── */

const PARTIAL_PAYMENT = 0x00020000;

/** Compare two non-negative decimal strings exactly: -1, 0 or 1. */
export function compareDecimal(a, b) {
  const [ai, af = ""] = decimal(a).split(".");
  const [bi, bf = ""] = decimal(b).split(".");
  const len = Math.max(af.length, bf.length);
  const x = BigInt(ai + af.padEnd(len, "0"));
  const y = BigInt(bi + bf.padEnd(len, "0"));
  return x === y ? 0 : x > y ? 1 : -1;
}

/** Sum non-negative decimal strings exactly. */
export function sumDecimals(values) {
  let scale = 0;
  const parts = values.map((v) => { const [i, f = ""] = decimal(v).split("."); scale = Math.max(scale, f.length); return [i, f]; });
  const total = parts.reduce((acc, [i, f]) => acc + BigInt(i + f.padEnd(scale, "0")), 0n).toString().padStart(scale + 1, "0");
  return decimal(scale ? `${total.slice(0, -scale)}.${total.slice(-scale)}` : total);
}

/** a - b for non-negative decimal strings; may be negative. */
export function subtractDecimals(a, b) {
  const [ai, af = ""] = decimal(a).split(".");
  const [bi, bf = ""] = decimal(b).split(".");
  const scale = Math.max(af.length, bf.length);
  const d = BigInt(ai + af.padEnd(scale, "0")) - BigInt(bi + bf.padEnd(scale, "0"));
  const neg = d < 0n;
  const digits = (neg ? -d : d).toString().padStart(scale + 1, "0");
  const out = decimal(scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}` : digits);
  return neg && out !== "0" ? `-${out}` : out;
}

/**
 * Did `result` (a tx reply) pay what `expected` describes?
 * expected: { amount?, destination?, tag? } — every field optional, and a
 * field not given is not checked (and is reported as not checked).
 */
export function paymentProof(result, asset, expected = {}) {
  const tx = result?.tx_json ?? result ?? {};
  const meta = result?.meta ?? result?.metaData;
  const base = {
    transaction_hash: String(result?.hash ?? tx.hash ?? "").toUpperCase() || null,
    ledger_index: Number(result?.ledger_index ?? tx.ledger_index) || null,
    sender: tx.Account ?? null,
    destination: tx.Destination ?? null,
    destination_tag: tx.DestinationTag ?? null,
  };
  const out = (verdict, findings, extra = {}) => ({ ...base, verdict, findings, ...extra });

  if (result?.validated !== true) return out("NOT_VALIDATED", ["NOT_IN_VALIDATED_LEDGER"]);
  if (tx.TransactionType !== "Payment") return out("NOT_A_PAYMENT", ["NOT_A_PAYMENT"]);
  if (meta?.TransactionResult !== "tesSUCCESS" && !/^tec[A-Z0-9_]+$/.test(meta?.TransactionResult ?? "")) return out("UNRESOLVED", ["TRANSACTION_RESULT_UNAVAILABLE"]);
  if (meta?.TransactionResult !== "tesSUCCESS") return out("FAILED", ["TRANSACTION_FAILED"], { transaction_result: meta?.TransactionResult ?? null });

  const delivered = parseAmount(meta.delivered_amount);
  const partial = ((Number(tx.Flags) || 0) & PARTIAL_PAYMENT) !== 0;
  const findings = [];
  if (partial) findings.push("PARTIAL_PAYMENT_FLAG");
  if (!delivered) return out("AMOUNT_UNAVAILABLE", [...findings, "DELIVERED_AMOUNT_UNREADABLE"]);

  const deliveredOut = { currency: delivered.currency, issuer: delivered.issuer || null, value: delivered.value };
  const checks = { asset: true, destination: null, tag: null, amount: null };

  if (delivered.currency !== asset.currency) {
    return out("WRONG_ASSET", [...findings, "DELIVERED_A_DIFFERENT_CURRENCY"], { delivered: deliveredOut, checks: { ...checks, asset: false } });
  }
  if (delivered.issuer !== asset.issuer) {
    // Same currency code, different issuer: a token anyone can create and
    // name the same. The most expensive mistake a merchant can make.
    return out("LOOKALIKE_ISSUER", [...findings, "SAME_CODE_DIFFERENT_ISSUER"], { delivered: deliveredOut, checks: { ...checks, asset: false } });
  }

  let verdict = "DELIVERED";
  if (expected.destination !== undefined) {
    checks.destination = tx.Destination === expected.destination;
    if (!checks.destination) { findings.push("WRONG_DESTINATION"); verdict = "WRONG_DESTINATION"; }
  }
  if (expected.tag !== undefined) {
    checks.tag = tx.DestinationTag === expected.tag;
    if (!checks.tag) { findings.push("WRONG_OR_MISSING_TAG"); if (verdict === "DELIVERED") verdict = "WRONG_TAG"; }
  }
  if (expected.amount !== undefined) {
    const c = compareDecimal(delivered.value, expected.amount);
    checks.amount = c === 0 ? "EXACT" : c > 0 ? "OVER" : "UNDER";
    if (c < 0) { findings.push("UNDERPAID"); if (verdict === "DELIVERED") verdict = "UNDERPAID"; }
    if (c > 0) { findings.push("OVERPAID"); if (verdict === "DELIVERED") verdict = "OVERPAID"; }
    if (c === 0 && verdict === "DELIVERED") verdict = "PAID_IN_FULL";
  }
  return out(verdict, findings, { delivered: deliveredOut, checks, partial_payment_flag: partial });
}

/** Validate a caller's expectation; returns { expected } or { error }. */
export function parseExpectation({ amount, destination, tag }, isAddress) {
  const expected = {};
  if (amount !== undefined && amount !== "") {
    try {
      if (!/^\d{1,24}(\.\d{1,15})?$/.test(String(amount))) throw new Error();
      expected.amount = decimal(String(amount));
    } catch { return { error: "amount must be a positive decimal such as 1250.50." }; }
  }
  if (destination !== undefined && destination !== "") {
    if (!isAddress(String(destination))) return { error: "destination must be an XRPL classic address." };
    expected.destination = String(destination);
  }
  if (tag !== undefined && tag !== "") {
    if (!/^\d{1,10}$/.test(String(tag)) || Number(tag) > 4294967295) return { error: "tag must be an integer from 0 to 4294967295." };
    expected.tag = Number(tag);
  }
  return { expected };
}

/* ── Reads ────────────────────────────────────────────────────────── */

const HASH = /^[A-F0-9]{64}$/i;

/** One validated ledger every reading of a desk report is pinned to. */
export async function pinnedLedger(rpc = rippleRpcWithSource) {
  const { result } = await rpc("ledger", { ledger_index: "validated", transactions: false, expand: false }, 4000);
  const hash = result?.ledger_hash ?? result?.ledger?.ledger_hash;
  const index = Number(result?.ledger_index ?? result?.ledger?.ledger_index);
  const close = Number(result?.ledger?.close_time);
  if (result?.validated !== true || !HASH.test(hash ?? "") || !Number.isSafeInteger(index)) throw new Error("No validated ledger");
  return { hash, index, closed_at: Number.isSafeInteger(close) ? new Date((close + 946684800) * 1000).toISOString() : null };
}

export async function readControls(asset, rpc = rippleRpcWithSource, pinned) {
  const ledger = pinned ?? await pinnedLedger(rpc);
  const validatedIndex = ledger.index;
  const { result, endpoint } = await rpc("account_info", { account: asset.issuer, ledger_index: validatedIndex, signer_lists: true }, 6000);
  if (result?.account_data?.Account !== asset.issuer) throw new Error("Issuer not returned");
  return { ledger, source: endpoint, controls: controlMap(result) };
}

const BOOK_LIMIT = 200;

export async function readDepth(asset, rpc = rippleRpcWithSource, pinned) {
  const ledger = pinned ?? await pinnedLedger(rpc);
  const coin = { currency: asset.currency, issuer: asset.issuer };
  const validatedIndex = ledger.index;
  // One after another: public nodes answer a burst of parallel heavy reads
  // from one caller with "too busy".
  const ammRead = await rpc("amm_info", { asset: { currency: "XRP" }, asset2: coin, ledger_index: validatedIndex }, 6000)
    .catch((e) => (e?.code === "actNotFound" ? null : Promise.reject(e)));
  const bids = await rpc("book_offers", { taker_gets: { currency: "XRP" }, taker_pays: coin, limit: BOOK_LIMIT, ledger_index: validatedIndex }, 8000);
  const asks = await rpc("book_offers", { taker_gets: coin, taker_pays: { currency: "XRP" }, limit: BOOK_LIMIT, ledger_index: validatedIndex }, 8000);
  const balances = await rpc("gateway_balances", { account: asset.issuer, strict: true, ledger_index: validatedIndex }, 40000);
  const a = ammRead?.result?.amm;
  const amm = a && typeof a.amount === "string" && a.amount2?.currency === asset.currency && a.amount2?.issuer === asset.issuer
    ? { x: Number(a.amount) / 1e6, y: Number(a.amount2.value), fee: Number(a.trading_fee) / 100000, account: a.account }
    : null;
  const bidOffers = bids.result?.offers ?? [];
  const askOffers = asks.result?.offers ?? [];
  const supplyRaw = balances.result?.obligations?.[asset.currency];
  const supply = typeof supplyRaw === "string" ? decimal(supplyRaw) : null;
  const report = depthLadder({
    amm,
    book: bookLevels(bidOffers, askOffers),
    supply: supply ? Number(supply) : 0,
    bookTruncated: { bids: bidOffers.length >= BOOK_LIMIT, asks: askOffers.length >= BOOK_LIMIT },
  });
  return { ledger, source: ammRead?.endpoint ?? bids.endpoint, supply_on_xrpl: supply, depth: report, amm_account: amm?.account ?? null };
}

export async function readPayment(hash, rpc = rippleRpcWithSource) {
  const { result, endpoint } = await rpc("tx", { transaction: hash, binary: false }, 6000);
  return { result, source: endpoint };
}

export const LIMITATIONS = Object.freeze({
  controls: "Reads the issuer's account settings and signer list at one validated ledger. It does not show who holds the signer keys, the issuer's internal policies or its legal obligations.",
  depth: "An estimate from one ledger: AMM pool and funded order-book offers paired with XRP only. Other pairs, off-ledger venues and redemption with the issuer are not included. Offers can change in the next ledger; this is not a quote.",
  payment: "Checks a validated XRPL transaction from one configured ledger source against the amount, account and tag you supply. An unresolved read is not a payment failure; no independent corroboration or complete history is claimed. It does not prove an invoice exists, who the sender is, or legal settlement.",
  supply: "Issuer obligations on the XRP Ledger from gateway_balances. Not reserves, not circulating supply on other networks.",
});
