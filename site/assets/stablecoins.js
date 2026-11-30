// Stablecoin Desk workspace. Every reading is one call to the public
// Stablecoin Desk API; nothing is computed here that the API did not return.
// All untrusted text goes through textContent.
const API = "/api/v1/stablecoin";
const $ = (id) => document.getElementById(id);
const status = (t) => { $("scd-status").textContent = t; };

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null) continue;
    if (k === "class") n.className = v; else if (k === "text") n.textContent = v; else n.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return n;
}
const num = (v, d = 2) => (v === null || v === undefined || Number.isNaN(Number(v)) ? "—" : Number(v).toLocaleString("en-US", { maximumFractionDigits: d }));
const yesNo = (v) => (v === true ? "Yes" : v === false ? "No" : "Unread");

async function call(path, options) {
  const r = await fetch(`${API}/${path}`, { headers: { Accept: "application/json" }, ...options });
  let body = null;
  try { body = await r.json(); } catch { /* not JSON */ }
  if (!r.ok) throw new Error(body?.error || `The API answered ${r.status}.`);
  return body;
}

function download(name, text, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function receipt(data, name) {
  const btn = el("button", { type: "button", text: "Download JSON" });
  btn.addEventListener("click", () => download(name, JSON.stringify(data, null, 2)));
  const ledger = data.ledger?.index ?? data.ledger_index;
  return el("div", { class: "scd-receipt" },
    el("span", { class: "scd-meta", text: `Ledger ${ledger ? num(ledger, 0) : "—"}${data.ledger?.closed_at ? ` · closed ${data.ledger.closed_at}` : ""}` }),
    el("span", { class: "scd-meta", text: `Node ${data.source ?? "—"}` }),
    el("span", { class: "scd-meta", title: data.receipt?.digest, text: `SHA-256 ${String(data.receipt?.digest ?? "").slice(0, 16)}…` }),
    btn);
}

function fail(out, error) {
  out.replaceChildren(el("p", { class: "scd-nogo", text: `Could not read: ${error.message}` }), el("p", { class: "scd-meta", text: "Nothing is shown from a partial or failed reading. Try again shortly." }));
}

/* 01 — controls */
function renderControls(d) {
  const a = d.answers, sl = d.authorization?.signer_list;
  const keys = a.keys_needed_to_act;
  const answers = el("div", { class: "scd-answers" },
    el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: "TAKE TOKENS BACK" }), el("strong", { class: a.can_the_issuer_take_tokens_back ? "scd-hold" : "scd-go", text: yesNo(a.can_the_issuer_take_tokens_back) }), el("p", { text: "Clawback lets the issuer remove the coin from a holder's account." })),
    el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: "FREEZE A HOLDER" }), el("strong", { class: a.can_the_issuer_freeze_a_holder ? "scd-hold" : "scd-go", text: yesNo(a.can_the_issuer_freeze_a_holder) }), el("p", { text: d.powers?.global_freeze_active ? "A global freeze is active now." : "No global freeze is active now." })),
    el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: "KEYS THAT MUST AGREE" }), el("strong", { class: keys === 1 ? "scd-nogo" : "", text: keys ? (sl ? `${keys} of ${sl.signers}` : String(keys)) : "Unread" }), el("p", { text: sl ? `At least ${keys} signers must agree. Quorum ${sl.quorum} of total weight ${sl.total_weight}.` : "No signer list: a single key signs." })),
  );
  const kids = [answers];
  if (sl?.entries?.length) {
    const w = sl.entries.map((e) => e.weight);
    const max = Math.max(...w);
    // A signer is in some smallest quorum if it plus the heaviest
    // (keys - 1) others reaches the quorum. Entries arrive heaviest first.
    const inSmallest = (i) => Number.isInteger(keys) && w[i] + w.filter((_, j) => j !== i).slice(0, keys - 1).reduce((a, b) => a + b, 0) >= sl.quorum;
    const count = w.filter((_, i) => inSmallest(i)).length;
    const bars = el("div", { class: "scd-bars", role: "list", "aria-label": `Signer weights. Quorum ${sl.quorum}.` });
    sl.entries.forEach((e, i) => {
      const hot = inSmallest(i);
      bars.append(el("div", { class: "scd-bar", role: "listitem" },
        el("span", { class: "scd-mono", title: e.account, text: `${e.account.slice(0, 6)}…${e.account.slice(-4)}` }),
        el("i", { class: hot ? "scd-quorum" : "", style: `width:${(e.weight / max) * 100}%` }),
        el("span", { text: `weight ${e.weight}` })));
    });
    kids.push(el("p", { class: "scd-meta", text: `Highlighted: the ${count} of ${w.length} signers who can be part of a ${keys}-key quorum. Not every ${keys}-key group qualifies: the weights must add up to ${sl.quorum}. Paths that can sign today: ${d.authorization.paths.join(", ") || "none read"}.` }), bars);
  }
  if (d.findings?.length) kids.push(el("div", { class: "scd-findings" }, d.findings.map((f) => el("span", { class: `scd-state ${f === "ONE_KEY_CAN_ACT" || f === "GLOBAL_FREEZE_ACTIVE" ? "scd-nogo" : "scd-hold"}`, text: f }))));
  kids.push(el("p", { class: "scd-meta", text: d.limitation }), receipt(d, "stablecoin-controls.json"));
  $("controls-out").replaceChildren(...kids);
}

