#!/usr/bin/env node
/*
 * Top XRPL tokens: who controls the issuer, and where the liquidity is.
 *
 *   node scripts/research/scan-top-tokens.mjs [--window 600] [--top 20]
 *
 * Writes site/data/research/xrpl-top-tokens.json, which
 * scripts/build-top-tokens.mjs renders at /research/top-tokens/.
 *
 * Everything is read from public XRPL nodes; nothing is estimated:
 *
 *   1. Every issued token that appears at least twice in the latest
 *      `--window` validated ledgers is a candidate. No third-party token
 *      index is used, so the list cannot be bought or curated.
 *   2. Candidates are ranked by the XRP in their XRP AMM pool (amm_info),
 *      read at one validated ledger.
 *   3. Each of the top `--top` is read by the unmodified asset-risk handler
 *      (api/_lib/routes/asset-risk.js), the same code as the free public
 *      API, so every row carries that report and its SHA-256 receipt.
 *
 * Run it by hand and commit the result: the site build never reads the
 * ledger for this page, so a deploy cannot change the figures.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rippleRpc } from "../../api/_lib/authority.js";
import assetRisk from "../../api/_lib/routes/asset-risk.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "site/data/research/xrpl-top-tokens.json");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : fallback;
};
const WINDOW = arg("window", 600);
const TOP = arg("top", 20);
const POOLS_KEPT = 40;
const SIZE = 10_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function inParallel(items, workers, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

async function retry(fn, tries = 3) {
  for (let i = 1; ; i++) {
    try { return await fn(); } catch (error) {
      if (i >= tries) throw error;
      await sleep(1500 * i);
    }
  }
}

/** Issued-currency amounts anywhere in a transaction and its delivered amount. */
function issuedIn(value, found) {
  if (!value || typeof value !== "object") return;
  if (typeof value.issuer === "string" && typeof value.currency === "string" && value.currency !== "XRP") {
    const key = `${value.currency}.${value.issuer}`;
    found.set(key, (found.get(key) ?? 0) + 1);
  }
  for (const v of Object.values(value)) if (v && typeof v === "object") issuedIn(v, found);
}

function label(currency) {
  if (currency.length !== 40) return currency;
  const text = Buffer.from(currency, "hex").toString("latin1").replace(/\0+$/, "");
  return /^[\x20-\x7e]+$/.test(text) ? text : currency;
}

function callAssetRisk(query) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      setHeader() { return this; },
      json(body) { resolve({ status: this.statusCode, body }); },
      send(body) { resolve({ status: this.statusCode, body }); },
      end() { resolve({ status: this.statusCode, body: null }); },
    };
    assetRisk({ method: "GET", query, headers: { "x-forwarded-for": "research-scan" }, url: "/api/v1/asset-risk" }, res);
  });
}

function rowFrom(rank, pool, report) {
  const controls = report.issuer_controls;
  const check = Object.fromEntries(controls.checks.map((c) => [c.id, c]));
  const liq = report.liquidity ?? {};
  const mid = liq.reference?.mid ?? null;
  const xrp = (v) => (v == null || mid == null ? 0 : Math.round(v * mid));
  const pct = (v) => (v == null ? null : Math.round(v * 1000) / 10);
  // The API adds NO_TRANSFER_FEE only when the issuer charges one.
  const fee = check.NO_TRANSFER_FEE && !check.NO_TRANSFER_FEE.passed
    ? Number(/([\d.]+)%/.exec(check.NO_TRANSFER_FEE.detail)?.[1] ?? 0) : 0;
  const hasBook = mid != null && ((liq.quoted?.bid ?? 0) + (liq.quoted?.ask ?? 0)) > 0;
  return {
    rank,
    token: report.asset.currency_label,
    currency: report.asset.currency,
    issuer: report.asset.issuer,
    amm_xrp: Math.round(Number(pool.xrp_drops) / 1e6),
    verdict: controls.authority_verdict,
    single_key: !check.NO_UNILATERAL_SIGNER.passed,
    can_freeze: !check.FREEZE_SURRENDERED.passed,
    requires_permission: !check.OPEN_HOLDING.passed,
    frozen_now: !check.NOT_GLOBALLY_FROZEN.passed,
    transfer_fee_pct: fee,
    signer_detail: check.NO_UNILATERAL_SIGNER.detail,
    book_quoted_xrp: hasBook ? xrp(liq.quoted?.bid) + xrp(liq.quoted?.ask) : null,
    book_fillable_xrp: hasBook ? xrp(liq.fillable?.bid) + xrp(liq.fillable?.ask) : null,
    fillable_bid_pct: hasBook ? pct(liq.fillable_ratio?.bid) : null,
    fillable_ask_pct: hasBook ? pct(liq.fillable_ratio?.ask) : null,
    ledger_index: report.ledgers.issuer_controls,
    evaluated_at: report.evaluated_at,
    receipt_sha256: report.receipt.digest,
  };
}

