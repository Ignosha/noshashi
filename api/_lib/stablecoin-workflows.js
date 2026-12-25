/*
 * Stablecoin Desk workflows, built on the readings in stablecoin.js.
 *
 *   supplyLog()     what changed the coin's supply on the XRP Ledger, and why:
 *                   issuance from the issuer, redemptions back to it, clawbacks.
 *   lookalikes      whether a token, or anything a wallet holds, imitates a
 *                   known stablecoin: same code from another issuer, or a
 *                   name one character away.
 *   preflight()     whether a payment of the coin to an account will arrive:
 *                   trust line, limit, freezes, tag, deposit authorization.
 *   statement()     a holder's balance, the issuer's controls and the pool
 *                   price at one historical validated ledger: a month-end record.
 *   compare()       the same desk reading for every listed coin, side by side.
 *
 * Pure functions are exported for tests. Money is exact decimal strings;
 * XRP valuations are labelled estimates.
 */

import { rippleRpcWithSource, decodeCurrency, ADDRESS_RE } from "./authority.js";
import { decimal } from "./rlusd.js";
import { parseAmount } from "./delivered.js";
import { requireLedgerHeader, requirePinnedEvidence } from "./treasury.js";
import {
  ASSETS, controlMap, compareDecimal, sumDecimals, subtractDecimals, flagsOf,
  pinnedLedger, readControls, readDepth,
} from "./stablecoin.js";

const RIPPLE_EPOCH = 946684800;
const iso = (closeTime) => (Number.isFinite(closeTime) ? new Date((closeTime + RIPPLE_EPOCH) * 1000).toISOString() : null);

/* ── Supply log ───────────────────────────────────────────────────── */

/**
 * One account_tx entry of the issuer to a supply event, or null.
 * Holder-to-holder transfers pass through the issuer's trust lines and so
 * appear in its history; they do not change supply and are only counted.
 */
export function supplyEventOf(entry, asset) {
  const tx = entry?.tx_json ?? entry?.tx ?? {};
  const meta = entry?.meta ?? entry?.metaData;
  if (meta?.TransactionResult !== "tesSUCCESS") return null;
  const base = {
    hash: entry.hash ?? tx.hash ?? null,
    ledger_index: Number(entry.ledger_index ?? tx.ledger_index) || null,
    at: entry.close_time_iso ?? iso(tx.date ?? entry.date),
  };
  if (tx.TransactionType === "Payment") {
    const d = parseAmount(meta.delivered_amount);
    if (!d || d.currency !== asset.currency || d.issuer !== asset.issuer) return null;
    if (tx.Account === asset.issuer && tx.Destination !== asset.issuer) return { ...base, kind: "ISSUED", counterparty: tx.Destination, amount: d.value };
    if (tx.Destination === asset.issuer && tx.Account !== asset.issuer) return { ...base, kind: "REDEEMED", counterparty: tx.Account, amount: d.value };
    return { ...base, kind: "TRANSFER" };
  }
  if (tx.TransactionType === "Clawback" && tx.Account === asset.issuer && tx.Amount?.currency === asset.currency) {
    // The holder is in Amount.issuer. The transaction names the most that
    // may be taken; the ledger takes at most the holder's balance.
    return { ...base, kind: "CLAWED_BACK", counterparty: tx.Amount.issuer, amount: decimal(String(tx.Amount.value)), amount_is_maximum: true };
  }
  return null;
}

export function summarizeSupply(events) {
  const of = (k) => events.filter((e) => e.kind === k);
  const issued = of("ISSUED"), redeemed = of("REDEEMED"), clawed = of("CLAWED_BACK");
  const total = (list) => (list.length ? sumDecimals(list.map((e) => e.amount)) : "0");
  const issuedTotal = total(issued), redeemedTotal = total(redeemed);
  const largest = [...issued, ...redeemed, ...clawed]
    .sort((a, b) => compareDecimal(b.amount, a.amount))
    .slice(0, 10);
  return {
    issued: { count: issued.length, total: issuedTotal },
    redeemed: { count: redeemed.length, total: redeemedTotal },
    clawed_back: { count: clawed.length, total_requested: total(clawed) },
    transfers_seen: of("TRANSFER").length,
    net_issuance: subtractDecimals(issuedTotal, redeemedTotal),
    largest,
  };
}

