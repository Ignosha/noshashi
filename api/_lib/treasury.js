/*
 * The period-end treasury report: what a company's XRP wallets held at one
 * validated ledger, who could move them, and how much of the order-book
 * depth a mark would lean on could actually have been filled.
 *
 * Written for the auditor's two questions about an XRP treasury. "Who can
 * move it" is answered from each wallet's AccountRoot and signer list, the
 * same fields the authority certificate reads. "What does the mark rest on"
 * is answered from the books of the dollar assets XRP trades against on the
 * ledger, quoted against funded, with the same band and disclosures as
 * /api/book. AMM pool reserves are reported beside the books, never summed
 * into them, so the 10% band never has to describe a curve.
 *
 * Pure functions only. api/_lib/routes/treasury.js does the reading, and
 * tests/treasury.test.js holds these to recorded mainnet replies.
 */

import { signerListOf, minimumSignersForQuorum, regularKeyCanSign, decodeCurrency } from "./authority.js";
import { BAND } from "./book.js";
import { isValidClassicAddress } from "./classic-address.js";

/*
 * Bumped whenever a figure inside the digest is computed differently, so a
 * report re-run under new rules can never share a digest with the old one.
 */
export const TREASURY_RULES_VERSION = 2;

/** At most this many wallets per report: one request has to stay inside the function's time. */
export const MAX_WALLETS = 10;

/**
 * The dollar books an XRP mark is usually taken against on the ledger.
 * Fixed and published, not chosen per request, so two companies' reports
 * are measured against the same markets.
 */