async function main() {
  const head = await rippleRpc("ledger", { ledger_index: "validated" });
  const end = Number(head.ledger_index ?? head.ledger?.ledger_index);
  const seen = new Map();
  let read = 0, failed = 0;
  await inParallel(Array.from({ length: WINDOW }, (_, i) => end - i), 4, async (index) => {
    try {
      const r = await retry(() => rippleRpc("ledger", { ledger_index: index, transactions: true, expand: true }, 20_000));
      for (const entry of r.ledger?.transactions ?? []) {
        const tx = entry.tx_json ?? entry;
        const meta = entry.meta ?? entry.metaData;
        issuedIn({ a: tx.Amount, b: tx.TakerGets, c: tx.TakerPays, d: tx.Asset, e: tx.Asset2, f: tx.SendMax, g: tx.DeliverMin, h: meta?.delivered_amount }, seen);
      }
      read++;
    } catch { failed++; }
    if ((read + failed) % 100 === 0) console.error(`ledgers ${read + failed}/${WINDOW}, tokens ${seen.size}`);
  });

  const candidates = [...seen].filter(([, n]) => n >= 2).map(([key, n]) => {
    const [currency, issuer] = key.split(".");
    return { currency, issuer, seen: n };
  });
  const ammHead = await rippleRpc("ledger", { ledger_index: "validated" });
  const ammLedger = Number(ammHead.ledger_index ?? ammHead.ledger?.ledger_index);
  const pools = [];
  await inParallel(candidates, 4, async (c) => {
    try {
      const r = await retry(() => rippleRpc("amm_info", { asset: { currency: "XRP" }, asset2: { currency: c.currency, issuer: c.issuer }, ledger_index: ammLedger }, 10_000), 2);
      const amm = r.amm;
      if (!amm) return;
      const xrpSide = typeof amm.amount === "string" ? amm.amount : amm.amount2;
      const tokenSide = typeof amm.amount === "object" ? amm.amount : amm.amount2;
      pools.push({ currency: c.currency, issuer: c.issuer, trades_seen: c.seen, amm_account: amm.account, xrp_drops: xrpSide, token_reserve: Number(tokenSide?.value), trading_fee_bps: amm.trading_fee });
    } catch { /* no XRP pool for this token */ }
  });
  pools.sort((a, b) => Number(BigInt(b.xrp_drops) - BigInt(a.xrp_drops)));
  console.error(`candidates ${candidates.length}, XRP pools ${pools.length}`);

  const picked = [];
  const keys = new Set();
  for (const p of pools) {
    const key = `${p.currency}.${p.issuer}`;
    if (keys.has(key)) continue;
    keys.add(key);
    picked.push(p);
    if (picked.length === TOP) break;
  }
  const tokens = [], reports = [];
  for (const [i, pool] of picked.entries()) {
    let answer;
    for (let attempt = 1; attempt <= 3; attempt++) {
      answer = await callAssetRisk({ issuer: pool.issuer, currency: pool.currency, size: String(SIZE) });
      if (answer.status === 200) break;
      await sleep(3000);
    }
    if (answer.status !== 200) throw new Error(`asset-risk ${answer.status} for ${pool.currency}.${pool.issuer}: ${JSON.stringify(answer.body)}`);
    tokens.push(rowFrom(i + 1, pool, answer.body));
    reports.push(answer.body);
    console.error(`${i + 1}. ${answer.body.asset.currency_label} ${answer.body.issuer_controls.authority_verdict}`);
    await sleep(2100); // the handler's own limit is 30 a minute per caller
  }

  const out = {
    schema: "noshashi.research.top-tokens.v1",
    generated_at: new Date().toISOString(),
    method: {
      window_end_ledger: end,
      window_ledgers: WINDOW,
      ledgers_read: read,
      ledgers_refused: failed,
      tokens_seen: seen.size,
      candidates: candidates.length,
      xrp_amm_pools: pools.length,
      amm_ledger: ammLedger,
      ranking: `Issued tokens appearing at least twice in the ${WINDOW} validated ledgers ending ${end}, ranked by the XRP in their XRP AMM pool at ledger ${ammLedger}.`,
      checks: "Each token is read by NOSHASHI's public asset-risk check (GET /api/v1/asset-risk), unmodified: issuer controls at one validated ledger, and the XRP order book within 10% of a reference mid, up to 100 offers a side, counting only funded offers.",
    },
    tokens,
    pools: pools.slice(0, POOLS_KEPT).map((p, i) => ({
      rank: i + 1, token: label(p.currency), currency: p.currency, issuer: p.issuer,
      amm_xrp: Math.round(Number(p.xrp_drops) / 1e6), token_reserve: p.token_reserve, trades_seen: p.trades_seen, amm_account: p.amm_account,
    })),
    reports,
  };
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(out, null, 1) + "\n");
  console.error(`wrote ${path.relative(ROOT, OUT)}`);
}

await main();