const SUPPLY_AT = new Map();

/** Supply periods read back from the latest validated ledger. */
export const SUPPLY_PERIODS = Object.freeze([["1d", 1], ["7d", 7], ["30d", 30]]);

/** change and percent between two exact supply readings. */
export function supplyChange(then, now) {
  const change = subtractDecimals(now, then);
  const pct = Number(then) > 0 ? Number(((Number(change) / Number(then)) * 100).toFixed(4)) : null;
  return { change, change_pct: pct, direction: change === "0" ? "UNCHANGED" : change.startsWith("-") ? "DOWN" : "UP" };
}

/**
 * How the coin's XRPL supply changed over the last day, week and month:
 * issuer obligations read exactly at the ledger that closed at each
 * point in time. The issuer's own account is too busy for a transaction
 * walk to cover a day (on 2026-11-30, 400 RLUSD issuer transactions
 * spanned 19 ledgers), so supply is read at the ledgers themselves.
 */
export async function readSupplyLog(asset, rpc = rippleRpcWithSource, { now = new Date() } = {}) {
  const pinned = await pinnedLedger(rpc);
  const ledger = { ...pinned, hash: pinned.hash.toUpperCase() };
  // A past ledger's obligations never change, so each is read once per
  // warm instance. On a busy issuer one historical read takes ~20 s.
  const read = async (anchor) => {
    const validatedIndex = anchor.index;
    const key = `${asset.issuer}:${asset.currency}:${anchor.hash}`;
    if (rpc === rippleRpcWithSource && SUPPLY_AT.has(key)) return SUPPLY_AT.get(key);
    // Public full-history servers sometimes fail to forward a historical
    // read ("failedToForward"); the same read usually succeeds next time.
    let reply;
    for (let attempt = 1; ; attempt += 1) {
      try { reply = await rpc("gateway_balances", { account: asset.issuer, strict: true, ledger_index: validatedIndex }, 40000); break; }
      catch (error) { if (attempt >= 3 || error?.code === "actNotFound") throw error; }
    }
    const { result, endpoint } = reply;
    requirePinnedEvidence(result, anchor);
    const v = result?.obligations?.[asset.currency];
    if (result?.account !== asset.issuer || typeof v !== "string") throw new Error("Obligations not returned for the selected issuer");
    const out = { value: decimal(v), endpoint };
    if (rpc === rippleRpcWithSource && validatedIndex < ledger.index) { SUPPLY_AT.set(key, out); if (SUPPLY_AT.size > 500) SUPPLY_AT.delete(SUPPLY_AT.keys().next().value); }
    return out;
  };
  const endTime = Date.parse(ledger.closed_at);
  if (!Number.isFinite(endTime) || !Number.isFinite(now.getTime()) || endTime > now.getTime()) throw new Error("Invalid supply reporting cutoff");
  const points = [];
  for (const [label, days] of SUPPLY_PERIODS) points.push([label, await findLedgerAt(new Date(endTime - days * 86400000), rpc, ledger)]);
  const [current, ...past] = await Promise.all([read(ledger), ...points.map(([, at]) => read(at))]);
  const periods = points.map(([label, at], i) => ({ period: label, from_ledger: at.index, from_ledger_hash: at.hash, source: past[i].endpoint, from_closed_at: iso(at.close_time), supply_then: past[i].value, ...supplyChange(past[i].value, current.value) }));
  return { ledger, source: current.endpoint, supply_on_xrpl: current.value, periods };
}

/** Caller-defined, absolute change in issuer obligations (token units).
 * This is a point-in-time comparison, not a continuous monitoring alert.
 */
export function obligationThreshold(log, minimumChange) {
  const threshold = decimal(minimumChange);
  if (compareDecimal(threshold, "0") <= 0) throw new Error("Threshold must be positive");
  return {
    metric: "reported_issuer_obligation_change",
    threshold,
    periods: log.periods.map(p => ({
      period: p.period,
      absolute_change: p.change.replace(/^-/, ""),
      direction: p.direction,
      threshold_reached: compareDecimal(p.change.replace(/^-/, ""), threshold) >= 0,
    })),
  };
}

