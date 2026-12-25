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
const US = ASSETS.usdc;
const usd = (n) => `$${n.toLocaleString("en-US")}`;

const plans = [
  ["free", "Try it in the browser or a script.", ["Controls, depth, supply log, issuer events", "Lookalike scan, payment preflight and proof", "RLUSD vs USDC and cross-chain supply", "12 calls a minute, every answer with a SHA-256 receipt"]],
  ["builder", "One product accepting RLUSD.", ["Everything in Free", "Batch reconciliation, 25 payments a call", "Month-end holder statements for auditors", "Evidence report on demand", "60 calls a minute"]],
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
  <div class="scd-top"><a href="/">NOSHASHI / LEDGER DESK</a><span>STABLECOIN DESK · ${RL.symbol} · ${US.symbol} · API v1</span></div>

  <section class="scd-hero">
    <p class="scd-kicker">THE STABLECOIN DESK</p>
    <h1>Hold it. Accept it. List it.<br><em>Read it first.</em></h1>
    <p class="scd-intro">The questions every team handling ${RL.symbol} or ${US.symbol} has to answer, read live from the XRP Ledger and served as an API.</p>
    <ol class="scd-questions">
      <li><span>01</span>What can the issuer do to our balance, and how many keys must agree?</li>
      <li><span>02</span>How much could we actually exchange on the ledger before the price moves?</li>
      <li><span>03</span>How much was minted or burned this week, and what did the issuer change?</li>
      <li><span>04</span>Is the token in this wallet the real coin, or a copy?</li>
      <li><span>05</span>Will this payment arrive, and did it really settle the invoice?</li>
      <li><span>06</span>What did we hold at month end, for the auditor?</li>
    </ol>
    <fieldset class="scd-coin" id="scd-coin"><legend class="scd-kicker">COIN</legend>
      <label><input type="radio" name="coin" value="rlusd" checked> ${RL.symbol}</label>
      <label><input type="radio" name="coin" value="usdc"> ${US.symbol}</label>
    </fieldset>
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

  <section class="scd-bench" id="supply" aria-labelledby="supply-title">
    <header><p class="scd-kicker">03 / SUPPLY LOG · MINT AND BURN</p><h2 id="supply-title">How much was issued.<br><em>How much was redeemed.</em></h2>
    <p>The issuer's obligations read exactly at the ledger that closed 1, 7 and 30 days ago, against the latest validated ledger. A rise is net issuance on the XRP Ledger; a fall is net redemption or clawback.</p></header>
    <button type="button" class="scd-button scd-ghost" data-read="supply-log">Read supply log</button>
    <div class="scd-out" id="supply-log-out"><p class="scd-empty">Not read.</p></div>
  </section>

  <section class="scd-bench" id="events" aria-labelledby="events-title">
    <header><p class="scd-kicker">04 / ISSUER EVENTS</p><h2 id="events-title">Every power it switched on.<br><em>Every key it changed.</em></h2>
    <p>Authority changes the issuer signed itself: clawback, freeze, master key, signer list, regular key. For an email the moment one happens, subscribe to <a href="/watch/">Issuer Watch</a>.</p></header>
    <form class="scd-form" id="events-form">
      <div class="scd-row"><label>Since (optional)<input name="since" type="date"></label></div>
      <button type="submit" class="scd-button scd-ghost">Read issuer events</button>
    </form>
    <div class="scd-out" id="events-out"><p class="scd-empty">Not read.</p></div>
  </section>

  <section class="scd-bench" id="lookalikes" aria-labelledby="lookalikes-title">
    <header><p class="scd-kicker">05 / LOOKALIKE SCAN</p><h2 id="lookalikes-title">Same name.<br><em>Different issuer.</em></h2>
    <p>Anyone can issue a token whose code reads ${RL.symbol} or ${US.symbol}. This reads every trust line of a wallet and flags tokens that copy the code, or a near spelling such as R1USD, from an issuer that is not the published one.</p></header>
    <form class="scd-form" id="lookalikes-form">
      <label>Wallet address<input name="account" required pattern="r[1-9A-HJ-NP-Za-km-z]{24,34}" spellcheck="false" autocomplete="off" placeholder="r…"></label>
      <button type="submit" class="scd-button scd-ghost">Scan wallet</button>
    </form>
    <div class="scd-out" id="lookalikes-out"><p class="scd-empty">No wallet scanned.</p></div>
  </section>

  <section class="scd-bench" id="preflight" aria-labelledby="preflight-title">
    <header><p class="scd-kicker">06 / PAYMENT PREFLIGHT</p><h2 id="preflight-title">Before you send.<br><em>Will it arrive?</em></h2>
    <p>A stablecoin payment fails if the receiver has no trust line, too low a limit, a freeze, a missing issuer authorization or a required tag you did not set. This reads all of them at one validated ledger.</p></header>
    <form class="scd-form" id="preflight-form">
      <label>Receiving account<input name="destination" required pattern="r[1-9A-HJ-NP-Za-km-z]{24,34}" spellcheck="false" autocomplete="off" placeholder="r…"></label>
      <div class="scd-row">
        <label>Amount<input name="amount" inputmode="decimal" placeholder="optional"></label>
        <label>Destination tag<input name="tag" inputmode="numeric" placeholder="optional"></label>
        <label>Your sending account<input name="sender" spellcheck="false" placeholder="optional, r…"></label>
      </div>
      <button type="submit" class="scd-button scd-ghost">Run preflight</button>
    </form>
    <div class="scd-out" id="preflight-out"><p class="scd-empty">Nothing checked.</p></div>
  </section>

  <section class="scd-bench" id="payment" aria-labelledby="payment-title">
    <header><p class="scd-kicker">07 / PAYMENT PROOF</p><h2 id="payment-title">Paid, or just sent?<br><em>Check the coin, the account, the amount.</em></h2>
    <p>Anyone can create a token called ${RL.symbol}. A payment only settles an invoice if it delivered the real coin, from the published issuer (<span class="scd-mono">${RL.issuer}</span> for ${RL.symbol}), to the right account and tag, for the full amount. The amount checked is what the ledger says was delivered, not what the sender asked to send.</p></header>
    <form class="scd-form" id="payment-form">
      <label>Transaction hash<input name="hash" required pattern="[A-Fa-f0-9]{64}" maxlength="64" autocomplete="off" spellcheck="false" placeholder="64 hexadecimal characters"></label>
      <div class="scd-row">
        <label>Invoice amount<input name="amount" inputmode="decimal" placeholder="e.g. 1250.50"></label>
        <label>Your receiving account<input name="destination" spellcheck="false" placeholder="r…"></label>
        <label>Destination tag<input name="tag" inputmode="numeric" placeholder="optional"></label>
      </div>
      <button type="submit" class="scd-button scd-ghost">Check payment</button>
    </form>
    <div class="scd-out" id="payment-out"><p class="scd-empty">No payment checked.</p></div>
  </section>

  <section class="scd-bench" id="reconcile" aria-labelledby="reconcile-title">
    <header><p class="scd-kicker">08 / BATCH RECONCILIATION · BUILDER API</p><h2 id="reconcile-title">A day of receipts.<br><em>One answer.</em></h2>
    <p>Paste one payment per line: <span class="scd-mono">hash, amount, destination, tag, reference</span>. The browser preview checks up to 10 lines through the free endpoint, one at a time. Paid plans send the whole file to <span class="scd-mono">POST /api/v1/stablecoin/reconcile</span> and get totals and a receipt in one call.</p></header>
    <form class="scd-form" id="reconcile-form">
      <label>Payments<textarea name="rows" rows="6" spellcheck="false" placeholder="17553A61E5BDDEEB3E36CB6594C7DC3BB3C41BB597A98D7DD5FFB76419649C20, 0.006, ra9b6JX5aPVbdJhogDDddsRAcasWg7gzC3, , INV-1042"></textarea></label>
      <button type="submit" class="scd-button scd-ghost">Reconcile preview</button>
    </form>
    <div class="scd-out" id="reconcile-out"><p class="scd-empty">Nothing reconciled.</p></div>
  </section>

  <section class="scd-bench" id="statement" aria-labelledby="statement-title">
    <header><p class="scd-kicker">09 / MONTH-END STATEMENT · BUILDER API</p><h2 id="statement-title">What we held at close.<br><em>Proved for the auditor.</em></h2>
    <p>A wallet's balance at the last ledger that closed on a date, with the issuer's controls, exit depth and total supply at that same ledger, and an XRP value estimate from the AMM price. Needs a paid key; the key is sent only with this request and is not stored by the page.</p></header>
    <form class="scd-form" id="statement-form">
      <div class="scd-row">
        <label>Holder account<input name="account" required pattern="r[1-9A-HJ-NP-Za-km-z]{24,34}" spellcheck="false" autocomplete="off" placeholder="r…"></label>
        <label>Date (end of day, UTC)<input name="date" type="date" required></label>
        <label>API key<input name="key" type="password" autocomplete="off" spellcheck="false" placeholder="nsh_stc_…"></label>
      </div>
      <button type="submit" class="scd-button scd-ghost">Build statement</button>
    </form>
    <div class="scd-out" id="statement-out"><p class="scd-empty">No statement built.</p></div>
  </section>

  <section class="scd-bench" id="compare" aria-labelledby="compare-title">
    <header><p class="scd-kicker">10 / ${RL.symbol} VS ${US.symbol}</p><h2 id="compare-title">Two dollars.<br><em>Measured the same way.</em></h2>
    <p>Supply, issuer powers, signer quorum and exit depth for both coins at one validated ledger, then ${RL.symbol} supply on the XRP Ledger beside its supply on Ethereum.</p></header>
    <button type="button" class="scd-button scd-ghost" data-read="compare">Compare coins</button>
    <div class="scd-out" id="compare-out"><p class="scd-empty">Not read.</p></div>
  </section>

  <section class="scd-bench" id="api" aria-labelledby="api-title">
    <header><p class="scd-kicker">11 / THE API</p><h2 id="api-title">Everything above,<br><em>in your own systems.</em></h2>
    <p>JSON over HTTPS. Read-only: nothing is signed or submitted, and no key, seed or wallet access is ever requested. Every answer names the validated ledger it read and the node that answered, and carries a SHA-256 receipt over the canonical report, so a stored answer can be checked later.</p></header>
    <div class="scd-endpoints">
      ${endpoint("GET", "/api/v1/stablecoin/controls?asset=rlusd", "FREE", "Issuer powers, authorization paths, signer quorum and the fewest keys that can act.", "curl https://www.noshashi.app/api/v1/stablecoin/controls?asset=rlusd")}
      ${endpoint("GET", "/api/v1/stablecoin/depth?asset=rlusd", "FREE", "Exit depth ladder against XRP: AMM, funded book and total per band, as a share of XRPL supply.", "curl https://www.noshashi.app/api/v1/stablecoin/depth?asset=rlusd")}
      ${endpoint("GET", "/api/v1/stablecoin/supply-log?asset=rlusd", "FREE", "Supply on the XRP Ledger now and its net change over 1, 7 and 30 days, each read at the exact past ledger.", "curl https://www.noshashi.app/api/v1/stablecoin/supply-log?asset=rlusd")}
      ${endpoint("GET", "/api/v1/stablecoin/events?asset=rlusd&since=2026-01-01", "FREE", "Authority changes the issuer signed, with dates, a tally by kind and the coverage that was read.", "curl 'https://www.noshashi.app/api/v1/stablecoin/events?asset=rlusd&since=2026-01-01'")}
      ${endpoint("GET", "/api/v1/stablecoin/lookalikes?account=r… | ?issuer=r…&currency=…", "FREE", "Scan a wallet's trust lines, or check one token. Verdicts: GENUINE, SAME_CODE_OTHER_ISSUER, SIMILAR_NAME, UNRELATED.", "curl 'https://www.noshashi.app/api/v1/stablecoin/lookalikes?account=r…'")}
      ${endpoint("GET", "/api/v1/stablecoin/preflight?asset=rlusd&destination=r…&amount=…&tag=…&sender=r…", "FREE", "Whether a payment can arrive. Verdicts: READY, REVIEW, WILL_NOT_ARRIVE, with findings such as NO_TRUST_LINE, TRUST_LIMIT_TOO_LOW, FROZEN_BY_ISSUER, DESTINATION_TAG_REQUIRED.", "curl 'https://www.noshashi.app/api/v1/stablecoin/preflight?asset=rlusd&destination=r…&amount=1250.50'")}
      ${endpoint("GET", "/api/v1/stablecoin/payment?asset=rlusd&hash=…&amount=…&destination=r…&tag=…", "FREE", "One payment against one invoice. Verdicts: PAID_IN_FULL, UNDERPAID, OVERPAID, WRONG_DESTINATION, WRONG_TAG, LOOKALIKE_ISSUER, WRONG_ASSET, FAILED, NOT_VALIDATED.", "curl 'https://www.noshashi.app/api/v1/stablecoin/payment?asset=rlusd&hash=<HASH>&amount=1250.50&destination=r…'")}
      ${endpoint("POST", "/api/v1/stablecoin/reconcile", "BUILDER+", "Up to 250 payments a call with exact delivered and expected totals and a count per verdict.", `curl -X POST https://www.noshashi.app/api/v1/stablecoin/reconcile \\
  -H 'Authorization: Bearer nsh_stc_…' -H 'Content-Type: application/json' \\
  -d '{"asset":"rlusd","payments":[{"hash":"<HASH>","amount":"1250.50","destination":"r…","reference":"INV-1042"}]}'`)}
      ${endpoint("GET", "/api/v1/stablecoin/compare", "FREE", "Every listed coin at one ledger: supply, clawback, freeze, keys needed to act, AMM pool and sellable within 1%.", "curl https://www.noshashi.app/api/v1/stablecoin/compare")}
      ${endpoint("GET", "/api/v1/stablecoin/crosschain?asset=rlusd", "FREE", "RLUSD obligations on the XRP Ledger and totalSupply on Ethereum, each with its own source. Never summed.", "curl https://www.noshashi.app/api/v1/stablecoin/crosschain?asset=rlusd")}
      ${endpoint("GET", "/api/v1/stablecoin/statement?asset=rlusd&account=r…&date=2026-10-31", "BUILDER+", "A holder's balance at the last ledger of a date, or at ?ledger=N, with issuer controls, exit depth and supply at that ledger.", "curl -H 'Authorization: Bearer nsh_stc_…' 'https://www.noshashi.app/api/v1/stablecoin/statement?asset=rlusd&account=r…&date=2026-10-31'")}
      ${endpoint("GET", "/api/v1/stablecoin/report?asset=rlusd", "BUILDER+", "Controls, exit depth and supply pinned to one validated ledger: the record a treasury or auditor files each month.", "curl -H 'Authorization: Bearer nsh_stc_…' https://www.noshashi.app/api/v1/stablecoin/report?asset=rlusd")}
    </div>
  </section>

  <section class="scd-bench" id="plans" aria-labelledby="plans-title">
    <header><p class="scd-kicker">12 / PLANS</p><h2 id="plans-title">Start free.<br><em>Pay when it runs your workflow.</em></h2>
    <p>Choose a plan. If card checkout is available, follow the prompts to claim your key after payment. You can also request access by email and confirm scope, payment terms and timing before you pay.</p></header>
    <div class="scd-claim" id="scd-claim" hidden>
      <p class="scd-kicker">YOUR API KEY</p>
      <p id="scd-claim-status" role="status" aria-live="polite"></p>
      <button type="button" class="scd-button" id="scd-claim-button" hidden>Show my API key</button>
      <label id="scd-key-label" hidden>Copy it now and keep it private. It is not shown again on another device.<input id="scd-key" type="password" readonly autocomplete="off" spellcheck="false"></label>
      <div class="scd-receipt"><button type="button" id="scd-key-reveal" hidden>Reveal</button><button type="button" id="scd-key-copy" hidden>Copy key</button></div>
      <pre id="scd-key-example" hidden></pre>
    </div>
    <p class="scd-meta" id="scd-checkout-status" role="status" aria-live="polite"></p>
    <div class="scd-plans">${plans.map(([id, who, items]) => {
      const p = STABLECOIN_PLANS[id];
      const cta = id === "free"
        ? `<a class="scd-link" href="#controls">Start reading →</a>`
        : `<button type="button" class="scd-button${id === "team" ? "" : " scd-ghost"}" data-scd-checkout="${id}" hidden>Buy ${esc(p.label)} by card</button><a class="scd-link" href="mailto:institutions@noshashi.app?subject=${encodeURIComponent(`Stablecoin Desk API: ${p.label} plan`)}">Request access by email</a>`;
      return `<article class="scd-plan${id === "team" ? " scd-plan-lead" : ""}"><p class="scd-kicker">${esc(p.label.toUpperCase())}</p><p class="scd-price">${p.monthly_usd ? `${usd(p.monthly_usd)}<span>/month</span>` : "Free"}</p><p>${who}</p><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>${cta}</article>`;
    }).join("")}</div>
  </section>

  <section class="scd-register" aria-labelledby="register-title">
    <p class="scd-kicker">SOURCE REGISTER</p><h2 id="register-title">Identity. Method. Limits.</h2>
    <p class="scd-mono">${RL.symbol} issuer ${RL.issuer}<br>currency ${RL.currency}</p>
    <p class="scd-mono">${US.symbol} issuer ${US.issuer}<br>currency ${US.currency}</p>
    <p><a href="${RL.identity_source}">Ripple: official ${RL.symbol} token addresses ↗</a> · <a href="${US.identity_source}">Ripple and Circle: ${US.symbol} on the XRP Ledger ↗</a> · <a href="/intelligence/rlusd/">Cross-chain supply on the RLUSD Evidence Desk ↗</a></p>
    <p>Readings come from public XRP Ledger servers at a validated ledger. They describe ledger state; they are not reserves, attestations, legal rights, a quote or advice. Depth covers XRP pairs on the ledger only and excludes redemption with the issuer. Who controls each signer key is not visible on the ledger. Lookalike checks compare against the published issuers above; there is no ledger-wide token index.</p>
  </section>
</div>`;

  await write("stablecoins/index.html", renderPage({
    title: "Stablecoin Desk API: RLUSD and USDC controls, supply, lookalikes and payment proof · NOSHASHI",
    description: "Live XRP Ledger evidence for teams handling RLUSD and USDC: issuer powers and keys, exit depth, mint and burn, lookalike tokens, payment preflight and proof, and month-end statements. Free API, paid batch and statements.",
    path: "/stablecoins/",
    current: "products",
    head: '<link rel="stylesheet" href="/assets/stablecoins.css">',
    scripts: '<script type="module" src="/assets/stablecoins.js"></script>',
    body,
  }));
}
