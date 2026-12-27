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
const coin = () => document.querySelector('input[name="coin"]:checked')?.value ?? "rlusd";
const symbol = () => (coin() === "usdc" ? "USDC" : "RLUSD");
const yesNo = (v) => (v === true ? "Yes" : v === false ? "No" : "Unread");

async function call(path, options = {}) {
  const r = await fetch(`${API}/${path}`, { ...options, headers: { Accept: "application/json", ...options.headers } });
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


/* 03 — supply log */
const signed = (v, d = 0) => (v === null || v === undefined ? "—" : `${Number(v) > 0 ? "+" : ""}${num(v, d)}`);
function renderSupply(d) {
  const sym = d.asset?.symbol ?? symbol();
  const tone = (dir) => (dir === "UP" ? "scd-go" : dir === "DOWN" ? "scd-hold" : "");
  const week = d.periods.find((p) => p.period === "7d");
  $("supply-log-out").replaceChildren(
    el("div", { class: "scd-answers" },
      el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: "SUPPLY ON XRPL NOW" }), el("strong", { text: num(d.supply_on_xrpl, 0) }), el("p", { text: `${sym} issuer obligations at the latest validated ledger.` })),
      el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: "NET CHANGE · 7 DAYS" }), el("strong", { class: tone(week?.direction), text: week ? signed(week.change) : "—" }), el("p", { text: week ? `${signed(week.change_pct, 2)}% since ledger ${num(week.from_ledger, 0)}.` : "" }))),
    el("div", { class: "scd-table-wrap" }, el("table", {},
      el("thead", {}, el("tr", {}, ["PERIOD", "FROM LEDGER", "CLOSED", `SUPPLY THEN`, "NET CHANGE", "%", "DIRECTION"].map((h) => el("th", { scope: "col", text: h })))),
      el("tbody", {}, d.periods.map((p) => el("tr", {},
        el("td", { text: p.period }), el("td", { text: num(p.from_ledger, 0) }), el("td", { class: "scd-meta", text: p.from_closed_at ?? "—" }),
        el("td", { text: num(p.supply_then, 0) }), el("td", { text: signed(p.change) }), el("td", { text: `${signed(p.change_pct, 2)}%` }),
        el("td", {}, el("span", { class: `scd-state ${tone(p.direction)}`, text: p.direction }))))))),
    el("p", { class: "scd-meta", text: d.limitation }),
    receipt(d, `${coin()}-supply-log.json`));
}

/* 04 — issuer events */
function renderEvents(d) {
  const kids = [];
  const tally = Object.entries(d.tally ?? {}).filter(([, n]) => n);
  kids.push(el("div", { class: "scd-findings" }, tally.length ? tally.map(([k, n]) => el("span", { class: "scd-state scd-hold", text: `${k.replace(/_/g, " ").toUpperCase()} · ${n}` })) : el("span", { class: "scd-state", text: "NO CHANGES IN RANGE" })));
  if (d.events.length) {
    kids.push(el("div", { class: "scd-table-wrap" }, el("table", {},
      el("thead", {}, el("tr", {}, ["DATE", "TYPE", "WHAT CHANGED", "LEDGER"].map((h) => el("th", { scope: "col", text: h })))),
      el("tbody", {}, d.events.map((e) => el("tr", {},
        el("td", { text: (e.date ?? "—").slice(0, 10) }), el("td", { text: e.type }),
        el("td", { style: "white-space:normal;text-align:left", text: e.summary }),
        el("td", {}, el("a", { href: `https://livenet.xrpl.org/transactions/${e.hash}`, rel: "noopener", text: num(e.ledger_index, 0) }))))))));
  } else {
    kids.push(el("p", { class: "scd-empty", text: d.since ? `No authority changes found since ${d.since} in the transactions read.` : "No authority changes found in the transactions read." }));
  }
  kids.push(
    el("p", { class: d.coverage?.complete ? "scd-meta" : "scd-hold", text: d.coverage?.note ?? "" }),
    el("p", {}, el("a", { href: "/watch/", text: "Get an email when the issuer changes a power or key →" })),
    el("p", { class: "scd-meta", text: d.limitation }),
    receipt({ ...d, ledger: { index: d.validated_to } }, `${coin()}-issuer-events.json`));
  $("events-out").replaceChildren(...kids);
}