/* 02 — depth */
function renderDepth(d) {
  const table = el("table", {},
    el("thead", {}, el("tr", {}, ["PRICE MOVE", "SELL · AMM", "SELL · BOOK", "SELL · TOTAL", "% OF SUPPLY", "BUY · AMM", "BUY · BOOK", "BUY · TOTAL", "% OF SUPPLY"].map((h) => el("th", { scope: "col", text: h })))),
    el("tbody", {}, d.ladder.map((r) => el("tr", {},
      el("td", { text: r.band_label }),
      el("td", { text: num(r.sell.amm, 0) }), el("td", { text: num(r.sell.book, 0) }), el("td", { text: num(r.sell.total, 0) }), el("td", { text: `${num(r.sell.share_of_supply, 4)}%` }),
      el("td", { text: num(r.buy.amm, 0) }), el("td", { text: num(r.buy.book, 0) }), el("td", { text: num(r.buy.total, 0) }), el("td", { text: `${num(r.buy.share_of_supply, 4)}%` })))));
  const one = d.ladder.find((r) => r.band === 0.01);
  const max = Math.max(...d.ladder.map((r) => r.sell.total || 0), 1);
  const bars = el("div", { class: "scd-bars", "aria-hidden": "true" }, d.ladder.map((r) => el("div", { class: "scd-bar" },
    el("span", { text: `sell within ${r.band_label}` }), el("i", { style: `width:${((r.sell.total || 0) / max) * 100}%` }), el("span", { text: num(r.sell.total, 0) }))));
  const notes = [];
  if (d.book.bids_truncated || d.book.asks_truncated) notes.push("The order book has more levels than one read returns, so book depth at the wider bands is a lower bound.");
  $("depth-out").replaceChildren(
    el("div", { class: "scd-answers" },
      el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: "SUPPLY ON XRPL" }), el("strong", { text: num(d.supply_on_xrpl, 0) }), el("p", { text: "Issuer obligations at this ledger." })),
      el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: "SELLABLE WITHIN 1%" }), el("strong", { class: "scd-hold", text: one ? num(one.sell.total, 0) : "—" }), el("p", { text: one ? `${num(one.sell.share_of_supply, 4)}% of supply, AMM and book together.` : "" })),
      el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: "REFERENCE PRICE" }), el("strong", { text: `${num(d.reference_price_xrp, 6)} XRP` }), el("p", { text: `${d.reference_source === "AMM_SPOT" ? "AMM spot" : "Book mid"}. Best bid ${num(d.book.best_bid_xrp, 6)} · best ask ${num(d.book.best_ask_xrp, 6)}.` }))),
    bars,
    el("div", { class: "scd-table-wrap" }, table),
    el("p", { class: "scd-meta", text: [d.method, ...notes].join(" ") }),
    el("p", { class: "scd-meta", text: d.limitation }),
    receipt(d, "stablecoin-depth.json"));
}