/* ── Lookalikes ───────────────────────────────────────────────────── */

const CONFUSABLE = { "0": "O", "1": "I", L: "I", "|": "I", "5": "S", $: "S", "8": "B", "2": "Z" };

/** A ticker reduced to what a reader sees: case, separators and look-alike characters folded. */
export function foldTicker(code) {
  return decodeCurrency(String(code ?? ""))
    .toUpperCase()
    .replace(/[^A-Z0-9$|]/g, "")
    .replace(/[01L|58$2]/g, (c) => CONFUSABLE[c] ?? c);
}

function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1)
    for (let j = 1; j <= b.length; j += 1)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/**
 * What a token (issuer + currency) is relative to the listed coins.
 * GENUINE, SAME_CODE_OTHER_ISSUER (the costly mistake), SIMILAR_NAME
 * (folds to the same ticker or one character away), or UNRELATED.
 */
export function classifyToken({ issuer, currency }) {
  const folded = foldTicker(currency);
  for (const a of Object.values(ASSETS)) {
    if (currency === a.currency && issuer === a.issuer) return { verdict: "GENUINE", imitates: a.id };
  }
  for (const a of Object.values(ASSETS)) {
    if (currency === a.currency) return { verdict: "SAME_CODE_OTHER_ISSUER", imitates: a.id };
  }
  for (const a of Object.values(ASSETS)) {
    const target = foldTicker(a.currency);
    // Three-letter codes are standard currency codes (USD, EUR) issued by many
    // gateways; only longer non-standard tickers are compared by edit distance.
    if (folded && (folded === target || (folded.length >= 4 && distance(folded, target) <= 1))) return { verdict: "SIMILAR_NAME", imitates: a.id };
  }
  return { verdict: "UNRELATED", imitates: null };
}

export async function readTokenCheck({ issuer, currency }, rpc = rippleRpcWithSource) {
  const ledger = await pinnedLedger(rpc);
  const validatedIndex = ledger.index;
  const cls = classifyToken({ issuer, currency });
  let domain = null, outstanding = null, exists = true, endpoint = null;
  try {
    const { result, endpoint: e } = await rpc("account_info", { account: issuer, ledger_index: validatedIndex }, 6000);
    endpoint = e;
    const hex = result?.account_data?.Domain;
    domain = hex ? Buffer.from(hex, "hex").toString("utf8") : null;
    const b = await rpc("gateway_balances", { account: issuer, strict: true, ledger_index: validatedIndex }, 10000);
    const v = b.result?.obligations?.[currency];
    outstanding = typeof v === "string" ? decimal(v) : "0";
  } catch (error) {
    if (error?.code !== "actNotFound") throw error;
    exists = false;
  }
  const genuine = cls.imitates ? ASSETS[cls.imitates] : null;
  return {
    ledger, source: endpoint,
    token: { issuer, currency, ticker: decodeCurrency(currency), issuer_domain: domain, issuer_exists: exists, outstanding },
    ...cls,
    genuine: genuine && cls.verdict !== "GENUINE" ? { symbol: genuine.symbol, issuer: genuine.issuer, currency: genuine.currency } : null,
  };
}

export async function readWalletLookalikes(account, rpc = rippleRpcWithSource) {
  const ledger = await pinnedLedger(rpc);
  const validatedIndex = ledger.index;
  const lines = [];
  let marker, endpoint = null, pages = 0;
  do {
    const { result, endpoint: e } = await rpc("account_lines", { account, ledger_index: validatedIndex, limit: 400, ...(marker ? { marker } : {}) }, 10000);
    endpoint ??= e;
    lines.push(...(result?.lines ?? []));
    marker = result?.marker;
    pages += 1;
  } while (marker && pages < 5);
  const holdings = lines.map((l) => ({ issuer: l.account, currency: l.currency, ticker: decodeCurrency(l.currency), balance: l.balance, ...classifyToken({ issuer: l.account, currency: l.currency }) }));
  return {
    ledger, source: endpoint, account,
    lines_read: lines.length, all_lines_read: !marker,
    genuine: holdings.filter((h) => h.verdict === "GENUINE"),
    lookalikes: holdings.filter((h) => h.verdict === "SAME_CODE_OTHER_ISSUER" || h.verdict === "SIMILAR_NAME"),
  };
}