/* 05 — lookalikes */
const LOOK = { SAME_CODE_OTHER_ISSUER: "Same currency code, different issuer", SIMILAR_NAME: "A near spelling of the code", GENUINE: "The published issuer" };
function renderLookalikes(d) {
  const lines = [...d.lookalikes, ...d.genuine];
  const kids = [el("div", { class: "scd-verdict" },
    el("span", { class: `scd-state ${d.lookalikes.length ? "scd-nogo" : "scd-go"}`, text: d.verdict }),
    el("strong", { text: d.lookalikes.length ? `${d.lookalikes.length} token${d.lookalikes.length === 1 ? "" : "s"} copying a stablecoin.` : "No lookalike stablecoins held." }))];
  if (lines.length) {
    kids.push(el("div", { class: "scd-table-wrap" }, el("table", {},
      el("thead", {}, el("tr", {}, ["TICKER", "VERDICT", "IMITATES", "BALANCE", "ISSUER"].map((h) => el("th", { scope: "col", text: h })))),
      el("tbody", {}, lines.map((l) => el("tr", {},
        el("td", { text: l.ticker }), el("td", {}, el("span", { class: `scd-state ${l.verdict === "GENUINE" ? "scd-go" : "scd-nogo"}`, title: LOOK[l.verdict], text: l.verdict })),
        el("td", { text: (l.imitates ?? "—").toUpperCase() }), el("td", { text: l.balance }), el("td", { class: "scd-mono", text: l.issuer })))))));
  }
  kids.push(el("p", { class: "scd-meta", text: `${num(d.lines_read, 0)} trust lines read${d.all_lines_read ? "" : " (not all: the wallet has more lines than one scan reads)"}. Tokens unrelated to a listed stablecoin are not shown.` }),
    el("p", { class: "scd-meta", text: d.limitation }), receipt(d, "lookalike-scan.json"));
  $("lookalikes-out").replaceChildren(...kids);
}

/* 06 — preflight */
const PRE = {
  READY: "Nothing on the ledger would stop this payment arriving.",
  REVIEW: "It can arrive, but something needs a check first.",
  WILL_NOT_ARRIVE: "This payment would fail or be rejected as things stand.",
};
const FINDING = {
  NO_TRUST_LINE: "The receiver has no trust line to the real issuer, so it cannot hold the coin.",
  ISSUER_GLOBAL_FREEZE: "The issuer has frozen the coin for everyone.",
  FROZEN_BY_ISSUER: "The issuer has frozen this receiver's line.",
  NOT_AUTHORIZED_BY_ISSUER: "The issuer requires approval of each holder, and this line is not approved.",
  TRUST_LIMIT_TOO_LOW: "The receiver's limit leaves less room than the amount.",
  DESTINATION_TAG_REQUIRED: "The receiver requires a destination tag and none was given.",
  SENDER_NOT_DEPOSIT_AUTHORIZED: "The receiver only accepts payments from approved senders, and yours is not one.",
  DEPOSIT_AUTHORIZATION_NEEDS_REVIEW: "The receiver only accepts approved senders. Add your sending account to check it.",
};
function renderPreflight(d) {
  const t = d.trust_line;
  $("preflight-out").replaceChildren(...[
    el("div", { class: "scd-verdict" }, el("span", { class: `scd-state ${d.verdict === "READY" ? "scd-go" : d.verdict === "REVIEW" ? "scd-hold" : "scd-nogo"}`, text: d.verdict }), el("strong", { text: PRE[d.verdict] ?? d.verdict })),
    d.findings.length ? el("ul", {}, d.findings.map((f) => el("li", {}, el("span", { class: "scd-mono", text: `${f} · ` }), FINDING[f] ?? ""))) : null,
    el("div", { class: "scd-table-wrap" }, el("table", {}, el("tbody", {}, [
      ["Trust line", t ? "present" : "none"],
      ["Balance", t ? `${t.balance} ${d.asset?.symbol ?? ""}` : "—"],
      ["Limit", t?.limit ?? "—"], ["Room left", t?.room ?? "—"],
      ["Frozen by issuer", t ? yesNo(t.frozen_by_issuer) : "—"],
      ["Requires destination tag", yesNo(d.destination_settings?.requires_destination_tag)],
      ["Deposit authorization", yesNo(d.destination_settings?.deposit_authorization)],
    ].map(([k, v]) => el("tr", {}, el("td", { text: k }), el("td", { class: "scd-mono", text: String(v) })))))),
    el("p", { class: "scd-meta", text: d.limitation }),
    receipt(d, "payment-preflight.json")].filter(Boolean));
}

