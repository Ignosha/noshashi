/*
 * NOSHASHI API Console (/console/): every public API as a form, with the
 * answer explained in plain language, the exact JSON, and the curl command
 * that reproduces it. Nothing here signs or moves funds. A paid Rippling
 * key, if entered, is kept in sessionStorage for this tab only and is sent
 * only to www.noshashi.app's own API.
 */
(function () {
  "use strict";
  var ORIGIN = "https://www.noshashi.app";
  var ADDRESS = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
  var RLUSD = "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De";
  var RLUSD_HEX = "524C555344000000000000000000000000000000";
  var BITSTAMP = "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
  var GATEHUB = "rhub8VRN55s94qWKDv6jmDy1pUykJzF3wq";
  var SOLO = "rsoLo2S1kiGeCcn6hCUXVrCpGMWLrRrLZz";
  var XRT = "rPvuCxw1m8u2SWTqtRN6ZEcb1xPbU4cPFR";
  // A public XRP deposit into an exchange account, read on 2026-12-01: 90.65 XRP, destination tag 100251420.
  var SAMPLE_PAYMENT = "63A0B9FB55A8B6BA808CC208F4E69EB7389F03F6FA07BE90318748B2C37111F3";
  var HASH = /^[0-9A-Fa-f]{64}$/;
  // The sidebar's order: the four moments a payment can go wrong, then the assistant.
  var MOMENTS = ["Before payment", "After payment", "Exceptions", "Audit", "Assistant"];

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function num(v) { var n = Number(v); return isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: 6 }) : String(v); }
  function short(a) { a = String(a || ""); return a.length > 14 ? a.slice(0, 6) + "…" + a.slice(-4) : a; }
  function ccy(c) { c = String(c || ""); if (c.length !== 40) return c; var t = ""; for (var i = 0; i < 40; i += 2) { var n = parseInt(c.slice(i, i + 2), 16); if (n) t += String.fromCharCode(n); } return /^[\x20-\x7e]+$/.test(t) ? t : c.slice(0, 8) + "…"; }
  function pct(v) { return isFinite(Number(v)) ? (Number(v) * 100).toFixed(1) + "%" : "—"; }

  /* Each tool: the question it answers, its inputs, how to call it, and how to read the answer. */
  var TOOLS = [
    { id: "rippling", group: "Exceptions", q: "Can my balances be swapped without my signature?", name: "Rippling exposure",
      plan: "Free", who: "Exchanges, custodians, treasuries, any wallet holding the same token from two issuers.",
      explain: "Reads every trust line of one account and finds the currencies a third party's payment can move between its own lines, at par.",
      fields: [{ k: "account", addr: true, label: "Account address", ex: XRT }],
      req: function (v) { return { url: "/api/v1/rippling?account=" + enc(v.account) }; },
      read: function (b) {
        var exposed = (b.exposures || []).filter(function (e) { return e.exposed; });
        return { verdict: b.verdict, tone: b.verdict === "EXPOSED" ? "bad" : b.verdict === "CLEAR" ? "good" : "warn", headline: b.summary,
          facts: [["Role", b.role], ["Lines read", b.coverage && b.coverage.lines_read], ["Exposed currencies", exposed.map(function (e) { return e.currency_display + " (" + num(e.movable_at_par) + " movable)"; }).join(", ") || "None"], ["Fixes offered", (b.fixes || []).length + " unsigned transaction(s)"], ["Validated ledger", num(b.ledger_index)]],
          meaning: exposed.length ? "Set NoRipple on the listed lines (the fixes are ready to review and sign in your own wallet) and the swap route closes." : "Nothing on this account can be swapped between its own lines today. Re-check when new trust lines are added." };
      } },
    { id: "rippling-batch", group: "Exceptions", q: "Is any wallet in my fleet exposed?", name: "Fleet scan",
      plan: "Starter and up", key: true, who: "Exchanges and custodians running hot, warm, deposit and treasury wallets.",
      explain: "The rippling check for every wallet at once, with totals per currency across the fleet.",
      fields: [{ k: "accounts", label: "Wallet addresses (one per line)", ex: XRT + "\n" + GATEHUB, multi: true }],
      req: function (v) { return { url: "/api/v1/rippling/batch", method: "POST", body: { accounts: v.accounts.split(/[\s,]+/).filter(Boolean) } }; },
      read: function (b) {
        var s = b.summary || {}, t = b.exposed_by_currency || {};
        return { verdict: s.exposed ? "EXPOSED" : "CLEAR", tone: s.exposed ? "bad" : "good", headline: (s.exposed || 0) + " of " + (s.accounts || 0) + " wallets can have a balance swapped between their own lines.",
          facts: [["Wallets checked", s.accounts], ["Exposed", s.exposed], ["Clear", s.clear], ["Could not be read", s.unresolved], ["Movable by currency", Object.keys(t).map(function (c) { return c + " " + num(t[c].movable_at_par); }).join(", ") || "None"]],
          meaning: s.exposed ? "Open each exposed wallet's report below the summary for its unsigned fixes." : "No wallet in this set can be swapped between its own lines today." };
      } },
    { id: "rippling-issuer", group: "Exceptions", q: "Which of my token's holders can have it swapped out?", name: "Issuer holder scan",
      plan: "Desk and Institution", key: true, who: "Stablecoin and token issuers, and the exchanges that list them.",
      explain: "Checks your largest holders one by one and totals how much of your token a third party could swap out of their accounts.",
      fields: [{ k: "issuer", addr: true, label: "Issuer address", ex: BITSTAMP }, { k: "currency", label: "Currency (USD, RLUSD or 40 hex)", ex: "USD" }, { k: "holders", label: "Holders to check (max 200 a call)", ex: "50" }],
      req: function (v) { return { url: "/api/v1/rippling/issuer?issuer=" + enc(v.issuer) + "&currency=" + enc(v.currency) + "&holders=" + enc(v.holders || "50") }; },
      read: function (b) {
        var s = b.summary || {}, sc = b.scope || {};
        return { verdict: s.holders_exposed ? "EXPOSED" : "CLEAR", tone: s.holders_exposed ? "bad" : "good", headline: (s.holders_exposed || 0) + " of " + (sc.holders_checked || 0) + " holders checked could have your token swapped out: " + num(s.can_be_swapped_out) + " in total.",
          facts: [["Holders found", sc.holders_found], ["Holders checked", sc.holders_checked], ["Held by those holders", num(s.held_by_checked_holders)], ["Share that can be swapped out", s.share_of_checked_balance], ["Next page", sc.next_offset == null ? "None" : "offset=" + sc.next_offset]],
          meaning: "Holders protect themselves by setting NoRipple; you can point them to the free check for their own address." };
      } },
    { id: "authority", group: "Before payment", q: "What can this issuer still do to holders?", name: "Issuer controls",
      plan: "Free", who: "Anyone accepting, listing or holding a token.",
      explain: "Reads the issuer's account and signer list: freeze, global freeze, permission to hold, and who controls the keys.",
      fields: [{ k: "issuer", addr: true, label: "Issuer address", ex: RLUSD }],
      req: function (v) { return { url: "/api/authority?issuer=" + enc(v.issuer) }; },
      read: function (b) {
        var checks = b.checks || [], failed = checks.filter(function (c) { return !c.passed; });
        return { verdict: String(b.verdict || "").toUpperCase(), tone: b.verdict === "go" ? "good" : b.verdict === "hold" ? "warn" : "bad", headline: failed.length ? failed.length + " of " + checks.length + " controls are retained by the issuer." : "All " + checks.length + " controls checked are given up or not in use.",
          facts: checks.map(function (c) { return [c.label, c.passed ? "Yes" : "No"]; }).concat([["Validated ledger", num(b.ledgerIndex)]]),
          meaning: failed.map(function (c) { return c.detail; }).join(" ") || "The issuer cannot use the powers checked here." };
      } },
    { id: "history", group: "Exceptions", q: "What has this issuer changed over time?", name: "Issuer history",
      plan: "Free", who: "Due diligence before listing or accepting a token.",
      explain: "Every change the issuer made to its powers and keys, from the ledger's own history.",
      fields: [{ k: "issuer", addr: true, label: "Issuer address", ex: RLUSD }],
      req: function (v) { return { url: "/api/issuer-history?issuer=" + enc(v.issuer) }; },
      read: function (b) {
        var t = b.tally || {}, ev = (b.events || []).slice(0, 4);
        return { verdict: (t.freezes || t.clawbacks) ? "POWER USED" : (t.power_changes || t.key_changes) ? "CHANGED" : "UNCHANGED", tone: (t.freezes || t.clawbacks) ? "bad" : (t.power_changes || t.key_changes) ? "warn" : "good",
          headline: (t.power_changes || 0) + " power change(s), " + (t.key_changes || 0) + " key change(s), " + (t.freezes || 0) + " freeze(s), " + (t.clawbacks || 0) + " clawback(s).",
          facts: ev.map(function (e) { return [String(e.date || "").slice(0, 10), e.summary]; }).concat([["Read up to ledger", num(b.validated_to)]]),
          meaning: "A freeze or clawback means the issuer has used a power on holders, not only kept it." };
      } },
    { id: "risk", group: "Before payment", q: "Is this token safe to accept or list?", name: "Asset risk",
      plan: "Free", who: "Exchanges, custodians and payment firms deciding whether to accept a token.",
      explain: "Issuer controls and real liquidity together, with the unknowns listed instead of guessed.",
      fields: [{ k: "issuer", addr: true, label: "Issuer address", ex: RLUSD }, { k: "currency", label: "Currency (3 letters or 40 hex)", ex: RLUSD_HEX }, { k: "size", label: "Trade size to test", ex: "1000" }],
      req: function (v) { return { url: "/api/v1/asset-risk?issuer=" + enc(v.issuer) + "&currency=" + enc(v.currency) + "&size=" + enc(v.size || "1000") }; },
      read: function (b) {
        var checks = (b.issuer_controls && b.issuer_controls.checks) || [], failed = checks.filter(function (c) { return !c.passed; });
        return { verdict: failed.length ? "REVIEW" : "NO FLAGS", tone: failed.length ? "warn" : "good", headline: failed.length + " issuer control(s) retained; " + (b.unknowns || []).length + " thing(s) the ledger cannot tell us.",
          facts: checks.map(function (c) { return [c.label, c.passed ? "Yes" : "No"]; }).concat([["Unknowns", (b.unknowns || []).length]]),
          meaning: (b.unknowns || []).slice(0, 2).map(function (u) { return typeof u === "string" ? u : u.detail || u.label || ""; }).join(" ") || "See the JSON for the liquidity read and every limitation." };
      } },
    { id: "book", group: "Before payment", q: "How deep is the market really?", name: "Real vs advertised depth",
      plan: "Free", who: "Trading desks, treasuries and listing teams.",
      explain: "Compares the order book's advertised size with what is actually funded and fillable, within 10% of mid.",
      fields: [{ k: "issuer", addr: true, label: "Issuer address", ex: RLUSD }, { k: "currency", label: "Currency (3 letters or 40 hex)", ex: RLUSD_HEX }],
      req: function (v) { return { url: "/api/book?issuer=" + enc(v.issuer) + "&currency=" + enc(v.currency) + "&format=json" }; },
      read: function (b) {
        var r = b.fillable_ratio || {}, q = b.quoted || {}, f = b.fillable || {};
        var worst = Math.min(Number(r.ask), Number(r.bid));
        return { verdict: worst >= 0.9 ? "DEEP" : worst >= 0.5 ? "THIN SPOTS" : "MOSTLY ADVERTISED", tone: worst >= 0.9 ? "good" : worst >= 0.5 ? "warn" : "bad",
          headline: "Fillable vs advertised: asks " + pct(r.ask) + ", bids " + pct(r.bid) + " (" + (b.pair || "") + ").",
          facts: [["Advertised asks", num(q.ask)], ["Fillable asks", num(f.ask)], ["Advertised bids", num(q.bid)], ["Fillable bids", num(f.bid)], ["Units", b.units], ["Validated ledger", num(b.ledger_index)]],
          meaning: "Offers that look large but are not funded cannot be filled; the fillable figures are what you could trade." };
      } },
    { id: "treasury", group: "Audit", q: "Who can move this treasury, and what does it hold?", name: "Treasury report",
      plan: "Free", who: "CFOs, auditors and treasury teams.",
      explain: "Balances and the fewest keys that could move each wallet, read at one validated ledger.",
      fields: [{ k: "wallets", label: "Wallet addresses (comma separated)", ex: RLUSD }],
      req: function (v) { return { url: "/api/treasury?wallets=" + enc(v.wallets.replace(/\s+/g, "")) }; },
      read: function (b) {
        var t = b.totals || {};
        return { verdict: Number(t.fewest_keys_to_move_a_wallet) <= 1 ? "SINGLE KEY" : "MULTI-KEY", tone: Number(t.fewest_keys_to_move_a_wallet) <= 1 ? "warn" : "good",
          headline: "Fewest keys needed to move a wallet: " + t.fewest_keys_to_move_a_wallet + ".",
          facts: [["Wallets", t.wallets], ["Found", t.found], ["XRP balance", num(t.balance_xrp)], ["XRP available", num(t.available_xrp)]].concat((b.wallets || []).slice(0, 3).map(function (w) { return [w.address, w.control && w.control.summary]; })),
          meaning: "One key able to move a wallet is one point of failure; a signer list spreads it." };
      } },
    { id: "delivered", group: "After payment", q: "What did payments to this account actually deliver?", name: "Delivered amounts",
      plan: "Free", who: "Accounting, reconciliation and anyone crediting deposits.",
      explain: "Every payment with the amount the ledger says was delivered, not the amount the sender wrote.",
      fields: [{ k: "account", addr: true, label: "Account address", ex: SOLO }, { k: "from", label: "From date (optional, YYYY-MM-DD)", ex: "" }],
      req: function (v) { return { url: "/api/delivered?account=" + enc(v.account) + "&format=json" + (v.from ? "&from=" + enc(v.from) : "") }; },
      read: function (b) {
        var s = b.summary || {};
        return { verdict: s.partial_payments || s.delivered_less_than_stated ? "CHECK" : "CONSISTENT", tone: s.partial_payments || s.delivered_less_than_stated ? "warn" : "good",
          headline: (s.payments || 0) + " payments; " + (s.partial_payments || 0) + " partial; " + (s.delivered_less_than_stated || 0) + " delivered less than stated.",
          facts: [["Payments", s.payments], ["Partial payments", s.partial_payments], ["Delivered less than stated", s.delivered_less_than_stated], ["Delivered amount not recorded", s.delivered_unavailable], ["Complete history", b.complete ? "Yes" : "No (" + b.stopped_because + ")"]],
          meaning: "Credit customers with the delivered amount. A partial payment shows a large stated amount and delivers less." };
      } },
    { id: "preflight", group: "Before payment", q: "Can this recipient receive the payment as planned?", name: "Destination preflight",
      plan: "Free", who: "Payment operations, exchanges and anyone sending XRP to a hosted account.",
      explain: "Reads the recipient's account settings: whether it requires a destination tag, whether deposit authorization is on, and whether it asks not to receive XRP.",
      fields: [{ k: "account", addr: true, label: "Recipient address", ex: BITSTAMP }, { k: "tag", label: "Destination tag you plan to use (optional)", ex: "" }],
      req: function (v) { return { url: "/api/v1/destination-preflight?account=" + enc(v.account) + (v.tag ? "&tag=" + enc(v.tag) : "") }; },
      read: function (b) {
        var c = b.checks || {}, f = b.findings || [];
        return { verdict: f.length ? "REVIEW" : "NO ISSUE FOUND", tone: f.length ? "warn" : "good",
          headline: f.length ? f.length + " recipient setting" + (f.length === 1 ? "" : "s") + " to resolve before sending." : "Nothing in the recipient's settings blocks this payment.",
          facts: [["Requires a destination tag", c.requires_destination_tag ? "Yes" : "No"], ["Deposit authorization", c.deposit_authorization ? "On" : "Off"], ["Asks not to receive XRP", c.prefers_no_xrp ? "Yes" : "No"], ["Tag supplied", b.supplied_tag == null ? "None" : b.supplied_tag], ["Findings", f.join(", ") || "None"], ["Ledger", b.ledger_index ? "#" + num(b.ledger_index) : "—"]],
          meaning: "A missing destination tag is the most common reason an exchange cannot credit a deposit. This reads settings only: it does not confirm the tag belongs to the customer." };
      } },
    { id: "coin-controls", group: "Before payment", q: "What can the RLUSD or USDC issuer do to my balance?", name: "Stablecoin controls",
      plan: "Free", who: "Treasuries, payment providers and exchanges holding or settling in stablecoins.",
      explain: "Reads the stablecoin issuer's own account: clawback, freeze, authorization, and how many signer keys must agree before it can act.",
      fields: [{ k: "coin", label: "Stablecoin: rlusd or usdc", ex: "rlusd" }],
      req: function (v) { return { url: "/api/v1/stablecoin/controls?coin=" + enc(String(v.coin || "rlusd").toLowerCase()) }; },
      read: function (b) {
        var p = b.powers || {}, a = b.authorization || {}, sl = a.signer_list || {};
        var held = p.clawback || p.freeze_individual;
        return { verdict: held ? "POWERS RETAINED" : "LIMITED POWERS", tone: held ? "warn" : "good",
          headline: ((b.asset && b.asset.symbol) || "The issuer") + ": clawback " + (p.clawback ? "enabled" : "not enabled") + ", freezing a holder " + (p.freeze_individual ? "possible" : "not possible") + ", global freeze " + (p.global_freeze_active ? "ACTIVE" : "not active") + ".",
          facts: [["Clawback", p.clawback ? "Enabled" : "No"], ["Freeze a holder", p.freeze_individual ? "Possible" : "No"], ["Global freeze", p.global_freeze_active ? "Active" : p.global_freeze_possible ? "Possible, not active" : "Not possible"], ["Holding needs approval", p.holding_needs_approval ? "Yes" : "No"], ["Signing", (a.paths || []).join(", ") || "—"], ["Signers needed for quorum", sl.min_signers_for_quorum != null ? sl.min_signers_for_quorum + " of " + sl.signers : "—"], ["One key can act alone", a.one_key_can_act ? "Yes" : "No"], ["Ledger", b.ledger && b.ledger.index ? "#" + num(b.ledger.index) : "—"]],
          meaning: "These are powers the issuer holds over every holder, read from its own account. Whether they matter is a matter of your policy: they are facts, not a rating." };
      } },
    { id: "receipt", group: "After payment", q: "Did this payment deliver what it said?", name: "Payment receipt",
      plan: "Free", who: "Reconciliation, accounting and anyone crediting a deposit from a transaction hash.",
      explain: "Reads one transaction from a validated ledger and reports the amount the ledger says was delivered and the result.",
      fields: [{ k: "hash", hash: true, label: "Transaction hash (64 characters)", ex: SAMPLE_PAYMENT }],
      req: function (v) { return { url: "/api/v1/payment-receipt?hash=" + enc(v.hash) }; },
      read: function (b) {
        var d = b.delivered_amount;
        // XRP arrives as drops (a string, or { currency: "XRP", drops }); issued amounts as { currency, issuer, value }.
        var amount = d == null ? "—" : typeof d === "string" ? num(Number(d) / 1e6) + " XRP" : d.drops != null ? num(Number(d.drops) / 1e6) + " XRP" : num(d.value) + " " + ccy(d.currency) + (d.issuer ? " (issuer " + short(d.issuer) + ")" : "");
        return { verdict: b.status || "READ", tone: b.status === "DELIVERED" ? "good" : "warn",
          headline: (b.status === "DELIVERED" ? "Delivered " : "Not confirmed as delivered: ") + amount + " to " + short(b.destination) + (b.destination_tag != null ? " (tag " + b.destination_tag + ")" : "") + ".",
          facts: [["Status", b.status], ["Delivered amount", amount], ["Result", b.transaction_result], ["Sender", b.sender], ["Destination", b.destination], ["Destination tag", b.destination_tag == null ? "None" : b.destination_tag], ["Ledger", b.ledger_index ? "#" + num(b.ledger_index) : "—"]],
          meaning: "Credit the delivered amount, not the Amount the sender wrote. A payment with the partial-payment flag can succeed having delivered much less." };
      } },
    { id: "intent", group: "After payment", q: "Did this payment match what we expected?", name: "Payment intent check",
      plan: "Free · 10 a minute", who: "Accounts receivable, treasury and payment operations matching a payment to an invoice or instruction.",
      explain: "Compares what you expected (recipient, tag, sender, asset, amount) with one validated transaction. Your expectation is your own assertion: only the transaction hash is sent to the ledger node. Each field shows what you asserted, what the ledger shows and whether they match.",
      fields: [{ k: "hash", hash: true, label: "Transaction hash (64 characters)", ex: SAMPLE_PAYMENT },
        { k: "destination", addr: true, label: "Expected recipient address", ex: "rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh" },
        { k: "amount", label: "Expected amount (decimal, no separators)", ex: "90.64648" },
        { k: "currency", label: "Asset: XRP, or the token code (e.g. RLUSD)", ex: "XRP" },
        { k: "issuer", label: "Token issuer address (tokens only)", ex: "" },
        { k: "tag", label: "Expected destination tag (blank = none expected)", ex: "100251420" },
        { k: "source", label: "Expected sender address (optional)", ex: "r97KeayHuEsDwyU1yPBVtMLLoQr79QcRFe" },
        { k: "reference", label: "Your reference (optional; kept out of the ledger request)", ex: "console-example" }],
      req: function (v) {
        var cur = String(v.currency || "XRP").trim(), asset;
        if (/^xrp$/i.test(cur)) asset = { kind: "xrp" };
        else {
          // Codes longer than three characters travel as 40-hex on the ledger.
          if (cur.length > 3 && cur.length <= 20 && !/^[0-9A-Fa-f]{40}$/.test(cur)) {
            var hex = ""; for (var i = 0; i < cur.length; i++) hex += ("0" + cur.charCodeAt(i).toString(16)).slice(-2);
            cur = (hex + "0".repeat(40)).slice(0, 40).toUpperCase();
          }
          asset = { kind: "issued", currency: cur, issuer: v.issuer };
        }
        var exp = { invoice_id: v.reference || "console-check", destination: v.destination, expected_amount: v.amount, asset: asset };
        if (v.tag !== "") exp.destination_tag = /^\d{1,10}$/.test(v.tag) ? Number(v.tag) : v.tag;
        if (v.source) exp.source = v.source;
        return { url: "/api/settlement-check", method: "POST", body: { transaction_hash: v.hash, expectation: exp } };
      },
      read: function (b) {
        var NAMES = { destination: "Recipient", destination_tag: "Destination tag", source: "Sender", asset: "Asset", amount: "Amount" };
        var RESULT = { MATCH: "Matches", MISMATCH: "Does not match", NOT_ASSERTED: "Not asserted", NOT_EVALUATED: "Not evaluated", UNAVAILABLE: "Ledger evidence unavailable" };
        function show(v) { return v == null ? "none" : typeof v === "object" ? (v.kind === "xrp" ? "XRP" : ccy(v.currency) + " (issuer " + short(v.issuer) + ")") : ADDRESS.test(String(v)) ? short(v) : String(v); }
        var o = b.observed || {}, f = b.findings || [];
        var verdict = b.status === "MATCHED" ? "MATCHED" : b.status === "EXCEPTION" ? "EXCEPTION" : "INSUFFICIENT DATA";
        var facts = (b.checks || []).map(function (r) {
          // A match shows the value once; anything else shows both sides. Full values are in the JSON.
          var detail = r.result === "MATCH" ? " · " + show(r.observed) : r.result === "NOT_ASSERTED" ? (r.observed == null ? "" : " · ledger: " + show(r.observed)) : " · expected " + show(r.asserted) + (r.observed == null ? "" : " · ledger: " + show(r.observed));
          return [NAMES[r.field] || r.field, (RESULT[r.result] || r.result) + detail];
        });
        facts = facts.concat([["Findings", f.join(", ") || "None"], ["Transaction result", o.transaction_result], ["Partial-payment flag", o.partial_payment_flag == null ? "" : o.partial_payment_flag ? "Set" : "Not set"], ["Ledger", b.ledger_index ? "#" + num(b.ledger_index) : "—"], ["Ledger closed", o.ledger_close_time || ""]]);
        return { verdict: verdict, tone: verdict === "MATCHED" ? "good" : verdict === "EXCEPTION" ? "bad" : "warn",
          headline: verdict === "MATCHED" ? "The validated payment matches every field you asserted." : verdict === "EXCEPTION" ? "The ledger differs from your expectation: " + f.join(", ") + "." : "Insufficient ledger evidence (" + (f[0] || "unavailable") + "). No match or mismatch is concluded.",
          facts: facts,
          meaning: "Your expectation is an assertion you supplied; the ledger side comes from one validated transaction read from a public node, using the delivered amount, not the Amount the sender wrote. A match is not legal settlement, authorization or compliance." };
      } },
    { id: "verify", group: "Audit", q: "Does this saved answer match its included digest?", name: "Receipt check", custom: "verify", fields: [],
      plan: "Free · runs in your browser", who: "Auditors, and anyone filing a NOSHASHI answer as evidence.",
      explain: "Paste an API response. This recomputes its SHA-256 digest locally. A match checks consistency, not authenticity. Compare with a separately trusted digest to detect replacement of both the content and receipt." },
    { id: "noshx", group: "Assistant", q: "Ask NOSH-X about the platform", name: "NOSH-X assistant", custom: "noshx", fields: [],
      plan: "Free", who: "Anyone finding their way around NOSHASHI: APIs, pricing, results and integration.",
      explain: "NOSH-X answers from NOSHASHI's published knowledge base and points you to the right workspace. It explains; it does not read the ledger, run checks or make decisions." },
  ];
  // Group by moment, keeping each tool's place within its moment.
  TOOLS = TOOLS.map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) {
    return (MOMENTS.indexOf(a.t.group) - MOMENTS.indexOf(b.t.group)) || (a.i - b.i);
  }).map(function (x) { return x.t; });

  function enc(v) { return encodeURIComponent(String(v || "").trim()); }

  var current = null, workspaceState = {}, openSpaces = [], renderVersion = 0;
  function keyValue() { return ($("cx-key").value || "").trim(); }

  function curlFor(tool, r) {
    var url = ORIGIN + r.url;
    var auth = tool.key ? ' \\\n  -H "Authorization: Bearer $NOSHASHI_RIPPLING_KEY"' : "";
    if (r.method === "POST") return "curl -s " + url + auth + ' \\\n  -H "content-type: application/json" \\\n  -d \'' + JSON.stringify(r.body) + "'";
    return 'curl -s "' + url + '"' + auth;
  }

  function values() {
    var v = {};
    current.fields.forEach(function (f) { v[f.k] = ($("cx-f-" + f.k).value || "").trim(); });
    return v;
  }

  function select(id, options = {}) {
    if (id === "noshx") {
      window.NoshashiDesktop.open("assistant");
      if (options.updateHash !== false) history.replaceState(null, "", "#noshx");
      return;
    }
    if (current && !current.custom) workspaceState[current.id] = Object.assign(workspaceState[current.id] || {}, { inputs: values() });
    renderVersion++;
    lastAnswer = null;
    current = TOOLS.filter(function (t) { return t.id === id; })[0] || TOOLS[0];
    Array.prototype.forEach.call(document.querySelectorAll("[data-cx-tool]"), function (b) { b.setAttribute("aria-current", b.getAttribute("data-cx-tool") === current.id ? "true" : "false"); });
    $("cx-q").textContent = current.q;
    $("cx-name").textContent = current.name + " · " + current.plan;
    $("cx-explain").textContent = current.explain;
    $("cx-who").textContent = current.who;
    var form = $("cx-fields"); form.textContent = "";
    current.fields.forEach(function (f) {
      var lab = el("label", null, f.label); lab.setAttribute("for", "cx-f-" + f.k);
      var inp = el(f.multi ? "textarea" : "input"); inp.id = "cx-f-" + f.k; inp.spellcheck = false; inp.autocomplete = "off";
      if (!f.multi) inp.type = "text";
      inp.value = ((workspaceState[current.id] || {}).inputs || {})[f.k] || "";
      form.appendChild(lab); form.appendChild(inp);
    });
    $("cx-keynote").hidden = !current.key;
    $("cx-out").hidden = true;
    // Tools with their own panel (receipt check, NOSH-X) replace the standard form.
    $("cx-form").hidden = !!current.custom;
    var custom = $("cx-custom"); custom.textContent = ""; custom.hidden = !current.custom;
    if (current.custom === "verify") renderVerify(custom);
    say(current.custom ? "" : current.key && !keyValue() ? "This one needs a paid key (enter it above). Without one you'll see how to get it." : "Fill in the fields, or use the example, then run it.", "");
    if (openSpaces.indexOf(current.id) < 0) openSpaces.push(current.id);
    renderSpaces();
    var saved = workspaceState[current.id];
    if (saved && saved.result) show(saved.result.r, saved.result.body, saved.result.status);
    if (options.openWindow !== false) window.NoshashiDesktop.open("tools");
    if (options.updateHash !== false) history.replaceState(null, "", "#" + current.id);
  }

  function say(text, tone) { var s = $("cx-status"); s.textContent = text; s.setAttribute("data-tone", tone || ""); }

  function example() { current.fields.forEach(function (f) { $("cx-f-" + f.k).value = f.ex; }); }

  function show(r, body, status) {
    var version = ++renderVersion;
    var out = $("cx-out"); out.hidden = false;
    lastAnswer = null;
    $("cx-receipt-check").textContent = "";
    $("cx-curl").textContent = curlFor(current, r);
    $("cx-json").textContent = JSON.stringify(body, null, 2);
    var facts = $("cx-facts"); facts.textContent = "";
    var pill = $("cx-verdict");
    if (status >= 400) {
      pill.textContent = status === 402 ? "PAID PLAN" : status === 429 ? (body.code === "FREE_LIMIT" ? "FREE LIMIT" : "SLOW DOWN") : "NOT READ";
      pill.setAttribute("data-tone", status === 402 ? "warn" : "bad");
      $("cx-headline").textContent = body.error || "The request was refused.";
      $("cx-meaning").textContent = status === 402 || body.upgrade ? "Pick a plan to keep going: see the plans on the Rippling page, or email institutions@noshashi.app for a key." : "Nothing was concluded. Check the inputs and try again.";
      $("cx-receipt").textContent = "—";
      return;
    }
    var view;
    try { view = current.read(body); } catch (e) { view = { verdict: "READ", tone: "", headline: "The answer is below as JSON.", facts: [], meaning: "" }; }
    pill.textContent = view.verdict || "READ"; pill.setAttribute("data-tone", view.tone || "");
    $("cx-headline").textContent = view.headline || "";
    (view.facts || []).forEach(function (f) {
      if (f[1] == null || f[1] === "") return;
      var row = el("div"); row.appendChild(el("dt", null, String(f[0]))); row.appendChild(el("dd", null, String(f[1]))); facts.appendChild(row);
    });
    $("cx-meaning").textContent = view.meaning || "";
    var digest = (body.receipt && body.receipt.digest) || body.digest || "";
    $("cx-receipt").textContent = digest ? "SHA-256 " + digest : "No receipt on this answer; the JSON below is the record.";
    var check = $("cx-receipt-check"); check.textContent = ""; check.removeAttribute("data-tone");
    if (body.receipt && body.receipt.algorithm === "SHA-256") {
      check.textContent = "Checking the receipt in this browser…";
      verifyReceipt(body).then(function (ok) {
        if (version !== renderVersion) return;
        check.textContent = ok === true ? "Included digest matches this answer. This does not authenticate its source." : ok === false ? "The included digest does not match this answer. Do not rely on it." : "The digest could not be checked in this browser. Do not rely on it.";
        check.setAttribute("data-tone", ok === true ? "good" : "bad");
      });
    }
    lastAnswer = { tool: current.name, verdict: view.verdict, headline: view.headline };
  }

  /* ── Receipts ──────────────────────────────────────────────────────
     The same canonical form the API hashes (api/_lib/asset-risk-receipt.js):
     keys sorted, undefined dropped, the receipt itself removed. */
  function canonical(value) {
    if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
    if (value && typeof value === "object") {
      return "{" + Object.keys(value).sort().filter(function (k) { return value[k] !== undefined; })
        .map(function (k) { return JSON.stringify(k) + ":" + canonical(value[k]); }).join(",") + "}";
    }
    return JSON.stringify(value == null ? null : value);
  }
  function verifyReceipt(body) {
    if (!body || !body.receipt || body.receipt.algorithm !== "SHA-256" || typeof body.receipt.digest !== "string" || !/^[0-9a-f]{64}$/i.test(body.receipt.digest)) return Promise.resolve(false);
    if (!window.crypto || !crypto.subtle) return Promise.resolve(null);
    // A plain object would silently drop an own JSON "__proto__" key.
    // Include every parsed key except the receipt itself in the digest.
    var rest = Object.create(null); Object.keys(body).forEach(function (k) { if (k !== "receipt") rest[k] = body[k]; });
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(rest))).then(function (buf) {
      var hex = Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, "0"); }).join("").toUpperCase();
      return hex === body.receipt.digest.toUpperCase();
    }).catch(function () { return null; });
  }

  function renderVerify(root) {
    var lab = el("label", null, "NOSHASHI API response (JSON)"); lab.setAttribute("for", "cx-verify-json");
    var ta = el("textarea"); ta.id = "cx-verify-json"; ta.spellcheck = false; ta.rows = 8; ta.className = "cx-verify";
    var btn = el("button", "btn", "Check the receipt"); btn.type = "button";
    var out = el("p", "pv-note"); out.setAttribute("role", "status");
    var verifyVersion = 0;
    btn.addEventListener("click", function () {
      var version = ++verifyVersion;
      var body;
      try { body = JSON.parse(ta.value); } catch (e) { out.textContent = "That is not valid JSON."; out.setAttribute("data-tone", "bad"); return; }
      if (!body || !body.receipt || body.receipt.algorithm !== "SHA-256") { out.textContent = "This answer carries no SHA-256 receipt to check."; out.setAttribute("data-tone", "bad"); return; }
      out.textContent = "Calculating…"; out.removeAttribute("data-tone");
      verifyReceipt(body).then(function (ok) {
        if (version !== verifyVersion) return;
        out.textContent = ok === true ? "The included SHA-256 digest matches this content. That does not establish who issued it or whether both the content and digest were replaced. Compare with a separately trusted digest."
          : ok === false ? "The included digest does not match this content. Do not rely on the answer." : "The digest could not be checked in this browser. Do not rely on the answer.";
        out.setAttribute("data-tone", ok === true ? "good" : "bad");
      });
    });
    root.appendChild(lab); root.appendChild(ta); root.appendChild(el("div", "cx-actions")).appendChild(btn); root.appendChild(out);
  }

  /* ── NOSH-X ────────────────────────────────────────────────────────
     A guide, kept apart from the ledger readings. It posts to the site's
     own support endpoint (api/support-chat.js), which answers from the
     published knowledge base and discards any model reply that states a
     figure the knowledge base does not. Here: replies render as text,
     links are kept only when they point at this site, the paid key is
     never sent, and NOSH-X can suggest a workspace but cannot run one. */
  var lastAnswer = null;
  var chat = [];
  var SUGGEST = [
    [/invoice|expected|match(ed|es)? (the )?(payment|invoice)|reconcil/i, "intent"],
    [/rlusd|usdc|stablecoin|clawback/i, "coin-controls"], [/deliver|partial|receipt|deposit|credited|hash/i, "receipt"],
    [/destination tag|tag|preflight|before (i |we )?send/i, "preflight"], [/depth|liquidity|slippage|order book|amm|fill/i, "book"],
    [/issuer|freeze|token safe|list(ing)?/i, "risk"], [/rippl/i, "rippling"], [/treasury|signer|quorum|multisig/i, "treasury"],
    [/genuine|tamper|audit|evidence|verify/i, "verify"]];
  var PAGES = [[/pric|cost|plan|subscri|how much/i, "/pricing/", "Pricing"], [/api|integrat|curl|endpoint|sdk|developer/i, "/marketplace/", "API products"],
    [/doc|reference|webhook/i, "/docs/", "Documentation"], [/human|person|support|help|contact|demo/i, "/contact/?topic=support", "Contact support"]];
  function safeHref(h) { h = String(h || ""); return /^\/(?!\/)/.test(h) || /^https:\/\/(www\.)?noshashi\.app\//.test(h) ? h : null; }
  function renderNoshx(root) {
    var log = el("div", "nx-log"); log.setAttribute("aria-live", "polite"); log.id = "nx-log";
    var starters = el("div", "nx-starters"); starters.setAttribute("aria-label", "Suggested questions");
    ["What does NOSHASHI check before a payment?", "Which plan fits a payments team?", "How do I call the Payment Assurance API?", "What is a partial payment?"].forEach(function (q) {
      var b = el("button", "nx-chip", q); b.type = "button"; b.addEventListener("click", function () { ask(q); }); starters.appendChild(b);
    });
    var form = el("form", "nx-form"); var lab = el("label", "sr-only", "Ask NOSH-X"); lab.setAttribute("for", "nx-q");
    var input = el("textarea"); input.id = "nx-q"; input.rows = 2; input.maxLength = 600; input.placeholder = "Ask about an API, a result, pricing or where to start…";
    var send = el("button", "btn", "Ask"); send.type = "submit";
    form.appendChild(lab); form.appendChild(input); form.appendChild(send);
    form.addEventListener("submit", function (e) { e.preventDefault(); ask(input.value); input.value = ""; });
    input.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit")); } });
    var note = el("p", "nx-note", "NOSH-X explains and guides. Ledger facts come only from the workspaces, each with its own receipt. Do not paste keys or personal data.");
    root.appendChild(note); root.appendChild(log); root.appendChild(starters); root.appendChild(form);
    chat.forEach(function (m) { paint(m); });
  }
  function paint(m) {
    var log = $("nx-log"); if (!log) return;
    var item = el("div", "nx-msg nx-" + m.role);
    item.appendChild(el("p", "nx-who", m.role === "user" ? "You" : "NOSH-X" + (m.mode ? " · " + (m.mode === "assisted" ? "assisted answer" : "reference answer") : "")));
    m.text.split(/\n{2,}/).forEach(function (para) { item.appendChild(el("p", "nx-text", para)); });
    if (m.actions && m.actions.length) {
      var row = el("div", "nx-actions");
      m.actions.forEach(function (a) {
        if (a.tool) { var b = el("button", "nx-go", "Open " + a.label); b.type = "button"; b.addEventListener("click", function () { select(a.tool); $("cx-main").scrollIntoView({ behavior: "smooth", block: "start" }); }); row.appendChild(b); }
        else { var l = el("a", "nx-go", a.label); l.href = a.href; row.appendChild(l); }
      });
      item.appendChild(row);
    }
    log.appendChild(item); log.scrollTop = log.scrollHeight;
  }
  function actionsFor(question, links) {
    var out = [], seen = {};
    SUGGEST.forEach(function (r) { if (r[0].test(question) && !seen[r[1]]) { var t = TOOLS.filter(function (x) { return x.id === r[1]; })[0]; if (t) { seen[r[1]] = 1; out.push({ tool: t.id, label: t.name }); } } });
    PAGES.forEach(function (r) { if (r[0].test(question) && !seen[r[1]]) { seen[r[1]] = 1; out.push({ href: r[1], label: r[2] }); } });
    (links || []).forEach(function (l) { var h = safeHref(l && l.href); if (h && !seen[h] && l.label) { seen[h] = 1; out.push({ href: h, label: String(l.label).slice(0, 60) }); } });
    return out.slice(0, 5);
  }
  function ask(question) {
    question = String(question || "").trim().slice(0, 600);
    if (!question) return;
    var history = chat.slice(-6).map(function (m) { return { role: m.role === "user" ? "user" : "assistant", content: m.text }; });
    var mine = { role: "user", text: question }; chat.push(mine); paint(mine);
    var wait = { role: "assistant", text: "Reading the knowledge base…" }; paint(wait);
    var pendingEl = $("nx-log") && $("nx-log").lastChild;
    fetch("/api/support-chat", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ message: question, history: history, lang: "en" }) })
      .then(function (r) { return r.json().then(function (b) { return { s: r.status, b: b }; }); })
      .then(function (x) {
        if (pendingEl) pendingEl.remove();
        var reply = x.s === 429 ? "That is a lot of questions in a short time. Wait a minute and ask again, or contact support." : String((x.b && x.b.reply) || (x.b && x.b.error) || "No answer came back.");
        var m = { role: "assistant", text: reply, mode: x.b && x.b.mode, actions: actionsFor(question, x.b && x.b.links) };
        if (x.s >= 400 || !(x.b && x.b.grounded)) m.actions.push({ href: "/contact/?topic=support", label: "Ask a person" });
        chat.push(m); paint(m);
      })
      .catch(function () { if (pendingEl) pendingEl.remove(); var m = { role: "assistant", text: "NOSH-X could not be reached. Nothing was concluded.", actions: [{ href: "/contact/?topic=support", label: "Ask a person" }] }; chat.push(m); paint(m); });
  }
  function explainLast() {
    if (!lastAnswer) return;
    var question = ("Explain this " + lastAnswer.tool + " result in plain terms and what to check next: " + lastAnswer.verdict + ". " + (lastAnswer.headline || "")).slice(0, 600);
    window.NoshashiDesktop.open("assistant");
    ask(question);
  }

  /* ── Command palette (Ctrl/⌘ K) ───────────────────────────────────── */
  var DESTINATIONS = [["Boot Linux VM", "/console/linux/"], ["API products", "/marketplace/"], ["Pricing", "/pricing/"], ["Documentation", "/docs/"], ["API reference", "/docs/api/"],
    ["Ledger Desk workspace", "/app/"], ["Research", "/research/"], ["Support", "/contact/?topic=support"], ["Billing", "/billing/"]];
  function openPalette() {
    var dlg = $("cx-palette"); if (!dlg) return;
    var input = $("cx-palette-q"); input.value = ""; filterPalette();
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
    input.focus();
  }
  function paletteItems() {
    var apps = Array.from(document.querySelectorAll("[data-desk-launch]")).map(function (b) {
      return { label: b.textContent.trim(), hint: "Desktop application", run: function () { b.click(); } };
    });
    return apps.concat(TOOLS.map(function (t) { return { label: t.q, hint: t.group + " · " + t.name, run: function () { select(t.id); } }; }))
      .concat(DESTINATIONS.map(function (d) { return { label: d[0], hint: "Go to " + d[1], run: function () { location.href = d[1]; } }; }));
  }
  function filterPalette() {
    var q = ($("cx-palette-q").value || "").toLowerCase().trim(), list = $("cx-palette-list"); list.textContent = "";
    paletteItems().filter(function (it) { return !q || (it.label + " " + it.hint).toLowerCase().indexOf(q) !== -1; }).slice(0, 12).forEach(function (it, i) {
      var li = el("li"); var b = el("button", "cx-pal-item"); b.type = "button"; b.setAttribute("data-active", i === 0 ? "true" : "false");
      b.appendChild(el("span", "cx-pal-label", it.label)); b.appendChild(el("span", "cx-pal-hint", it.hint));
      b.addEventListener("click", function () { $("cx-palette").close(); it.run(); });
      li.appendChild(b); list.appendChild(li);
    });
    if (!list.children.length) list.appendChild(el("li", "cx-pal-empty", "Nothing matches. Try “payment”, “RLUSD” or “pricing”."));
  }
  function movePalette(step) {
    var items = Array.prototype.slice.call(document.querySelectorAll(".cx-pal-item")); if (!items.length) return;
    var i = items.findIndex(function (b) { return b.getAttribute("data-active") === "true"; });
    var next = Math.max(0, Math.min(items.length - 1, i + step));
    items.forEach(function (b, j) { b.setAttribute("data-active", j === next ? "true" : "false"); });
    items[next].scrollIntoView({ block: "nearest" });
  }

  /* ── Live ledger ─────────────────────────────────────────────────────
     The validated ledger index, read in this browser from a public XRPL
     server (allowed by the site CSP), with the server named. If no server
     answers, the bar says so and shows no figure. */
  var LEDGER_SERVERS = ["wss://xrplcluster.com", "wss://s1.ripple.com"];
  var ledgerAt = 0, ledgerIndex = 0, ledgerSocket = null;
  function ledgerText() {
    var bar = $("cx-ledger"); if (!bar) return;
    if (!ledgerIndex) return;
    var age = Math.max(0, Math.round((Date.now() - ledgerAt) / 1000));
    $("cx-ledger-index").textContent = "#" + num(ledgerIndex);
    $("cx-ledger-age").textContent = age < 2 ? "just closed" : age + " s ago";
  }
  function connectLedger(i) {
    if (i >= LEDGER_SERVERS.length) { $("cx-ledger").setAttribute("data-state", "offline"); $("cx-ledger-age").textContent = "unavailable"; $("cx-ledger-src").textContent = "no public server answered"; return; }
    var url = LEDGER_SERVERS[i], ws;
    try { ws = new WebSocket(url); } catch (e) { connectLedger(i + 1); return; }
    ledgerSocket = ws; var opened = false;
    ws.onopen = function () { opened = true; ws.send(JSON.stringify({ id: 1, command: "subscribe", streams: ["ledger"] })); };
    ws.onmessage = function (m) {
      var d; try { d = JSON.parse(m.data); } catch (e) { return; }
      var idx = (d.result && d.result.ledger_index) || (d.type === "ledgerClosed" && d.ledger_index);
      if (!idx || idx <= ledgerIndex) return;
      ledgerIndex = idx; ledgerAt = Date.now();
      $("cx-ledger").setAttribute("data-state", "live"); $("cx-ledger-src").textContent = "via " + url.replace("wss://", "");
      ledgerText();
    };
    ws.onerror = function () { try { ws.close(); } catch (e) {} };
    ws.onclose = function () { if (ledgerSocket !== ws) return; ledgerSocket = null; if (!opened || !ledgerIndex) connectLedger(i + 1); else { $("cx-ledger").setAttribute("data-state", "reconnecting"); setTimeout(function () { connectLedger(0); }, 4000); } };
  }

  function consoleApiFetch(path, init) {
    // Never forward an optional paid key to another origin or a redirect.
    var url;
    try { url = new URL(path, window.location.origin); } catch (e) { return Promise.reject(e); }
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/") || url.username || url.password) {
      return Promise.reject(new Error("Refusing a non-console API destination."));
    }
    return fetch(url.href, Object.assign({}, init, { mode: "same-origin", redirect: "error" }));
  }

  function run(e) {
    if (e) e.preventDefault();
    if (current.custom || $("cx-run").disabled) return;
    var tool = current;
    var v = values();
    var missing = current.fields.filter(function (f) { return f.addr && !ADDRESS.test(v[f.k]); });
    if (missing.length) { say("Enter a valid XRPL address for “" + missing[0].label + "”. It begins with r.", "bad"); return; }
    var badHash = current.fields.filter(function (f) { return f.hash && !HASH.test(v[f.k]); });
    if (badHash.length) { say("Enter the 64-character transaction hash.", "bad"); return; }
    var r = current.req(v);
    var headers = { Accept: "application/json" };
    if (current.key && keyValue()) headers.Authorization = "Bearer " + keyValue();
    var init = { method: r.method || "GET", headers: headers };
    if (r.body) { headers["Content-Type"] = "application/json"; init.body = JSON.stringify(r.body); }
    $("cx-run").disabled = true;
    say("Reading validated XRP Ledger state…", "");
    var started = Date.now();
    consoleApiFetch(r.url, init)
      .then(function (res) { return res.json().catch(function () { return { error: "The answer was not JSON." }; }).then(function (b) { return { s: res.status, b: b }; }); })
      .then(function (x) {
        workspaceState[tool.id] = Object.assign(workspaceState[tool.id] || {}, { inputs: v, result: { r: r, body: x.b, status: x.s } });
        terminalLine(tool.id + " / HTTP " + x.s + " / " + ((Date.now() - started) / 1000).toFixed(1) + " s. Use report for the response.");
        if (current !== tool) return;
        show(r, x.b, x.s);
        if ((x.s === 429 || x.s === 402) && window.NoshashiUpgrade) window.NoshashiUpgrade.show(x.b);
        say(x.s < 400 ? "Answered in " + ((Date.now() - started) / 1000).toFixed(1) + " s." : "Refused (" + x.s + ").", x.s < 400 ? "" : "bad");
      })
      .catch(function () { terminalLine(tool.id + ": service unavailable. Nothing was concluded."); if (current === tool) say("The service could not be reached. Nothing was concluded.", "bad"); })
      .then(function () { $("cx-run").disabled = false; });
  }

  function renderSpaces() {
    var nav = $("cx-open-spaces"); if (!nav) return;
    nav.textContent = "";
    openSpaces.forEach(function (id) {
      var t = TOOLS.filter(function (t) { return t.id === id; })[0];
      var b = el("button", "cx-space", t.name); b.type = "button";
      b.setAttribute("aria-current", id === current.id ? "true" : "false");
      b.addEventListener("click", function () { select(id); }); nav.appendChild(b);
    });
    $("cx-active-space").textContent = current.name;
    $("cx-close-space").disabled = openSpaces.length < 2;
  }

  function terminalLine(message) {
    var log = $("cx-terminal-output"); if (!log) return;
    log.appendChild(el("pre", "cx-terminal-line", message));
    while (log.children.length > 60) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  function terminalCommand(raw) {
    // No unknown input is echoed or retained; credentials never enter command history.
    if (/\b(?:seed|secret|private|bearer|password|api[_ -]?key)\b|\bs[1-9A-HJ-NP-Za-km-z]{20,}\b|\b(?:sk_|nsh_(?:live|test)_)[A-Za-z0-9_-]+/i.test(raw)) {
      terminalLine("Credential-like input rejected. Use public ledger inputs only."); return;
    }
    var parts = raw.trim().split(/\s+/), command = parts.shift().toLowerCase();
    var arg = parts.join(" ");
    if (command === "help") terminalLine("tools · open <id> · fields · set <field> <public value> · example · run · report · gui · clear\nCommands use the same read-only instruments and limits as the GUI. This is not a system shell.");
    else if (command === "tools") terminalLine(TOOLS.map(function (t) { return t.id + " — " + t.name; }).join("\n"));
    else if (command === "open") {
      if (!TOOLS.some(function (t) { return t.id === arg; })) { terminalLine("Unknown instrument. Use tools for supported IDs."); return; }
      select(arg, { openWindow: false }); terminalLine("Opened " + (arg === "noshx" ? "NOSH-X" : current.name) + ".");
    } else if (command === "gui") window.NoshashiDesktop.open("tools");
    else if (command === "clear") $("cx-terminal-output").textContent = "";
    else if (["fields", "set", "example", "run", "report"].indexOf(command) >= 0) {
      if (current.custom) { terminalLine("This instrument uses its graphical workspace. Enter gui."); return; }
      if (command === "fields") terminalLine(current.fields.map(function (f) { return f.k + " — " + f.label; }).join("\n"));
      if (command === "set") {
        var field = parts.shift(), value = parts.join(" ");
        if (!current.fields.some(function (f) { return f.k === field; }) || !value) { terminalLine("Use set <supported field> <public value>. List fields first."); return; }
        $("cx-f-" + field).value = value; terminalLine("Public field updated: " + field);
      }
      if (command === "example") { example(); terminalLine("Existing public example loaded. No request sent."); }
      if (command === "run") { run(); terminalLine($("cx-status").textContent); }
      if (command === "report") {
        var result = (workspaceState[current.id] || {}).result;
        var json = result ? JSON.stringify(result.body, null, 2) : "No response recorded in this browser session. Run an instrument first.";
        terminalLine(json.length > 12000 ? json.slice(0, 12000) + "\n[Display truncated. Full response in GUI.]" : json);
      }
    } else terminalLine("Unsupported command. Enter help. No system command was executed.");
  }

  function initWorkstation() {
    $("cx-terminal-form").addEventListener("submit", function (e) {
      e.preventDefault(); var input = $("cx-terminal-input"), raw = input.value; input.value = "";
      if (raw.trim()) terminalCommand(raw);
    });
    $("cx-terminal-help").addEventListener("click", function () { terminalCommand("help"); });
    $("cx-close-space").addEventListener("click", function () {
      if (openSpaces.length < 2) return;
      var closing = current.id;
      select(openSpaces.filter(function (id) { return id !== closing; })[0], { openWindow: false });
      openSpaces = openSpaces.filter(function (id) { return id !== closing; });
      delete workspaceState[closing]; renderSpaces();
      $("cx-open-spaces").querySelector('[aria-current="true"]').focus();
    });
    terminalLine("NOSHASHI / read-only workstation\nEnter help to explore supported commands. Never enter credentials.");
    renderNoshx($("desk-chat"));
    document.querySelectorAll("[data-desk-tool]").forEach(function (button) {
      button.addEventListener("click", function () {
        select(button.dataset.deskTool);
        $("cx-example").focus({ preventScroll: true });
      });
    });
  }

  function setupSandboxBilling() {
    var box = $("cx-sandbox-billing"), plan = $("cx-sandbox-plan"), buy = $("cx-sandbox-buy");
    var claim = $("cx-sandbox-claim"), status = $("cx-sandbox-status"), endpoint = "/api/create-checkout-session";
    var authBox=$("cx-sandbox-auth"), tokenInput=$("cx-sandbox-token"), unlock=$("cx-sandbox-unlock"), authStatus=$("cx-sandbox-auth-status");
    var operatorToken="", query=new URLSearchParams(location.search);
    var storageKey = "nsh-cx-rippling-test-checkout";
    var returned = query.get("checkout") === "submitted" &&
      new URLSearchParams(location.hash.slice(1)).get("claim");
    var session = null, testId = /^cs_test_[A-Za-z0-9]{15,160}$/;
    if (!location.hostname.endsWith(".vercel.app") || !(query.get("sandbox")==="operator" || returned)) return;
    if (returned) history.replaceState(null, "", location.pathname + "?sandbox=operator#rippling-batch");
    try {
      if (testId.test(returned || "")) sessionStorage.setItem(storageKey, returned);
      var stored = sessionStorage.getItem(storageKey);
      if (testId.test(stored || "")) session = stored;
    } catch (error) { if (testId.test(returned || "")) session = returned; }
    function visible(node, show) { node.hidden = !show; node.style.display = show ? "" : "none"; }
    function authHeaders(extra){return Object.assign({Accept:"application/json",Authorization:"Bearer "+operatorToken}, extra||{});}
    async function post(body) {
      var response = await fetch(endpoint, { method: "POST", headers: authHeaders({"Content-Type":"application/json"}),
        cache:"no-store", redirect:"error", body:JSON.stringify(Object.assign({}, body, {from:"console",sandbox:true})) });
      var result = await response.json();
      if (!response.ok) throw new Error("Test checkout unavailable");
      return result;
    }
    visible(authBox,true);
    unlock.addEventListener("click",async function(){
      operatorToken=tokenInput.value.trim();tokenInput.value="";
      if(!/^[A-Za-z0-9_-]{43,128}$/.test(operatorToken)){operatorToken="";authStatus.textContent="Owner authorization is required.";return;}
      unlock.disabled=true;
      try {
        var response=await fetch(endpoint+"?product=rippling-api&from=console",{headers:authHeaders(),cache:"no-store",redirect:"error"});
        var mode=response.ok?await response.json():{};
        if(mode.cardCheckout!==false||mode.sandboxCheckout!==true||!Array.isArray(mode.plans)||!mode.plans.length)throw new Error();
        mode.plans.forEach(function(item){var option=el("option",null,item.label+" · $"+num(item.monthlyUsd)+"/month (test)");option.value=item.id;plan.appendChild(option);});
        visible(authBox,false);visible(box,true);visible(claim,Boolean(session));
      }catch(error){operatorToken="";authStatus.textContent="Owner test access could not be authorized.";unlock.disabled=false;}
    });
    buy.addEventListener("click", async function(){
      if(!operatorToken)return;
      buy.disabled=true;
      try {
        var result=await post({product:"rippling-api",plan:plan.value});
        var url=new URL(result.url);
        if(url.origin!=="https://checkout.stripe.com"||url.username||url.password)throw new Error();
        operatorToken="";location.assign(url.href);
      }catch(error){status.textContent="Test checkout could not start. No payment is confirmed.";buy.disabled=false;}
    });
    claim.addEventListener("click",async function(){
      if(!operatorToken||!testId.test(session||""))return;
      claim.disabled=true;
      try {
        var result=await post({product:"rippling-key-claim",sessionId:session});
        if(typeof result.key!=="string"||!/^nsh_rip_sub_sub_[A-Za-z0-9]+\.[A-Za-z0-9_-]{43}$/.test(result.key))throw new Error();
        $("cx-key").value=result.key;
        $("cx-key").dispatchEvent(new Event("input"));
        session=null;operatorToken="";
        try{sessionStorage.removeItem(storageKey);}catch(error){}
        visible(claim,false);buy.disabled=true;
        status.textContent="Owner sandbox payment confirmed by Stripe. Test key connected to this preview only.";
        select("rippling-batch");
      }catch(error){status.textContent="Sandbox payment could not be confirmed. No key was connected.";}
      finally{claim.disabled=false;}
    });
  }

  function init() {
    var nav = $("cx-nav"), group = null;
    TOOLS.forEach(function (t) {
      if (t.group !== group) { group = t.group; nav.appendChild(el("p", "cx-group", group)); }
      var b = el("button", "cx-tool"); b.type = "button"; b.setAttribute("data-cx-tool", t.id);
      b.appendChild(el("span", "cx-tool-q", t.q));
      b.appendChild(el("span", "cx-tool-p", t.name + " · " + t.plan));
      b.addEventListener("click", function () { select(t.id); $("cx-main").scrollIntoView({ behavior: "smooth", block: "start" }); });
      nav.appendChild(b);
    });
    $("cx-form").addEventListener("submit", run);
    $("cx-example").addEventListener("click", example);
    $("cx-copy").addEventListener("click", function () { try { navigator.clipboard.writeText($("cx-curl").textContent); say("curl command copied.", ""); } catch (e) {} });
    var key = $("cx-key");
    try { key.value = sessionStorage.getItem("nsh-rip-key") || ""; } catch (e) {}
    key.addEventListener("input", function () { try { sessionStorage.setItem("nsh-rip-key", keyValue()); } catch (e) {} });
    $("cx-forget").addEventListener("click", function () { key.value = ""; try { sessionStorage.removeItem("nsh-rip-key"); } catch (e) {} say("Key removed from this tab.", ""); });
    $("cx-explain-btn").addEventListener("click", explainLast);
    // Collapsible sidebar, remembered per browser.
    var app = document.querySelector(".cx"), fold = $("cx-fold");
    function setFold(on) { app.toggleAttribute("data-collapsed", on); fold.setAttribute("aria-expanded", on ? "false" : "true"); fold.textContent = on ? "Show workspaces" : "Hide workspaces"; try { localStorage.setItem("nsh-cx-fold", on ? "1" : "0"); } catch (e) {} }
    // Keep the investigation visible on a first phone visit; honor saved choices.
    var folded = window.matchMedia("(max-width: 860px)").matches;
    try { var savedFold = localStorage.getItem("nsh-cx-fold"); if (savedFold !== null) folded = savedFold === "1"; } catch (e) {}
    setFold(folded); fold.addEventListener("click", function () { setFold(!app.hasAttribute("data-collapsed")); });
    // Command palette.
    $("cx-palette-open").addEventListener("click", openPalette);
    $("cx-palette-q").addEventListener("input", filterPalette);
    $("cx-palette-q").addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); movePalette(e.key === "ArrowDown" ? 1 : -1); }
      if (e.key === "Enter") { e.preventDefault(); var a = document.querySelector('.cx-pal-item[data-active="true"]'); if (a) a.click(); }
      // A search field spends the first Escape clearing itself; close straight away instead, as the homepage finder does.
      if (e.key === "Escape") { e.preventDefault(); $("cx-palette").close(); }
    });
    document.addEventListener("keydown", function (e) { if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) { e.preventDefault(); openPalette(); } });
    // Live ledger.
    connectLedger(0); setInterval(ledgerText, 1000);
    window.addEventListener("pagehide", function () { if (ledgerSocket) { var s2 = ledgerSocket; ledgerSocket = null; try { s2.close(); } catch (e) {} } });
    setupSandboxBilling();
    initWorkstation();
    select("", { openWindow: false, updateHash: false });
    function selectDeepLink() {
      var id = location.hash.slice(1);
      if (TOOLS.some(function (t) { return t.id === id; })) select(id, { updateHash: false });
    }
    selectDeepLink();
    window.NoshashiDesktop.ready();
    window.addEventListener("hashchange", selectDeepLink);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