/* ── Payment preflight ────────────────────────────────────────────── */

/**
 * Will a payment of `amount` of the coin to `destination` arrive?
 * `info` is the destination's account_info, `line` its trust line to the
 * issuer (or null), `issuerFlags` the issuer's flags.
 */
export function preflightOf({ info, line, issuerFlags, depositAuthorized }, { amount, tag } = {}) {
  const findings = [];
  const dest = flagsOf(info);
  if (!line) findings.push("NO_TRUST_LINE");
  if (issuerFlags.globalFreeze) findings.push("ISSUER_GLOBAL_FREEZE");
  if (line?.freeze_peer) findings.push("FROZEN_BY_ISSUER");
  if (line && issuerFlags.requireAuthorization && !line.peer_authorized) findings.push("NOT_AUTHORIZED_BY_ISSUER");
  let room = null;
  if (line) {
    room = subtractDecimals(decimal(String(line.limit)), decimal(String(line.balance).replace(/^-/, "")));
    if (amount !== undefined && (room.startsWith("-") || compareDecimal(room, amount) < 0)) findings.push("TRUST_LIMIT_TOO_LOW");
  }
  if (dest.requireDestinationTag && tag === undefined) findings.push("DESTINATION_TAG_REQUIRED");
  if (dest.depositAuth && depositAuthorized !== true) findings.push(depositAuthorized === false ? "SENDER_NOT_DEPOSIT_AUTHORIZED" : "DEPOSIT_AUTHORIZATION_NEEDS_REVIEW");
  const blocking = new Set(["NO_TRUST_LINE", "ISSUER_GLOBAL_FREEZE", "FROZEN_BY_ISSUER", "NOT_AUTHORIZED_BY_ISSUER", "TRUST_LIMIT_TOO_LOW", "DESTINATION_TAG_REQUIRED", "SENDER_NOT_DEPOSIT_AUTHORIZED"]);
  return {
    verdict: findings.some((f) => blocking.has(f)) ? "WILL_NOT_ARRIVE" : findings.length ? "REVIEW" : "READY",
    findings,
    trust_line: line ? { balance: decimal(String(line.balance).replace(/^-/, "")), limit: decimal(String(line.limit)), room, frozen_by_issuer: Boolean(line.freeze_peer) } : null,
    destination_settings: { requires_destination_tag: dest.requireDestinationTag, deposit_authorization: dest.depositAuth },
  };
}

export async function readPreflight(asset, destination, { amount, tag, sender } = {}, rpc = rippleRpcWithSource) {
  const ledger = await pinnedLedger(rpc);
  const validatedIndex = ledger.index;
  let info;
  try {
    ({ result: info } = await rpc("account_info", { account: destination, ledger_index: validatedIndex }, 6000));
  } catch (error) {
    if (error?.code === "actNotFound") return { ledger, verdict: "WILL_NOT_ARRIVE", findings: ["ACCOUNT_NOT_FOUND"] };
    throw error;
  }
  const { result: lines, endpoint } = await rpc("account_lines", { account: destination, peer: asset.issuer, ledger_index: validatedIndex }, 8000);
  const line = (lines?.lines ?? []).find((l) => l.currency === asset.currency) ?? null;
  const { result: issuerInfo } = await rpc("account_info", { account: asset.issuer, ledger_index: validatedIndex }, 6000);
  let depositAuthorized;
  if (sender && flagsOf(info).depositAuth) {
    const { result } = await rpc("deposit_authorized", { source_account: sender, destination_account: destination, ledger_index: validatedIndex }, 6000);
    depositAuthorized = result?.deposit_authorized === true;
  }
  return { ledger, source: endpoint, destination, ...preflightOf({ info, line, issuerFlags: flagsOf(issuerInfo), depositAuthorized }, { amount, tag }) };
}

/* ── Month-end statement ──────────────────────────────────────────── */

/**
 * The index of a ledger below the latest validated one, read and checked.
 * `validatedIndex` is at or below a ledger already read as validated, and
 * the reply's own validated flag is checked.
 */