/* 09 — statement */
function renderStatement(d) {
  const h = d.holding, v = d.valuation, c = d.issuer_controls_at_ledger;
  $("statement-out").replaceChildren(
    el("div", { class: "scd-answers" },
      el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: `BALANCE · ${d.asset?.symbol ?? symbol()}` }), el("strong", { text: h.balance }), el("p", { text: h.direction === "OWES" ? "Negative balance: this account owes the peer; it is not a token holding." : h.trust_line_present ? `Trust line limit ${h.limit}.${h.frozen_by_issuer ? " Frozen by the issuer." : ""}` : "No trust line at this ledger." })),
      el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: "XRP VALUE (ESTIMATE)" }), el("strong", { text: v ? num(v.estimated_value_xrp, 2) : "—" }), el("p", { text: v ? `At ${num(v.reference_price_xrp, 6)} XRP, ${v.basis === "AMM_SPOT" ? "AMM spot" : "book mid"} at this ledger.` : h.direction === "OWES" ? "No holding valuation for a liability." : "No XRP price at this ledger." })),
      el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: "SUPPLY AT LEDGER" }), el("strong", { text: num(d.supply_on_xrpl_at_ledger, 0) }), el("p", { text: `Clawback ${yesNo(c?.powers?.clawback)} · freeze ${yesNo(c?.powers?.freeze_individual)} · ${c?.answers?.keys_needed_to_act ?? "—"} keys to act.` }))),
    el("p", { class: "scd-meta", text: `Ledger ${num(d.ledger?.index, 0)} closed ${d.ledger?.closed_at ?? "—"}: the last validated ledger at or before ${d.requested?.date ? `the end of ${d.requested.date} UTC` : `ledger ${d.requested?.ledger}`}.` }),
    el("p", { class: "scd-meta", text: d.limitation }),
    receipt(d, `${coin()}-statement-${d.requested?.date ?? d.ledger?.index}.json`));
}

/* 10 — compare and cross-chain */
function renderCompare(d, x) {
  const rows = [
    ["Supply on XRPL", (r) => num(r.supply_on_xrpl, 0)],
    ["Clawback", (r) => yesNo(r.clawback)],
    ["Freeze a holder", (r) => yesNo(r.freeze)],
    ["Global freeze active", (r) => yesNo(r.global_freeze_active)],
    ["Keys needed to act", (r) => (r.keys_needed_to_act ? (r.signers ? `${r.keys_needed_to_act} of ${r.signers}` : String(r.keys_needed_to_act)) : "—")],
    ["AMM pool vs XRP", (r) => (r.amm_pool ? `${num(r.amm_pool.coin, 0)} / ${num(r.amm_pool.xrp, 0)} XRP` : "none")],
    ["Sellable within 1%", (r) => num(r.sellable_within_1pct, 0)],
    ["Share of supply", (r) => (r.sellable_within_1pct_share_of_supply === null ? "—" : `${num(r.sellable_within_1pct_share_of_supply, 4)}%`)],
  ];
  const kids = [el("div", { class: "scd-table-wrap" }, el("table", {},
    el("thead", {}, el("tr", {}, el("th", { scope: "col", text: "AT ONE LEDGER" }), d.rows.map((r) => el("th", { scope: "col", text: r.asset.symbol })))),
    el("tbody", {}, rows.map(([k, f]) => el("tr", {}, el("td", { text: k }), d.rows.map((r) => el("td", { text: f(r) }))))))),
  el("p", { class: "scd-meta", text: d.limitation }), receipt(d, "stablecoin-compare.json")];
  if (x) {
    const side = (label, v) => el("div", { class: "scd-answer" }, el("span", { class: "scd-kicker", text: label }),
      el("strong", { text: v?.status === "unavailable" || v?.value === null || v?.value === undefined ? "Unavailable" : num(v.value, 0) }),
      el("p", { text: v?.status === "unavailable" ? (v.reason ?? "") : [v?.metric, v?.source].filter(Boolean).join(" · ") }));
    kids.push(el("h3", { class: "scd-kicker", text: "RLUSD · CROSS-CHAIN SUPPLY" }),
      el("div", { class: "scd-answers" }, side("XRP LEDGER · OBLIGATIONS", x.xrpl), side("ETHEREUM · TOTALSUPPLY", x.ethereum)),
      el("p", { class: "scd-meta", text: x.limitation }));
  }
  $("compare-out").replaceChildren(...kids);
}