export const REFERENCE_BOOKS = [
  { label: "USD (Bitstamp)", currency: "USD", issuer: "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B" },
  { label: "USD (GateHub)", currency: "USD", issuer: "rhub8VRN55s94qWKDv6jmDy1pUykJzF3wq" },
  { label: "RLUSD (Ripple)", currency: "524C555344000000000000000000000000000000", issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De" },
];

const LSF_DISABLE_MASTER = 0x00100000;

/** Seconds between the Unix epoch and the ledger's (2000-01-01T00:00:00Z). */
export const RIPPLE_EPOCH = 946684800;

export const rippleTimeToIso = (seconds) => new Date((Number(seconds) + RIPPLE_EPOCH) * 1000).toISOString();

/** Drops as an exact XRP decimal string. Balances are never rounded through a float. */
export function dropsToXrp(drops) {
  const s = String(drops ?? "");
  if (!/^\d+$/.test(s)) return null;
  const padded = s.padStart(7, "0");
  const whole = padded.slice(0, -6).replace(/^0+(?=\d)/, "");
  const frac = padded.slice(-6).replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole;
}

/**
 * The reserve rules in force at a ledger, from its FeeSettings entry.
 * Before the XRPFees amendment the fields were ReserveBase/ReserveIncrement
 * (numbers, drops); after it, ReserveBaseDrops/ReserveIncrementDrops
 * (strings, drops). Either is read; neither is "could not read", never zero.
 */
export function reservesOf(feeSettings) {
  const node = feeSettings?.node ?? feeSettings ?? {};
  const base = node.ReserveBaseDrops ?? node.ReserveBase;
  const increment = node.ReserveIncrementDrops ?? node.ReserveIncrement;
  if (!validDrops(base) || !validDrops(increment)) return null;
  return { baseDrops: String(base), incrementDrops: String(increment) };
}

// No coercion from null, whitespace, unsafe numbers, hex or scientific notation.
const validDrops = v => ((typeof v === "number" && Number.isSafeInteger(v)) ||
    (typeof v === "string" && /^\d{1,18}$/.test(v))) &&
    BigInt(v) >= 0n && BigInt(v) <= 100_000_000_000_000_000n;
const uint32 = v => Number.isInteger(v) && v >= 0 && v <= 0xffffffff;

/** A successful RPC response is not sufficient proof it describes this wallet.
 * Refuse missing/malformed fields instead of turning them into zero funds or
 * an enabled master key. Validate signing evidence on the raw path too. */
export function requireWalletEvidence(address, info) {
  const data = info?.account_data;
  if (!data || data.Account !== address || typeof data.Balance !== "string" ||
      !validDrops(data.Balance) || !uint32(data.OwnerCount) || !uint32(data.Flags) ||
      (data.RegularKey !== undefined && !isValidClassicAddress(data.RegularKey))) {
    throw new Error("Malformed or mismatched treasury wallet evidence");
  }
  const { list, unreadable } = signerListOf(info);
  const lists = Array.isArray(info.signer_lists) ? info.signer_lists : data.signer_lists;
  if (unreadable || lists.length > 1 || (lists.length === 1 && (!list ||
      (list.Owner !== undefined && list.Owner !== address) ||
      !uint32(list.SignerQuorum) || list.SignerQuorum === 0 ||
      !Array.isArray(list.SignerEntries) || list.SignerEntries.length === 0 ||
      list.SignerEntries.some(entry => !isValidClassicAddress(entry?.SignerEntry?.Account) ||
        !Number.isInteger(entry?.SignerEntry?.SignerWeight) || entry.SignerEntry.SignerWeight < 1 ||
        entry.SignerEntry.SignerWeight > 0xffff) ||
      new Set(list.SignerEntries.map(entry => entry.SignerEntry.Account)).size !== list.SignerEntries.length ||
      list.SignerEntries.reduce((sum, entry) => sum + entry.SignerEntry.SignerWeight, 0) < list.SignerQuorum))) {
    throw new Error("Malformed or unreadable treasury signer evidence");
  }
}

/**
 * Who can move one wallet, from an account_info reply requested with
 * signer_lists: true. Every route to a signature is listed. The headline is
 * the weakest of them, because that is the one an auditor has to rely on.
 */
export function controlOf(info) {
  const data = info?.account_data;
  if (!data) return { readable: false, routes: [], summary: "Could not be read at this ledger." };

  const masterEnabled = (Number(data.Flags ?? 0) & LSF_DISABLE_MASTER) === 0;
  const regularKey = regularKeyCanSign(data.RegularKey) ? data.RegularKey : null;
  const { list, unreadable } = signerListOf(info);

  const routes = [];
  if (masterEnabled) routes.push({ kind: "master_key", keys_needed: 1, detail: "The account's own master key can sign alone." });
  if (regularKey) routes.push({ kind: "regular_key", keys_needed: 1, key: regularKey, detail: "A regular key can sign alone." });

  let signerList = null;
  if (list) {
    const signers = (list.SignerEntries ?? []).map((e) => ({
      account: e.SignerEntry?.Account,
      weight: Number(e.SignerEntry?.SignerWeight ?? 0),
    }));
    const quorum = Number(list.SignerQuorum ?? 0);
    const totalWeight = signers.reduce((t, s) => t + s.weight, 0);
    const minimum = minimumSignersForQuorum(signers, quorum);
    signerList = {
      quorum,
      total_weight: totalWeight,
      signers,
      // Signer weights, summed heaviest first. A "3 of 5" read from a
      // headcount is wrong whenever weights differ.
      minimum_signers: Number.isFinite(minimum) ? minimum : null,
    };
    if (Number.isFinite(minimum)) {
      routes.push({
        kind: "signer_list",
        keys_needed: minimum,
        detail: `${minimum} of ${signers.length} listed signers reach the quorum of ${quorum} (total weight ${totalWeight}).`,
      });
    }
  }

  const weakest = routes.reduce((min, r) => (min === null || r.keys_needed < min ? r.keys_needed : min), null);
  let summary;
  if (unreadable && routes.length === 0) summary = "The signer list could not be read, so control is not established.";
  else if (weakest === null) summary = "No key can sign: the account is blackholed.";
  else if (weakest === 1) summary = "One key can move the whole balance.";
  else summary = `At least ${weakest} keys are needed to move the balance.`;

  return {
    readable: !unreadable,
    master_key_enabled: masterEnabled,
    regular_key: regularKey,
    signer_list: signerList,
    signer_list_unreadable: unreadable ?? undefined,
    keys_needed: weakest,
    routes,
    summary,
  };
}

/** One wallet's line in the report. */
export function walletOf(address, info, reserves) {
  const data = info?.account_data;
  if (!data) {
    return { address, found: false, balance_xrp: null, reserve_xrp: null, available_xrp: null, control: controlOf(info) };
  }
  requireWalletEvidence(address, info);
  const balanceDrops = BigInt(data.Balance);
  let reserveDrops = null;
  if (reserves) {
    reserveDrops = BigInt(reserves.baseDrops) + BigInt(reserves.incrementDrops) * BigInt(data.OwnerCount);
  }
  const available = reserveDrops === null ? null : balanceDrops > reserveDrops ? balanceDrops - reserveDrops : 0n;
  return {
    address,
    found: true,
    balance_xrp: dropsToXrp(balanceDrops.toString()),
    owner_count: Number(data.OwnerCount ?? 0),
    reserve_xrp: reserveDrops === null ? null : dropsToXrp(reserveDrops.toString()),
    available_xrp: available === null ? null : dropsToXrp(available.toString()),
    control: controlOf(info),
  };
}

/** Sum of exact XRP decimal strings, exact. */
export function sumXrp(values) {
  let drops = 0n;
  for (const v of values) {
    if (v === null || v === undefined) continue;
    const [whole, frac = ""] = String(v).split(".");
    drops += BigInt(whole) * 1_000_000n + BigInt((frac + "000000").slice(0, 6));
  }
  return dropsToXrp(drops.toString());
}

/**
 * Selling XRP into one book. The asks of an XRP/asset book are offers that
 * give the asset for XRP, priced in XRP per unit and ordered cheapest
 * first, so a seller of XRP takes them in order. Only funded quantity
 * counts and only within the band above the reference mid, the same rule
 * simulateExit in src/lib/desk/liquidity.ts applies to the other side.
 */
export function sellXrpInto(book, xrp) {
  const ceiling = book.mid !== undefined ? book.mid * (1 + BAND) : Infinity;
  const asks = book.asks.filter((l) => l.price <= ceiling && l.price > 0 && Number.isFinite(l.price));

  // What the band holds in XRP terms: each funded unit absorbs `price` XRP.
  const capacityXrp = asks.reduce((t, l) => t + l.quantity * l.price, 0);
  const listedCapacityXrp = asks.reduce((t, l) => t + l.listedQuantity * l.price, 0);

  // Summed from what each level took, not as the request minus what was
  // left: for a holding far larger than the book, that subtraction loses
  // the book's whole size to rounding.
  let remaining = Math.max(0, Number(xrp) || 0);
  let received = 0;
  let sold = 0;
  for (const level of asks) {
    if (remaining <= 0) break;
    const levelXrp = level.quantity * level.price;
    const take = Math.min(remaining, levelXrp);
    received += take / level.price;
    sold += take;
    remaining -= take;
  }
  return {
    capacity_xrp: capacityXrp,
    listed_capacity_xrp: listedCapacityXrp,
    funded_share: listedCapacityXrp > 0 ? capacityXrp / listedCapacityXrp : null,
    xrp_sold: sold,
    asset_received: received,
    // Average price paid by the book, in asset per XRP: the number a mark
    // would be compared against.
    average_price: sold > 0 ? received / sold : null,
    mid_price: book.mid ? 1 / book.mid : null,
    share_of_holding_sellable: Number(xrp) > 0 ? sold / Number(xrp) : null,
  };
}

/** An amm_info reply as the report states it, or null when there is no pool. */
export function ammOf(reply) {
  const amm = reply?.amm;
  if (!amm) return null;
  const xrpSide = typeof amm.amount === "string" ? amm.amount : typeof amm.amount2 === "string" ? amm.amount2 : null;
  const other = typeof amm.amount === "string" ? amm.amount2 : amm.amount;
  return {
    account: amm.account,
    xrp: xrpSide === null ? null : dropsToXrp(xrpSide),
    asset: other && typeof other === "object" ? { currency: decodeCurrency(other.currency), value: String(other.value) } : null,
    trading_fee_bps: amm.trading_fee !== undefined ? Number(amm.trading_fee) / 10 : null,
    asset_frozen: Boolean(amm.asset2_frozen || amm.asset_frozen),
  };
}

/**
 * The validated ledger that closed last at or before `target` (a Date).
 *
 * `closeTimeOf(index)` returns that ledger's close time in Unix seconds.
 * Ledgers close about every four seconds, so the first guess lands close
 * and the bracket is widened only until it straddles the target; then a
 * bisection finishes it. Twenty or so reads for any date in the ledger's
 * history, all against public full-history servers.
 */
export async function ledgerAtOrBefore(target, latest, closeTimeOf, earliest = 1) {
  const t = Math.floor(target.getTime() / 1000);
  if (!Number.isSafeInteger(t) || !Number.isSafeInteger(latest) || !Number.isSafeInteger(earliest) || earliest < 1 || latest < earliest) {
    throw new Error("Invalid historical ledger search bounds");
  }
  const times = new Map();
  const timeOf = async index => {
    if (times.has(index)) return times.get(index);
    const time = await closeTimeOf(index);
    if (!Number.isSafeInteger(time)) throw new Error("Invalid ledger close timestamp");
    for (const [peer, peerTime] of times) {
      if ((peer < index && peerTime >= time) || (peer > index && peerTime <= time)) {
        throw new Error("Conflicting ledger close timestamps");
      }
    }
    times.set(index, time);
    return time;
  };
  const latestTime = await timeOf(latest);
  if (t >= latestTime) return latest;

  const guess = Math.max(earliest, Math.min(latest, Math.round(latest - (latestTime - t) / 3.9)));
  let lo = guess;
  let hi = guess;
  let step = 2000;
  // Widen until lo closed at or before t and hi closed after it.
  while (lo > earliest && (await timeOf(lo)) > t) {
    hi = lo;
    lo = Math.max(earliest, lo - step);
    step *= 2;
  }
  if ((await timeOf(lo)) > t) throw Object.assign(new Error("Historical ledger unavailable at requested time"), { code: "lgrNotFound" });
  if (lo === hi) {
    step = 2000;
    while (hi < latest && (await timeOf(hi)) <= t) {
      lo = hi;
      hi = Math.min(latest, hi + step);
      step *= 2;
    }
  }
  if ((await timeOf(hi)) <= t) throw new Error("Historical ledger search could not establish upper bound");
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if ((await timeOf(mid)) <= t) lo = mid;
    else hi = mid;
  }
  if (hi !== lo + 1 || (await timeOf(lo)) > t || (await timeOf(hi)) <= t) {
    throw new Error("Historical ledger search could not prove period end");
  }
  return lo;
}