async function ledgerAt(rpc, validatedIndex) {
  const { result } = await rpc("ledger", { ledger_index: validatedIndex, transactions: false, expand: false }, 6000);
  const anchor = requireLedgerHeader(result, validatedIndex);
  return { hash: anchor.hash, index: anchor.index, close_time: anchor.closeTime };
}

/**
 * The last validated ledger that closed at or before `when` (a Date).
 * Interpolates from the ledger close rate and corrects, so a date a month
 * back takes a handful of reads rather than a binary search.
 */
export async function findLedgerAt(when, rpc = rippleRpcWithSource, latest) {
  latest ??= await pinnedLedger(rpc);
  const target = Math.floor(when.getTime() / 1000) - RIPPLE_EPOCH;
  const top = await ledgerAt(rpc, latest.index);
  if (!Number.isFinite(target) || top.hash !== latest.hash.toUpperCase()) throw new Error("Historical anchor does not match the validated ledger");
  if (top.close_time <= target) return top;
  let lo = { index: 32570, close_time: -Infinity }, hi = top;
  let guess = Math.max(lo.index + 1, Math.round(top.index - (top.close_time - target) / 3.9));
  for (let i = 0; i < 24 && hi.index - lo.index > 1; i += 1) {
    guess = Math.min(hi.index - 1, Math.max(lo.index + 1, guess));
    const l = await ledgerAt(rpc, guess);
    if (l.close_time <= target) lo = l; else hi = l;
    if (hi.index - lo.index <= 1) break;
    // Next guess from the local close rate between the two bounds, nudged inside them.
    const rate = Number.isFinite(lo.close_time) ? (hi.close_time - lo.close_time) / (hi.index - lo.index) : 3.9;
    const step = Math.round((target - l.close_time) / Math.max(rate, 0.5));
    guess = l.close_time <= target ? l.index + Math.max(1, step) : l.index + Math.min(-1, step);
    if (i > 8) guess = Math.floor((lo.index + hi.index) / 2);
  }
  if (lo.index === 32570 && !Number.isFinite(lo.close_time)) {
    const first = await ledgerAt(rpc, lo.index);
    if (first.close_time <= target && hi.index === first.index + 1) return first;
    throw Object.assign(new Error("Historical ledger unavailable at requested time"), { code: "lgrNotFound" });
  }
  if (hi.index - lo.index > 1) throw new Error("Historical search coverage incomplete");
  return lo;
}

export async function readStatement(asset, account, { ledgerIndex, date } = {}, rpc = rippleRpcWithSource) {
  const latest = await pinnedLedger(rpc);
  let at;
  if (date) at = await findLedgerAt(new Date(`${date}T23:59:59Z`), rpc, latest);
  else if (ledgerIndex) {
    if (ledgerIndex > latest.index) throw Object.assign(new Error("Ledger not yet validated"), { code: "lgrNotFound" });
    at = await ledgerAt(rpc, ledgerIndex);
  } else at = latest;
  const validatedIndex = at.index;
  const pinned = { hash: at.hash, index: at.index, closed_at: iso(at.close_time) };
  // A missing or truncated response is not evidence of a zero balance.
  // Account_lines is from the named account's perspective; a negative
  // balance means that account owes the peer, not that it holds tokens.
  let line = null, endpoint, marker;
  const seenMarkers = new Set();
  for (let page = 0; page < 10; page += 1) {
    const reply = await rpc("account_lines", { account, peer: asset.issuer, ledger_index: validatedIndex, ...(marker ? { marker } : {}) }, 8000);
    const result = reply?.result;
    if (result?.validated !== true || Number(result.ledger_index) !== validatedIndex ||
        result.account !== account || (result.ledger_hash != null && result.ledger_hash !== pinned.hash) || !Array.isArray(result.lines) ||
        result.lines.some((l) => !l || l.account !== asset.issuer || typeof l.currency !== "string")) {
      throw new Error("Invalid holder trust-line evidence");
    }
    endpoint = reply.endpoint;
    const matches = result.lines.filter((l) => l.currency === asset.currency);
    if (matches.length > 1) throw new Error("Conflicting holder trust-line evidence");
    if (matches.length === 1) { line = matches[0]; break; }
    if (!result.marker) break;
    marker = result.marker;
    const key = JSON.stringify(marker);
    if (seenMarkers.has(key) || page === 9) throw new Error("Incomplete holder trust-line evidence");
    seenMarkers.add(key);
  }
  if (line && (typeof line.balance !== "string" || typeof line.limit !== "string")) throw new Error("Invalid holder balance evidence");
  const absolute = line ? decimal(line.balance.replace(/^-/, "")) : "0";
  const balance = absolute !== "0" && line?.balance.startsWith("-") ? `-${absolute}` : absolute;
  const direction = balance.startsWith("-") ? "OWES" : balance === "0" ? "ZERO" : "HOLDS";
  const controls = await readControls(asset, rpc, pinned);
  const depth = await readDepth(asset, rpc, pinned);
  const spot = depth.depth.amm?.spot_price_xrp ?? depth.depth.reference_price_xrp;
  return {
    ledger: pinned,
    source: endpoint,
    account,
    holding: { balance, direction, trust_line_present: Boolean(line), frozen_by_issuer: Boolean(line?.freeze_peer), limit: line ? decimal(String(line.limit)) : null },
    valuation: direction !== "OWES" && spot ? { reference_price_xrp: spot, estimated_value_xrp: Number((Number(balance) * spot).toFixed(6)), basis: depth.depth.reference_source, estimate: true } : null,
    issuer_controls_at_ledger: controls.controls,
    exit_depth_at_ledger: depth.depth.ladder,
    supply_on_xrpl_at_ledger: depth.supply_on_xrpl,
  };
}