/* 07 — payment */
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
  const q = new URLSearchParams({ asset: coin(), hash: f.hash });
  for (const k of ["amount", "destination", "tag"]) if (f[k]) q.set(k, f[k]);
  return `payment?${q}`;
}

/* 08 — reconciliation preview */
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
  csv.addEventListener("click", () => download(`${coin()}-reconciliation.csv`, ["reference,verdict,delivered,expected,destination,tag,hash", ...results.map((r) => [r.reference, r.verdict, r.delivered, r.amount, r.destination, r.tag, r.hash].map(csvCell).join(","))].join("\n"), "text/csv"));
  out.append(el("div", { class: "scd-receipt" }, csv, el("a", { href: "#plans", text: "Reconcile whole files with the Team API →" })));
}

/* wiring */
const READERS = {
  controls: async () => renderControls(await call(`controls?asset=${coin()}`)),
  depth: async () => renderDepth(await call(`depth?asset=${coin()}`)),
  "supply-log": async () => renderSupply(await call(`supply-log?asset=${coin()}`)),
  compare: async () => {
    const d = await call("compare");
    // Cross-chain is a separate source; its failure must not hide the comparison.
    const x = await call("crosschain?asset=rlusd").catch(() => null);
    renderCompare(d, x);
  },
};
const SLOW = { "supply-log": "Reading supply at past ledgers. This takes up to a minute the first time…", compare: "Reading both coins at one ledger…" };

async function read(kind, btn) {
  const out = $(`${kind}-out`);
  if (btn) btn.disabled = true;
  out.replaceChildren(el("p", { class: "scd-empty", text: SLOW[kind] ?? "Reading the validated ledger…" }));
  try { await READERS[kind](); return true; } catch (e) { fail(out, e); return false; } finally { if (btn) btn.disabled = false; }
}

function form(id, run) {
  $(id).addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const out = $(id.replace(/-form$/, "-out")), btn = e.currentTarget.querySelector("button");
    btn.disabled = true;
    out.replaceChildren(el("p", { class: "scd-empty", text: "Reading the validated ledger…" }));
    try { await run(f); } catch (err) { fail(out, err); } finally { btn.disabled = false; }
  });
}
const query = (base, f, keys) => {
  const q = new URLSearchParams(base);
  for (const k of keys) if (f[k]) q.set(k, String(f[k]).trim());
  return q;
};

document.querySelectorAll("[data-read]").forEach((b) => b.addEventListener("click", () => read(b.dataset.read, b)));
$("scd-run-all").addEventListener("click", async (e) => {
  const b = e.currentTarget; b.disabled = true;
  status(`Reading ${symbol()} issuer controls…`);
  const c = await read("controls");
  status(`Reading ${symbol()} exit depth…`);
  const d = await read("depth");
  status(c && d ? `${symbol()} read at a validated ledger. Scroll down for each answer.` : "Some readings could not complete. Nothing partial is shown.");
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
form("events-form", async (f) => renderEvents(await call(`events?${query({ asset: coin() }, f, ["since"])}`)));
form("lookalikes-form", async (f) => renderLookalikes(await call(`lookalikes?${query({}, f, ["account"])}`)));
form("preflight-form", async (f) => renderPreflight(await call(`preflight?${query({ asset: coin() }, f, ["destination", "amount", "tag", "sender"])}`)));
form("statement-form", async (f) => {
  const key = String(f.key ?? "").trim();
  if (!key) throw new Error("Statements need a Builder, Team or Institution key. See the plans below.");
  renderStatement(await call(`statement?${query({ asset: coin() }, f, ["account", "date"])}`, { headers: { Authorization: `Bearer ${key}` } }));
});
// Switching coin clears every reading that belongs to the other coin.
document.querySelectorAll('input[name="coin"]').forEach((r) => r.addEventListener("change", () => {
  for (const id of ["controls", "depth", "supply-log", "events", "preflight", "payment", "statement"]) $(`${id}-out`).replaceChildren(el("p", { class: "scd-empty", text: `Not read for ${symbol()}.` }));
  status(`Showing ${symbol()}. Nothing read yet for it.`);
}));
$("reconcile-form").addEventListener("submit", (e) => {
  e.preventDefault();
  reconcile(new FormData(e.currentTarget).get("rows") ?? "", $("reconcile-out"), e.currentTarget.querySelector("button"));
});

/* 12 — buying a plan and claiming the key */
const CHECKOUT = "/api/create-checkout-session";
const sandbox = new URLSearchParams(location.search).get("sandbox") === "1";
const buyButtons = [...document.querySelectorAll("[data-scd-checkout]")];
const CLAIM_KEY = "noshashi.stablecoin.claim";

async function checkoutAvailable() {
  try {
    const r = await fetch(`${CHECKOUT}?product=stablecoin-api`, { cache: "no-store" });
    if (!r.ok) return;
    const { cardCheckout, sandboxCheckout } = await r.json();
    if (sandbox ? sandboxCheckout !== true : cardCheckout !== true) return;
    for (const b of buyButtons) {
      if (sandbox) b.textContent = b.textContent.replace(/^Buy /, "Test ");
      b.hidden = false;
    }
    if (sandbox) $("scd-checkout-status").textContent = "Stripe sandbox checkout. Use a Stripe test card.";
  } catch { /* invoice ordering stays available */ }
}

for (const b of buyButtons) b.addEventListener("click", async () => {
  buyButtons.forEach((x) => { x.disabled = true; });
  $("scd-checkout-status").textContent = "Opening Stripe checkout…";
  try {
    const r = await fetch(CHECKOUT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ product: "stablecoin-api", plan: b.dataset.scdCheckout, sandbox }),
    });
    if (!r.ok) throw new Error("Checkout unavailable");
    const url = new URL((await r.json()).url);
    if (url.origin !== "https://checkout.stripe.com") throw new Error("Unexpected checkout URL");
    location.assign(url.href);
  } catch {
    $("scd-checkout-status").textContent = "Card checkout could not open. Retry, or request an invoice.";
    buyButtons.forEach((x) => { x.disabled = false; });
  }
});

