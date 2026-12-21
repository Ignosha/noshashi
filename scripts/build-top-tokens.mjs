/*
 * /research/top-tokens/ — the top XRPL tokens by XRP in their AMM pool:
 * who controls each issuer, and how much of the visible liquidity is real.
 *
 * Rendered from the committed snapshot site/data/research/xrpl-top-tokens.json,
 * which scripts/research/scan-top-tokens.mjs writes from live ledger reads.
 * The build never reads the ledger for this page, so a deploy cannot move
 * a figure; every number here is computed from that file. The page needs
 * no script.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { breadcrumb, renderPage } from "../api/_lib/shell.js";
import { esc } from "../api/_lib/html.js";
import { ASSETS } from "../api/_lib/stablecoin.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SNAPSHOT = path.join(ROOT, "site/data/research/xrpl-top-tokens.json");
const PATH = "/research/top-tokens/";
const DATA_URL = "/data/research/xrpl-top-tokens.json";
const SCRIPT_URL = "https://github.com/Ignosha/noshashi/blob/main/scripts/research/scan-top-tokens.mjs";
export const TOP_TOKENS_PAGES = [[PATH, "monthly", "0.7"]];

const int = (n) => Number(n).toLocaleString("en-US");
const pct = (n) => (n == null ? "—" : `${Number(n).toFixed(1)}%`);

/** Issuer identities the issuer itself published (api/_lib/stablecoin.js). */
const PUBLISHED = Object.fromEntries(Object.values(ASSETS).map((a) => [a.issuer, a]));

/** Headline figures, all computed from the snapshot's rows. */
export function summarize(snapshot) {
  const rows = snapshot.tokens;
  const amm = rows.reduce((s, r) => s + r.amm_xrp, 0);
  const book = rows.reduce((s, r) => s + (r.book_fillable_xrp ?? 0), 0);
  const ledgers = rows.map((r) => r.ledger_index);
  const times = rows.map((r) => r.evaluated_at).sort();
  return {
    count: rows.length,
    singleKey: rows.filter((r) => r.single_key).length,
    canFreeze: rows.filter((r) => r.can_freeze).length,
    feeCharging: rows.filter((r) => r.transfer_fee_pct > 0).length,
    oneSideUnfunded: rows.filter((r) => (r.fillable_bid_pct ?? 100) < 50 || (r.fillable_ask_pct ?? 100) < 50).length,
    noBook: rows.filter((r) => r.book_fillable_xrp == null).length,
    ammXrp: amm,
    bookXrp: book,
    ammToBook: book > 0 ? Math.round((amm / book) * 10) / 10 : null,
    ledgerMin: Math.min(...ledgers),
    ledgerMax: Math.max(...ledgers),
    from: times[0],
    to: times[times.length - 1],
  };
}

/** Currency codes issued by more than one account among the kept pools. */
export function sameCode(snapshot) {
  const groups = new Map();
  for (const p of snapshot.pools) {
    if (!groups.has(p.token)) groups.set(p.token, []);
    groups.get(p.token).push(p);
  }
  return [...groups].filter(([, ps]) => new Set(ps.map((p) => p.issuer)).size > 1).map(([token, ps]) => ({ token, pools: ps }));
}

function when(from, to) {
  const a = new Date(from), b = new Date(to);
  const day = a.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const hm = (d) => d.toISOString().slice(11, 16);
  return `${day}, ${hm(a)}–${hm(b)} UTC`;
}

/** Bar width on a log scale from 100 XRP to the largest value. */
function logWidth(value, max) {
  if (!value || value <= 100) return 0;
  return Math.max(0.5, (Math.log10(value) - 2) / (Math.log10(max) - 2) * 100);
}

