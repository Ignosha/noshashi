import { renderPage } from "../api/_lib/shell.js";
import { esc } from "../api/_lib/html.js";
import { ASSETS, BANDS } from "../api/_lib/stablecoin.js";
import { STABLECOIN_PLANS } from "../api/_lib/stablecoin-keys.js";

/*
 * /stablecoins/ — the Stablecoin Desk: a workspace over the Stablecoin
 * Desk API. Every reading on the page is a call to the same public API a
 * team would integrate, shown with its ledger, node and receipt, so what
 * a visitor sees in the browser is exactly what the API returns.
 */

export const STABLECOIN_PAGES = [["/stablecoins/", "weekly", "0.8"]];

const RL = ASSETS.rlusd;
const usd = (n) => `$${n.toLocaleString("en-US")}`;

const plans = [
  ["free", "Try it in the browser or a script.", ["Control map, exit depth and single payment proof", "12 calls a minute", "Every answer with ledger, node and SHA-256 receipt"]],
  ["builder", "One product accepting RLUSD.", ["Everything in Free", "Batch reconciliation, 25 payments a call", "Signed evidence report on demand", "60 calls a minute"]],
  ["team", "Treasury, payments or listing teams.", ["Everything in Builder", "Batch reconciliation, 100 payments a call", "120 calls a minute", "Onboarding call for your workflow"]],
  ["institution", "Exchanges, custodians, auditors.", ["Everything in Team", "Batch reconciliation, 250 payments a call", "300 calls a minute", "Invoice or bank transfer, annual terms"]],
];

const endpoint = (method, path, plan, what, example) => `<article class="scd-endpoint">
  <p class="scd-kicker"><span class="scd-method">${method}</span> ${esc(path)} <span class="scd-plan">${plan}</span></p>
  <p>${what}</p>
  <pre><code>${esc(example)}</code></pre>
</article>`;