/* ── Compare ──────────────────────────────────────────────────────── */

export async function readCompare(rpc = rippleRpcWithSource) {
  const ledger = await pinnedLedger(rpc);
  const rows = [];
  let source = null;
  for (const asset of Object.values(ASSETS)) {
    const c = await readControls(asset, rpc, ledger);
    source ??= c.source;
    const d = await readDepth(asset, rpc, ledger);
    const one = d.depth.ladder.find((r) => r.band === 0.01);
    rows.push({
      asset: { id: asset.id, symbol: asset.symbol, issuer: asset.issuer, identity_source: asset.identity_source },
      supply_on_xrpl: d.supply_on_xrpl,
      clawback: c.controls.powers.clawback,
      freeze: c.controls.powers.freeze_individual,
      global_freeze_active: c.controls.powers.global_freeze_active,
      keys_needed_to_act: c.controls.answers.keys_needed_to_act,
      signers: c.controls.authorization.signer_list?.signers ?? null,
      amm_pool: d.depth.amm ? { xrp: d.depth.amm.xrp, coin: d.depth.amm.coin, fee: d.depth.amm.trading_fee } : null,
      sellable_within_1pct: one?.sell.total ?? null,
      sellable_within_1pct_share_of_supply: one?.sell.share_of_supply ?? null,
    });
  }
  return { ledger, source, rows };
}

export { ADDRESS_RE, controlMap };

export const WORKFLOW_LIMITATIONS = Object.freeze({
  supply: "Issuer obligations on the XRP Ledger, read at validated ledgers for each point in time. Changes in reported obligations do not establish minting or redemption. Frozen balances and other gateway categories are not included; operational-wallet balances are not reconciled. Not circulating supply, backing, reserves, or a cross-chain total.",
  lookalikes: "Compares tokens with the stablecoins listed by their issuers' published addresses. There is no ledger-wide index of tokens: this checks the token or wallet you name.",
  preflight: "Reads the destination and its trust line at one validated ledger. Settings can change before a payment is sent; path and liquidity for cross-currency payments are not checked.",
  statement: "Ledger state at the ledger named. Negative balances are obligations, not holdings; no positive holding valuation is given for them. The XRP value is an estimate from the AMM price at that ledger, not a fair-value opinion or accounting advice.",
  compare: "Issuer settings and XRP-pair depth at one ledger for each listed coin. Reserves, legal terms and other networks are not compared.",
  events: "Authority changes the issuer itself signed, from its earliest and most recent transactions. A gap in coverage is stated, never assumed empty.",
});