export function renderTopTokens(snapshot) {
  const s = summarize(snapshot);
  const rows = [...snapshot.tokens].sort((a, b) => a.rank - b.rank);
  const max = Math.max(...rows.map((r) => Math.max(r.amm_xrp, r.book_fillable_xrp ?? 0)));
  const m = snapshot.method;

  const bars = rows.map((r) => `
        <li>
          <span class="tt-name"><span class="tt-rank">${r.rank}</span> ${esc(r.token)}</span>
          <span class="tt-bars">
            <span class="tt-bar tt-amm" style="width:${logWidth(r.amm_xrp, max).toFixed(1)}%"></span>
            <span class="tt-bar tt-book" style="width:${logWidth(r.book_fillable_xrp, max).toFixed(1)}%"></span>
          </span>
          <span class="tt-vals"><span>${int(r.amm_xrp)}</span><span>${r.book_fillable_xrp == null ? "no order book" : int(r.book_fillable_xrp)}</span></span>
        </li>`).join("");

  const same = sameCode(snapshot).map((g) => `
        <li><b>${esc(g.token)}</b> from ${g.pools.length} issuers:
          ${g.pools.map((p) => {
            const pub = PUBLISHED[p.issuer];
            const note = pub && pub.symbol === g.token
              ? `the issuer <a href="${esc(pub.identity_source)}">published</a> for ${esc(pub.name)}`
              : "not matched to an issuer publication NOSHASHI tracks";
            return `<span class="tt-addr">${esc(p.issuer)}</span> (pool rank ${p.rank}, ${int(p.amm_xrp)} XRP, ${note})`;
          }).join("; ")}</li>`).join("");

  const table = rows.map((r) => {
    const check = `/api/v1/asset-risk?issuer=${encodeURIComponent(r.issuer)}&amp;currency=${encodeURIComponent(r.currency)}`;
    const low = (v) => (v != null && v < 50 ? ' class="tt-bad"' : "");
    return `
          <tr>
            <td class="n">${r.rank}</td><td>${esc(r.token)}</td><td class="tt-addr">${esc(r.issuer)}</td>
            <td class="n">${int(r.amm_xrp)}</td>
            <td${r.verdict === "no-go" ? ' class="tt-bad"' : ""}>${esc(r.verdict.toUpperCase())}</td>
            <td${r.single_key ? ' class="tt-bad"' : ""}>${r.single_key ? "Yes" : "No"}</td>
            <td${r.can_freeze ? ' class="tt-hold"' : ""}>${r.can_freeze ? "Yes" : "No"}</td>
            <td class="n">${r.transfer_fee_pct.toFixed(2)}%</td>
            <td class="n"${low(r.fillable_bid_pct)}>${pct(r.fillable_bid_pct)}</td>
            <td class="n"${low(r.fillable_ask_pct)}>${pct(r.fillable_ask_pct)}</td>
            <td class="n">${int(r.ledger_index)}</td>
            <td class="tt-addr" title="${esc(r.receipt_sha256)}">${esc(r.receipt_sha256.slice(0, 16))}…</td>
            <td><a href="${check}">Re-check</a></td>
          </tr>`;
  }).join("");

  const limitations = (snapshot.reports[0]?.limitations ?? []).map((l) => `<li>${esc(l)}</li>`).join("");

  return `
    <div class="tt-page">
      <section class="tt-hero" aria-labelledby="tt-title">
        <p class="eyebrow">NOSHASHI / RESEARCH</p>
        <h1 id="tt-title">The top ${s.count} XRPL tokens, read from the ledger.</h1>
        <p class="tt-lead">Who controls each issuer, and how much of the liquidity you can see is real.</p>
        <p>Of the ${s.count} issued tokens with the most XRP in their AMM pools, <b>${s.singleKey}</b> have an issuer that one key can sign for, and <b>${s.canFreeze}</b> have an issuer that can still freeze holders. Together their AMM pools hold <b>${s.ammToBook ?? "—"}×</b> the XRP their order books can actually fill.</p>
        <p class="tt-note">Read at validated ledgers ${int(s.ledgerMin)} to ${int(s.ledgerMax)}, ${esc(when(s.from, s.to))}. A snapshot of ledger facts: not a rating, not investment advice.</p>
        <dl class="tt-stats">
          <div><dt>One key signs for the issuer</dt><dd>${s.singleKey} <small>of ${s.count}</small></dd></div>
          <div><dt>Issuer can still freeze holders</dt><dd>${s.canFreeze} <small>of ${s.count}</small></dd></div>
          <div><dt>Order book with one side under half fillable</dt><dd>${s.oneSideUnfunded} <small>of ${s.count}</small></dd></div>
          <div><dt>AMM XRP against fillable order-book XRP</dt><dd>${s.ammToBook ?? "—"}<small>×</small></dd></div>
        </dl>
      </section>

      <section class="tt-block" aria-labelledby="tt-liq">
        <p class="eyebrow">01 / WHERE THE LIQUIDITY IS</p>
        <h2 id="tt-liq">Most of it sits in the AMM, not the order book.</h2>
        <p>XRP in each token's AMM pool (${int(s.ammXrp)} in all) against the XRP its order book can fill on both sides within 10% of the price (${int(s.bookXrp)} in all). Log scale. A tool that reads only the order book misses most of where these tokens trade.</p>
        <p class="tt-legend"><span><i class="tt-key tt-amm"></i>AMM pool, XRP</span><span><i class="tt-key tt-book"></i>Order book, fillable XRP</span></p>
        <ol class="tt-chart" aria-label="XRP in each token's AMM pool and fillable order book">${bars}
        </ol>
      </section>

      <section class="tt-block" aria-labelledby="tt-same">
        <p class="eyebrow">02 / SAME CODE, DIFFERENT ISSUER</p>
        <h2 id="tt-same">A ticker is not a name anyone owns.</h2>
        <p>Anyone can issue a token under any currency code. Among the ${snapshot.pools.length} largest XRP AMM pools, these codes come from more than one issuer, so a wallet showing the code alone does not say which one you hold.</p>
        <ul class="tt-same">${same || "<li>None among these pools.</li>"}
        </ul>
      </section>

      <section class="tt-block" aria-labelledby="tt-all">
        <p class="eyebrow">03 / EVERY TOKEN, EVERY CHECK</p>
        <h2 id="tt-all">The full register.</h2>
        <p>HOLD here mostly means supply concentration was not measured, which the check reports as an abstention, not a pass. NO-GO means one key controls the issuer. Fillable is the share of quoted depth whose owners held the funds. <i>Re-check</i> reads the token live through the free API, so its figures and receipt will differ as the ledger moves.</p>
        <div class="tt-scroll" tabindex="0" role="region" aria-label="All ${s.count} tokens">
          <table>
            <thead><tr>
              <th class="n">#</th><th>Token</th><th>Issuer</th><th class="n">AMM pool, XRP</th><th>Verdict</th><th>One key signs</th><th>Can freeze</th>
              <th class="n">Transfer fee</th><th class="n">Bid fillable</th><th class="n">Ask fillable</th><th class="n">Ledger</th><th>Receipt (SHA-256)</th><th></th>
            </tr></thead>
            <tbody>${table}
            </tbody>
          </table>
        </div>
      </section>

      <section class="tt-block" aria-labelledby="tt-method">
        <p class="eyebrow">04 / METHOD</p>
        <h2 id="tt-method">How these were chosen and read.</h2>
        <ul class="tt-method">
          <li><b>Which tokens.</b> ${esc(m.ranking)} ${int(m.ledgers_read)} of the ${int(m.window_ledgers)} ledgers were read (${int(m.ledgers_refused)} refused or timed out by the public node); ${int(m.tokens_seen)} issued tokens were seen, ${int(m.candidates)} at least twice, ${int(m.xrp_amm_pools)} with an XRP AMM pool. No third-party token index is used.</li>
          <li><b>Each row.</b> ${esc(m.checks)} The full reports, each with its SHA-256 receipt, are in the data file.</li>
          <li><b>One key signs</b>: no signer list, and the master key or a single regular key can sign for the issuer. <b>Can freeze</b>: the issuer has not permanently given up freezing holders.</li>
          <li><b>Reproduce it.</b> <a href="${DATA_URL}">Download the data (JSON)</a> or run <a href="${SCRIPT_URL}">scripts/research/scan-top-tokens.mjs</a> against any public XRPL node.</li>
        </ul>
        <p class="tt-note">What the check does not cover:</p>
        <ul class="tt-method">${limitations}</ul>
      </section>
    </div>`;
}

export async function buildTopTokens(write) {
  const snapshot = JSON.parse(await readFile(SNAPSHOT, "utf8"));
  const s = summarize(snapshot);
  await write("research/top-tokens/index.html", renderPage({
    title: `Top ${s.count} XRPL tokens: issuer controls and real liquidity | NOSHASHI Research`,
    description: `${s.singleKey} of the top ${s.count} XRPL tokens have an issuer one key can sign for; their AMM pools hold ${s.ammToBook}× the XRP their order books can fill. Read from the ledger, with receipts.`,
    path: PATH,
    current: "research",
    body: renderTopTokens(snapshot),
    head: '<link rel="stylesheet" href="/assets/top-tokens.css">',
    structured: [breadcrumb("Top XRPL tokens", PATH)],
  }));
}