export async function buildStablecoins(write) {
  const body = `<div class="scd">
  <div class="scd-top"><a href="/">NOSHASHI / LEDGER DESK</a><span>STABLECOIN DESK · ${RL.symbol} · API v1</span></div>

  <section class="scd-hero">
    <p class="scd-kicker">THE STABLECOIN DESK</p>
    <h1>Hold it. Accept it. List it.<br><em>Read it first.</em></h1>
    <p class="scd-intro">Three questions every team handling ${RL.symbol} has to answer, read live from the XRP Ledger and served as an API.</p>
    <ol class="scd-questions">
      <li><span>01</span>What can the issuer do to our balance, and how many keys must agree?</li>
      <li><span>02</span>How much could we actually exchange on the ledger before the price moves?</li>
      <li><span>03</span>Did this payment really settle the invoice, in the real coin?</li>
    </ol>
    <p><button type="button" class="scd-button" id="scd-run-all">Read the ledger now</button> <a class="scd-link" href="#api">Use the API →</a></p>
    <p class="scd-meta" id="scd-status" role="status" aria-live="polite">Nothing read yet. Every reading below is one call to the public API and runs only when you ask.</p>
  </section>

  <section class="scd-bench" id="controls" aria-labelledby="controls-title">
    <header><p class="scd-kicker">01 / ISSUER CONTROL MAP</p><h2 id="controls-title">What the issuer can do.<br><em>Who has to agree.</em></h2>
    <p>A stablecoin issuer on the XRP Ledger can keep powers over every holder's balance. This reads them from the issuer account itself, then works out the smallest group of signers that can use them.</p></header>
    <button type="button" class="scd-button scd-ghost" data-read="controls">Read issuer controls</button>
    <div class="scd-out" id="controls-out"><p class="scd-empty">Not read.</p></div>
  </section>

  <section class="scd-bench" id="depth" aria-labelledby="depth-title">
    <header><p class="scd-kicker">02 / EXIT DEPTH LADDER</p><h2 id="depth-title">Supply is not liquidity.<br><em>Measure the exit.</em></h2>
    <p>How much ${RL.symbol} a taker could sell for XRP, or buy with it, before the marginal price moves ${BANDS.map((b) => `${b * 100}%`).join(", ")}. The AMM pool from its own formula and fee, the order book from funded offers only, both at one validated ledger.</p></header>
    <button type="button" class="scd-button scd-ghost" data-read="depth">Read exit depth</button>
    <div class="scd-out" id="depth-out"><p class="scd-empty">Not read.</p></div>
  </section>

  <section class="scd-bench" id="payment" aria-labelledby="payment-title">
    <header><p class="scd-kicker">03 / PAYMENT PROOF</p><h2 id="payment-title">Paid, or just sent?<br><em>Check the coin, the account, the amount.</em></h2>
    <p>Anyone can create a token called ${RL.symbol}. A payment only settles an invoice if it delivered the real coin, from issuer <span class="scd-mono">${RL.issuer}</span>, to the right account and tag, for the full amount. The amount checked is what the ledger says was delivered, not what the sender asked to send.</p></header>
    <form class="scd-form" id="payment-form">
      <label>Transaction hash<input name="hash" required pattern="[A-Fa-f0-9]{64}" maxlength="64" autocomplete="off" spellcheck="false" placeholder="64 hexadecimal characters"></label>
      <div class="scd-row">
        <label>Invoice amount (${RL.symbol})<input name="amount" inputmode="decimal" placeholder="e.g. 1250.50"></label>
        <label>Your receiving account<input name="destination" spellcheck="false" placeholder="r…"></label>
        <label>Destination tag<input name="tag" inputmode="numeric" placeholder="optional"></label>
      </div>
      <button type="submit" class="scd-button scd-ghost">Check payment</button>
    </form>
    <div class="scd-out" id="payment-out"><p class="scd-empty">No payment checked.</p></div>
  </section>

  <section class="scd-bench" id="reconcile" aria-labelledby="reconcile-title">
    <header><p class="scd-kicker">04 / BATCH RECONCILIATION · TEAM API</p><h2 id="reconcile-title">A day of receipts.<br><em>One answer.</em></h2>
    <p>Paste one payment per line: <span class="scd-mono">hash, amount, destination, tag, reference</span>. The browser preview checks up to 10 lines through the free endpoint, one at a time. Paid plans send the whole file to <span class="scd-mono">POST /api/v1/stablecoin/reconcile</span> and get totals and a receipt in one call.</p></header>
    <form class="scd-form" id="reconcile-form">
      <label>Payments<textarea name="rows" rows="6" spellcheck="false" placeholder="17553A61E5BDDEEB3E36CB6594C7DC3BB3C41BB597A98D7DD5FFB76419649C20, 0.006, ra9b6JX5aPVbdJhogDDddsRAcasWg7gzC3, , INV-1042"></textarea></label>
      <button type="submit" class="scd-button scd-ghost">Reconcile preview</button>
    </form>
    <div class="scd-out" id="reconcile-out"><p class="scd-empty">Nothing reconciled.</p></div>
  </section>

  <section class="scd-bench" id="api" aria-labelledby="api-title">
    <header><p class="scd-kicker">05 / THE API</p><h2 id="api-title">Everything above,<br><em>in your own systems.</em></h2>
    <p>JSON over HTTPS. Read-only: nothing is signed or submitted, and no key, seed or wallet access is ever requested. Every answer names the validated ledger it read and the node that answered, and carries a SHA-256 receipt over the canonical report, so a stored answer can be checked later.</p></header>
    <div class="scd-endpoints">
      ${endpoint("GET", "/api/v1/stablecoin/controls?asset=rlusd", "FREE", "Issuer powers, authorization paths, signer quorum and the fewest keys that can act.", "curl https://www.noshashi.app/api/v1/stablecoin/controls?asset=rlusd")}
      ${endpoint("GET", "/api/v1/stablecoin/depth?asset=rlusd", "FREE", "Exit depth ladder against XRP: AMM, funded book and total per band, as a share of XRPL supply.", "curl https://www.noshashi.app/api/v1/stablecoin/depth?asset=rlusd")}
      ${endpoint("GET", "/api/v1/stablecoin/payment?asset=rlusd&hash=…&amount=…&destination=r…&tag=…", "FREE", "One payment against one invoice. Verdicts: PAID_IN_FULL, UNDERPAID, OVERPAID, WRONG_DESTINATION, WRONG_TAG, LOOKALIKE_ISSUER, WRONG_ASSET, FAILED, NOT_VALIDATED.", "curl 'https://www.noshashi.app/api/v1/stablecoin/payment?asset=rlusd&hash=<HASH>&amount=1250.50&destination=r…'")}
      ${endpoint("POST", "/api/v1/stablecoin/reconcile", "BUILDER+", "Up to 250 payments a call with exact delivered and expected totals and a count per verdict.", `curl -X POST https://www.noshashi.app/api/v1/stablecoin/reconcile \\
  -H 'Authorization: Bearer nsh_stc_…' -H 'Content-Type: application/json' \\
  -d '{"asset":"rlusd","payments":[{"hash":"<HASH>","amount":"1250.50","destination":"r…","reference":"INV-1042"}]}'`)}
      ${endpoint("GET", "/api/v1/stablecoin/report?asset=rlusd", "BUILDER+", "Controls, exit depth and supply pinned to one validated ledger: the record a treasury or auditor files each month.", "curl -H 'Authorization: Bearer nsh_stc_…' https://www.noshashi.app/api/v1/stablecoin/report?asset=rlusd")}
    </div>
  </section>

  <section class="scd-bench" id="plans" aria-labelledby="plans-title">
    <header><p class="scd-kicker">06 / PLANS</p><h2 id="plans-title">Start free.<br><em>Pay when it runs your workflow.</em></h2>
    <p>Keys are issued after the first invoice is paid. Cancel any month.</p></header>
    <div class="scd-plans">${plans.map(([id, who, items]) => {
      const p = STABLECOIN_PLANS[id];
      const cta = id === "free"
        ? `<a class="scd-link" href="#controls">Start reading →</a>`
        : `<a class="scd-button${id === "team" ? "" : " scd-ghost"}" href="mailto:institutions@noshashi.app?subject=${encodeURIComponent(`Stablecoin Desk API: ${p.label} plan`)}">Order ${esc(p.label)}</a>`;
      return `<article class="scd-plan${id === "team" ? " scd-plan-lead" : ""}"><p class="scd-kicker">${esc(p.label.toUpperCase())}</p><p class="scd-price">${p.monthly_usd ? `${usd(p.monthly_usd)}<span>/month</span>` : "Free"}</p><p>${who}</p><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>${cta}</article>`;
    }).join("")}</div>
  </section>

  <section class="scd-register" aria-labelledby="register-title">
    <p class="scd-kicker">SOURCE REGISTER</p><h2 id="register-title">Identity. Method. Limits.</h2>
    <p class="scd-mono">${RL.symbol} issuer ${RL.issuer}<br>currency ${RL.currency}</p>
    <p><a href="${RL.identity_source}">Ripple: official ${RL.symbol} token addresses ↗</a> · <a href="/intelligence/rlusd/">Cross-chain supply on the RLUSD Evidence Desk ↗</a></p>
    <p>Readings come from public XRP Ledger servers at a validated ledger. They describe ledger state; they are not reserves, attestations, legal rights, a quote or advice. Depth covers XRP pairs on the ledger only and excludes redemption with the issuer. Who controls each signer key is not visible on the ledger.</p>
  </section>
</div>`;

  await write("stablecoins/index.html", renderPage({
    title: "Stablecoin Desk API: RLUSD issuer controls, exit depth and payment proof · NOSHASHI",
    description: "Live XRP Ledger evidence for teams handling RLUSD: what the issuer can do and how many keys must agree, how much can really be exchanged, and whether a payment settled an invoice. Free API, paid batch and reports.",
    path: "/stablecoins/",
    current: "products",
    head: '<link rel="stylesheet" href="/assets/stablecoins.css">',
    scripts: '<script type="module" src="/assets/stablecoins.js"></script>',
    body,
  }));
}