// Mainnet lost ledgers 1–32569. Never substitute later data for missing history.
// https://xrpl.org/docs/concepts/consensus-protocol
export const EARLIEST_MAINNET_LEDGER = 32570;
const indexValue = value => typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value)) ? Number(value) : NaN;
const hashValue = value => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value) ? value.toUpperCase() : null;

export function requireLedgerHeader(reply, expectedIndex) {
  const index = indexValue(reply?.ledger_index ?? reply?.ledger?.ledger_index);
  const hash = hashValue(reply?.ledger_hash ?? reply?.ledger?.ledger_hash);
  const closeTime = reply?.ledger?.close_time;
  if (reply?.validated !== true || !Number.isSafeInteger(index) || index < EARLIEST_MAINNET_LEDGER ||
      (expectedIndex !== undefined && index !== expectedIndex) || !hash ||
      (reply.ledger_index !== undefined && indexValue(reply.ledger_index) !== index) ||
      (reply.ledger?.ledger_index !== undefined && indexValue(reply.ledger.ledger_index) !== index) ||
      (reply.ledger_hash !== undefined && hashValue(reply.ledger_hash) !== hash) ||
      (reply.ledger?.ledger_hash !== undefined && hashValue(reply.ledger.ledger_hash) !== hash) ||
      !Number.isSafeInteger(closeTime) || closeTime < 0 || closeTime > 0xffffffff) {
    throw new Error("Invalid or unvalidated ledger header");
  }
  return { index, hash, closeTime, reply };
}