/* 03 — payment */
const TONE = { PAID_IN_FULL: "scd-go", DELIVERED: "scd-hold", UNDERPAID: "scd-hold", OVERPAID: "scd-hold", WRONG_TAG: "scd-hold" };
const SAY = {
  PAID_IN_FULL: "Paid in full, in the real coin, to the account you named.",
  DELIVERED: "The real coin was delivered. Add the invoice amount and account to check them.",
  UNDERPAID: "Less than the invoice was delivered.",
  OVERPAID: "More than the invoice was delivered.",
  WRONG_TAG: "The destination tag does not match. The funds may be credited to someone else at a shared account.",
  WRONG_DESTINATION: "It went to a different account.",
  LOOKALIKE_ISSUER: "Same currency code, different issuer. This is not the real coin.",
  WRONG_ASSET: "A different asset was delivered.",
  FAILED: "The transaction failed. Nothing was delivered.",
  NOT_VALIDATED: "Not in a validated ledger yet.",
  NOT_A_PAYMENT: "This transaction is not a payment.",
};
function renderPayment(d) {
  const rows = [
    ["Delivered", d.delivered ? `${d.delivered.value} ${d.delivered.currency === d.asset?.currency ? d.asset.symbol : d.delivered.currency}` : "—"],
    ["Issuer", d.delivered?.issuer ?? "—"],
    ["From → to", `${d.sender ?? "—"} → ${d.destination ?? "—"}`],
    ["Destination tag", d.destination_tag ?? "none"],
    ["Amount check", d.checks?.amount ?? "not checked"],
    ["Account check", d.checks?.destination === null || d.checks?.destination === undefined ? "not checked" : d.checks.destination ? "match" : "mismatch"],
    ["Tag check", d.checks?.tag === null || d.checks?.tag === undefined ? "not checked" : d.checks.tag ? "match" : "mismatch"],
  ];
  $("payment-out").replaceChildren(...[
    el("div", { class: "scd-verdict" }, el("span", { class: `scd-state ${TONE[d.verdict] ?? "scd-nogo"}`, text: d.verdict }), el("strong", { text: SAY[d.verdict] ?? d.verdict })),
    d.findings?.includes("PARTIAL_PAYMENT_FLAG") ? el("p", { class: "scd-hold", text: "Sent with the partial-payment flag: the sender's Amount can be larger than what arrived. The check above uses what the ledger says was delivered." }) : null,
    el("div", { class: "scd-table-wrap" }, el("table", {}, el("tbody", {}, rows.map(([k, v]) => el("tr", {}, el("td", { text: k }), el("td", { class: "scd-mono", text: String(v) })))))),
    el("p", { class: "scd-meta", text: d.limitation }),
    receipt(d, `payment-${(d.transaction_hash ?? "").slice(0, 12)}.json`)].filter(Boolean));
}

function paymentQuery(f) {
  const q = new URLSearchParams({ asset: "rlusd", hash: f.hash });
  for (const k of ["amount", "destination", "tag"]) if (f[k]) q.set(k, f[k]);
  return `payment?${q}`;
}

