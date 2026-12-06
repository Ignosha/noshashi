import { caseFromStatus, explainCase } from "./noshx-cloud.mjs";
import { reviewDeposit, summarizeReview } from "./noshx-deposit-review.mjs";

const MAX_EXPORT_BYTES = 2 * 1024 * 1024;

/** This flow is separate from chat, storage, and the hosted fallback. */
export function mountDepositReview(pane) {
  pane.innerHTML = `
    <h2>RLUSD deposit review</h2>
    <p class="deposit-note">Use a public XRP Ledger transaction hash. A credit export is optional and stays in this browser. Do not include keys or customer records.</p>
    <form class="deposit-fields">
      <label for="ns-deposit-hash">Public transaction hash</label>
      <input type="text" id="ns-deposit-hash" autocomplete="off" spellcheck="false" required maxlength="64">
      <details>
        <summary>Compare a local credit export</summary>
        <p class="deposit-note">Use JSON up to 2 MB with a credits array. Each row needs txHash, amount (as text), issuer, and currency. Set creditExportComplete to true only if the export covers the deposit. An incomplete export will not confirm a credit.</p>
        <label for="ns-deposit-file">Local credit export (.json)</label>
        <input type="file" id="ns-deposit-file" accept="application/json,.json">
      </details>
      <div class="deposit-actions"><button type="submit">Run read-only review</button><button type="reset">Clear inputs</button></div>
    </form>
    <p role="status" id="ns-deposit-state"></p>
    <section id="ns-deposit-result" aria-label="Deposit evidence" hidden>
      <dl>
        <div><dt>What arrived</dt><dd data-field="arrived"></dd></div>
        <div><dt>What the books show</dt><dd data-field="books"></dd></div>
        <div><dt>What to do next</dt><dd data-field="next"></dd></div>
        <div><dt>Evidence and rule</dt><dd data-field="source"></dd><dd class="deposit-note">Rule: noshx-rlusd-review/v1. Checks the delivered asset and hash-matched credit rows.</dd></div>
      </dl>
      <div class="deposit-actions"><a id="ns-deposit-ledger" target="_blank" rel="noopener noreferrer" hidden>View public ledger transaction</a><a href="/continuity/">Open Continuity</a></div>
      <details id="ns-deposit-handoff">
        <summary>Preview evidence summary</summary>
        <p class="deposit-note">Review before sharing. No raw export, transaction hash, or customer details are included.</p>
        <pre id="ns-deposit-summary"></pre>
        <button type="button" id="ns-deposit-copy">Copy evidence summary</button>
        <span role="status" id="ns-deposit-copy-state"></span>
      </details>
      <details id="ns-deposit-explain" hidden>
        <summary>Explain this result</summary>
        <p class="deposit-note">Built-in wording uses no model. Private cloud preview sends only the result category and audience; no amounts, addresses, transaction hashes, or files.</p>
        <label for="ns-deposit-preview-key">Cloud preview token (optional)</label>
        <input id="ns-deposit-preview-key" type="password" autocomplete="off" maxlength="128" placeholder="Never enter a wallet key">
        <div class="deposit-actions"><button type="button" id="ns-deposit-explain-run">Explain</button></div>
        <p role="status" id="ns-deposit-explain-result"></p>
      </details>
    </section>`;

  const form = pane.querySelector("form");
  const hash = pane.querySelector("#ns-deposit-hash");
  const file = pane.querySelector("#ns-deposit-file");
  const state = pane.querySelector("#ns-deposit-state");
  const result = pane.querySelector("#ns-deposit-result");
  const explorer = pane.querySelector("#ns-deposit-ledger");
  const handoff = pane.querySelector("#ns-deposit-handoff");
  const summary = pane.querySelector("#ns-deposit-summary");
  const copyState = pane.querySelector("#ns-deposit-copy-state");
  const submit = pane.querySelector('button[type="submit"]');
  const explain = pane.querySelector("#ns-deposit-explain");
  const explainButton = pane.querySelector("#ns-deposit-explain-run");
  const explainText = pane.querySelector("#ns-deposit-explain-result");
  const token = pane.querySelector("#ns-deposit-preview-key");
  let caseCode = null;
  let cloudRequest = null;
  let revision = 0;

  function invalidate() {
    revision += 1;
    result.hidden = true;
    cloudRequest?.abort();
    cloudRequest = null;
    caseCode = null;
    explain.hidden = true;
    explain.open = false;
    explainText.textContent = token.value = "";
    explainButton.disabled = false;
    explorer.hidden = true;
    explorer.removeAttribute("href");
    handoff.open = false;
    summary.textContent = copyState.textContent = state.textContent = "";
    for (const key of ["arrived", "books", "next", "source"]) result.querySelector('[data-field="' + key + '"]').textContent = "";
    submit.disabled = false;
  }

  form.addEventListener("reset", invalidate);
  hash.addEventListener("input", invalidate);
  file.addEventListener("change", invalidate);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    invalidate();
    const requested = hash.value.trim();
    if (!/^[a-f0-9]{64}$/i.test(requested)) {
      state.textContent = "Enter the 64-character public transaction hash.";
      hash.focus();
      return;
    }

    const current = revision;
    const chosen = file.files?.[0];
    submit.disabled = true;
    state.textContent = "Checking two public Mainnet servers…";
    try {
      let records = null;
      let unusable = false;
      if (chosen) {
        try {
          if (chosen.size > MAX_EXPORT_BYTES) throw new Error("Size limit");
          records = JSON.parse(await chosen.text());
        } catch {
          unusable = true;
        }
      }
      if (current !== revision) return;
      const reply = await reviewDeposit(requested, records);
      if (current !== revision) return;
      for (const key of ["arrived", "books", "next", "source"]) {
        result.querySelector('[data-field="' + key + '"]').textContent = reply[key];
      }
      if (unusable) result.querySelector('[data-field="books"]').textContent += " The selected file could not be read as a JSON export up to 2 MB.";
      if (/^https:\/\/livenet\.xrpl\.org\/transactions\/[A-F0-9]{64}$/i.test(reply.href)) {
        explorer.href = reply.href;
        explorer.hidden = false;
      }
      summary.textContent = summarizeReview(reply);
      caseCode = caseFromStatus(reply.status);
      explain.hidden = !caseCode;
      result.hidden = false;
      state.textContent = reply.status;
    } catch {
      if (current === revision) state.textContent = "Could not complete the review. No deposit or credit status was confirmed.";
    } finally {
      if (current === revision) submit.disabled = false;
    }
  });

  explainButton.addEventListener("click", async () => {
    if (!caseCode || result.hidden || !explain.open || explainButton.disabled) return;
    const current = revision;
    const access = token.value.trim();
    token.value = "";
    cloudRequest = new AbortController();
    explainButton.disabled = true;
    explainText.textContent = "Preparing explanation…";
    const reply = await explainCase(caseCode, "operator", access, { signal: cloudRequest.signal, sameOrigin: true });
    if (current !== revision) return;
    cloudRequest = null;
    explainButton.disabled = false;
    explainText.textContent = (reply.mode === "hosted" ? "Cloud preview: " :
      access ? "Cloud preview unavailable. Built-in explanation: " : "Built-in explanation: ") + reply.text;
  });

  pane.querySelector("#ns-deposit-copy").addEventListener("click", async () => {
    if (!summary.textContent || !handoff.open || result.hidden) return;
    try {
      await navigator.clipboard.writeText(summary.textContent);
      copyState.textContent = "Copied.";
    } catch {
      copyState.textContent = "Copy isn’t available here. Select the summary above to copy it.";
    }
  });

  return { clear() { form.reset(); } };
}