/** Check every successful state read before publishing or caching a report. The
 * ledger hash can be omitted by the protocol; a validated exact index is still
 * required. When provided, the hash must equal the selected ledger header. */
export function requirePinnedEvidence(reply, anchor) {
  if (reply === null) return; // explicit ledger object-not-found handled by caller
  if (reply?.validated !== true || indexValue(reply.ledger_index) !== anchor.index ||
      (reply.ledger_hash !== undefined && hashValue(reply.ledger_hash) !== anchor.hash) ||
      reply.ledger_current_index !== undefined) throw new Error("State evidence is not from the selected validated ledger");
}

/** Shared historical anchor selection for Treasury and Book Health. */
export async function selectPeriodLedger(rpc, { at = "", pinned = "" } = {}) {
  const latest = requireLedgerHeader(await rpc("ledger", { ledger_index: "validated" }));
  const headers = new Map([[latest.index, latest]]);
  const headerOf = async validatedIndex => {
    if (!headers.has(validatedIndex)) headers.set(validatedIndex,
      requireLedgerHeader(await rpc("ledger", { ledger_index: validatedIndex }), validatedIndex));
    return headers.get(validatedIndex);
  };
  let index = latest.index, periodEnd = null;
  if (pinned) {
    index = Number(pinned);
    if (!Number.isSafeInteger(index) || index < EARLIEST_MAINNET_LEDGER) throw Object.assign(new Error("Historical ledger unavailable"), { code: "lgrNotFound" });
    if (index > latest.index) throw Object.assign(new Error(`Ledger ${index} is not validated yet. The latest is ${latest.index}.`), { code: "periodNotEnded" });
  } else if (at) {
    const target = new Date(`${at}T23:59:59Z`);
    if (!Number.isFinite(target.getTime()) || target.getTime()/1000 >= latest.closeTime + RIPPLE_EPOCH) {
      throw Object.assign(new Error("That date has not ended yet on the ledger. Pick a past date, or leave it empty for now."), { code: "periodNotEnded" });
    }
    periodEnd = target.toISOString();
    index = await ledgerAtOrBefore(target, latest.index, async i => (await headerOf(i)).closeTime + RIPPLE_EPOCH, EARLIEST_MAINNET_LEDGER);
  }
  return { anchor: await headerOf(index), latest: latest.index, periodEnd };
}