/* 04 — reconciliation preview */
const PREVIEW = 10;
const csvCell = (v) => /[",\n]/.test(String(v ?? "")) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? "");
async function reconcile(text, out, btn) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^hash\b/i.test(l));
  if (!lines.length) { out.replaceChildren(el("p", { class: "scd-empty", text: "Paste at least one line." })); return; }
  const rows = lines.slice(0, PREVIEW).map((l) => { const [hash = "", amount = "", destination = "", tag = "", reference = ""] = l.split(",").map((c) => c.trim()); return { hash, amount, destination, tag, reference }; });
  const tbody = el("tbody");
  const table = el("table", {}, el("thead", {}, el("tr", {}, ["REFERENCE", "VERDICT", "DELIVERED", "EXPECTED", "HASH"].map((h) => el("th", { scope: "col", text: h })))), tbody);
  const summary = el("p", { class: "scd-meta", role: "status", text: `Checking ${rows.length} of ${lines.length}…` });
  const results = [];
  out.replaceChildren(summary, el("div", { class: "scd-table-wrap" }, table));
  btn.disabled = true;
  for (const [i, r] of rows.entries()) {
    let v;
    try { v = /^[A-Fa-f0-9]{64}$/.test(r.hash) ? await call(paymentQuery(r)) : { verdict: "INVALID_INPUT" }; }
    catch (e) { v = { verdict: "UNRESOLVED", error: e.message }; }
    results.push({ ...r, verdict: v.verdict, delivered: v.delivered?.value ?? "" });
    tbody.append(el("tr", {}, el("td", { text: r.reference || `line ${i + 1}` }), el("td", {}, el("span", { class: `scd-state ${TONE[v.verdict] ?? "scd-nogo"}`, text: v.verdict })), el("td", { text: v.delivered?.value ?? "—" }), el("td", { text: r.amount || "—" }), el("td", { class: "scd-mono", text: `${r.hash.slice(0, 10)}…` })));
    summary.textContent = `Checked ${i + 1} of ${rows.length}…`;
    if (i < rows.length - 1) await new Promise((ok) => setTimeout(ok, 5200)); // free plan: 12 calls a minute
  }
  btn.disabled = false;
  const paid = results.filter((r) => r.verdict === "PAID_IN_FULL").length;
  summary.textContent = `${paid} of ${results.length} paid in full; ${results.length - paid} need review.${lines.length > PREVIEW ? ` ${lines.length - PREVIEW} more lines need the Team API.` : ""}`;
  const csv = el("button", { type: "button", text: "Download CSV" });
  csv.addEventListener("click", () => download("rlusd-reconciliation.csv", ["reference,verdict,delivered,expected,destination,tag,hash", ...results.map((r) => [r.reference, r.verdict, r.delivered, r.amount, r.destination, r.tag, r.hash].map(csvCell).join(","))].join("\n"), "text/csv"));
  out.append(el("div", { class: "scd-receipt" }, csv, el("a", { href: "#plans", text: "Reconcile whole files with the Team API →" })));
}

/* wiring */
async function read(kind, btn) {
  const out = $(`${kind}-out`);
  if (btn) btn.disabled = true;
  out.replaceChildren(el("p", { class: "scd-empty", text: "Reading the validated ledger…" }));
  try {
    const d = await call(`${kind}?asset=rlusd`);
    (kind === "controls" ? renderControls : renderDepth)(d);
    return d;
  } catch (e) { fail(out, e); return null; } finally { if (btn) btn.disabled = false; }
}

document.querySelectorAll("[data-read]").forEach((b) => b.addEventListener("click", () => read(b.dataset.read, b)));
$("scd-run-all").addEventListener("click", async (e) => {
  const b = e.currentTarget; b.disabled = true;
  status("Reading issuer controls…");
  const c = await read("controls");
  status("Reading exit depth…");
  const d = await read("depth");
  status(c && d ? `Read at ledger ${num(d.ledger?.index, 0)}. Scroll down for each answer.` : "Some readings could not complete. Nothing partial is shown.");
  b.disabled = false;
});
$("payment-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.currentTarget));
  const out = $("payment-out"), btn = e.currentTarget.querySelector("button");
  btn.disabled = true;
  out.replaceChildren(el("p", { class: "scd-empty", text: "Reading the transaction…" }));
  try { renderPayment(await call(paymentQuery(f))); } catch (err) { fail(out, err); } finally { btn.disabled = false; }
});
$("reconcile-form").addEventListener("submit", (e) => {
  e.preventDefault();
  reconcile(new FormData(e.currentTarget).get("rows") ?? "", $("reconcile-out"), e.currentTarget.querySelector("button"));
});