let claimSession = new URLSearchParams(location.hash.slice(1)).get("claim");
try {
  if (new URLSearchParams(location.search).get("checkout") === "submitted" && claimSession) {
    sessionStorage.setItem(CLAIM_KEY, claimSession);
    history.replaceState(null, "", `${location.pathname}#plans`);
  } else {
    claimSession = sessionStorage.getItem(CLAIM_KEY);
  }
} catch { /* without tab storage the fragment stays for a refresh */ }

async function claim() {
  const st = $("scd-claim-status"), btn = $("scd-claim-button");
  btn.hidden = true;
  st.textContent = "Confirming payment with Stripe…";
  // Stripe can take a few seconds to mark a new subscription paid.
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      const r = await fetch(CHECKOUT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ product: "stablecoin-key-claim", sessionId: claimSession }),
      });
      const body = await r.json().catch(() => ({}));
      if (r.ok && typeof body.key === "string") {
        const field = $("scd-key");
        field.value = body.key;
        for (const id of ["scd-key-label", "scd-key-reveal", "scd-key-copy", "scd-key-example"]) $(id).hidden = false;
        $("scd-key-example").textContent = `curl -H 'Authorization: Bearer <your key>' \\\n  'https://www.noshashi.app/api/v1/stablecoin/report?asset=rlusd'`;
        st.textContent = `Payment confirmed. Your ${STABLE_PLANS[body.plan] ?? body.plan} key is ready.`;
        return;
      }
      if (r.status !== 403 || attempt === 6) throw new Error(body.error || "The key could not be issued yet.");
    } catch (e) {
      if (attempt === 6) { st.textContent = `${e.message} If you were charged, email institutions@noshashi.app with your receipt.`; btn.hidden = false; return; }
    }
    await new Promise((ok) => setTimeout(ok, 2500));
  }
}
const STABLE_PLANS = { builder: "Builder", team: "Team", institution: "Institution" };

if (claimSession) {
  $("scd-claim").hidden = false;
  $("scd-claim").scrollIntoView();
  $("scd-claim-button").addEventListener("click", claim);
  $("scd-key-reveal").addEventListener("click", () => {
    const f = $("scd-key");
    f.type = f.type === "password" ? "text" : "password";
    $("scd-key-reveal").textContent = f.type === "password" ? "Reveal" : "Hide";
  });
  $("scd-key-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("scd-key").value);
      $("scd-claim-status").textContent = "Copied. Store it somewhere safe; it is your access to the paid API.";
      try { sessionStorage.removeItem(CLAIM_KEY); } catch { /* copied regardless */ }
    } catch {
      $("scd-key").type = "text";
      $("scd-key").select();
      $("scd-claim-status").textContent = "Copy did not work here. The key is selected: copy it by hand.";
    }
  });
  claim();
}
checkoutAvailable();