/**
 * The digest a reader can recompute from the report body: SHA-256 over a
 * canonical JSON of every figure that matters, in a fixed order. Floats are
 * fixed to six places first so two runtimes cannot disagree in the
 * seventeenth digit.
 */
export async function treasuryDigest(report) {
  const f = (n) => (n === null || n === undefined || !Number.isFinite(n) ? null : Number(n).toFixed(6));
  const canonical = JSON.stringify({
    kind: "treasury",
    rules: TREASURY_RULES_VERSION,
    ledger: [report.ledger.index, report.ledger.hash, report.ledger.close_time],
    wallets: report.wallets.map((w) => [w.address, w.balance_xrp, w.reserve_xrp, w.available_xrp, w.control]),
    totals: [report.totals.balance_xrp, report.totals.available_xrp ?? null],
    books: report.books.map((b) => [
      b.currency,
      b.issuer,
      f(b.mid_price),
      f(b.sell.capacity_xrp),
      f(b.sell.listed_capacity_xrp),
      f(b.sell.xrp_sold),
      f(b.sell.asset_received),
    ]),
  });
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

export const TREASURY_DISCLOSURES = [
  "Every figure is read from validated XRP Ledger mainnet at the ledger index stated, and can be re-read at that index by anyone.",
  "Book depth counts offers within 10% of each book's reference mid (a chosen parameter) and only what each offer's owner held at that ledger (taker_gets_funded).",
  "At most 100 offers per side are read; deeper offers are not counted.",
  "AMM pool reserves are shown separately and are not added to book depth.",
  "The sell simulation takes each book on its own, as if the whole gross holding (including reserve-locked XRP) were sold into it alone, and ignores fees and other sellers. It does not prove an executable liquidation or solvency.",
  "Reserve is the base reserve plus one increment per owned object, under the reserve rules in force at that ledger.",
  "A named wallet missing from the selected ledger or unreadable reserve/signer evidence prevents a complete report; no zero or partial aggregate is substituted.",
  "This is a record of ledger facts. It is not a valuation, an audit opinion or a statement about fair value under any accounting standard.",
];
