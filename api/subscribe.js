/*
 * POST /api/subscribe — ask to join the product-update list.
 * GET  /api/subscribe?confirm=<token> — the confirmation page (a button).
 * POST /api/subscribe  confirm=<token> — confirm, from that page's button.
 * GET  /api/subscribe?unsubscribe=<token> — leave it.
 *
 * Two places a subscriber can be stored, in order:
 *
 *   1. A Resend Audience, when RESEND_AUDIENCE_ID is set. Resend then
 *      owns the list and its unsubscribe handling. This path adds the
 *      contact straight away and sends the welcome email; it does not
 *      have double opt-in.
 *   2. Otherwise the NOSHASHI Supabase project, with double opt-in:
 *      noshashi_subscribe records the request and returns a confirmation
 *      token, which is emailed; the address is on the list only once
 *      noshashi_confirm_subscription runs from that link. Both functions
 *      are callable with the service-role key only, which lives in this
 *      function's environment (SUPABASE_SECRET_KEY or
 *      SUPABASE_SERVICE_ROLE_KEY) and nowhere public, so this endpoint and
 *      its rate limit are the only way onto the list.
 *
 * The confirmation link opens a page with a button rather than confirming
 * on GET: mail security scanners fetch every link in a message, and a
 * GET that confirmed would let them consent on the reader's behalf.
 *
 * Unsubscribing uses noshashi_unsubscribe with the publishable key, which
 * anon may call: it needs the random token from an email, and leaving the
 * list must keep working even if the server secret is missing.
 */

import { clientKey, take } from "./_lib/rate-limit.js";
import { esc, fetchWithTimeout } from "./_lib/html.js";
import { confirmEmail, welcomeEmail } from "./_lib/email.js";
import { queryOf } from "./_lib/query.js";

const EMAIL = /^[^\s@]+@[^\s@.]+\.[^\s@]{2,}$/;
const API = "https://api.resend.com";
const SITE = "https://www.noshashi.app";
const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One answer whether the address was new, pending or already confirmed, so
// the endpoint cannot be used to learn who is on the list.
const ASKED = "Check your inbox for a link to confirm. If this address is already on the list, nothing changes.";

// Public by design: the same project URL and publishable key the desktop
// app ships (src/lib/supabase/project.ts). Used only for unsubscribe.
const supabaseUrl = () => process.env.SUPABASE_URL || "https://xiurbiwuwcfowqnpmwki.supabase.co";
const publishableKey = () => process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_5Kk09a9QEwX1iALqmX-w8g_2fLY7tHO";
// Server-only. Never falls back to the publishable key.
const serviceKey = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

function supabaseRpc(name, args, key) {
  return fetchWithTimeout(`${supabaseUrl()}/rest/v1/rpc/${name}`, {
    timeout: 10_000,
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
}

function page(res, status, title, text, extra = "") {
  res.status(status).setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>${title} · NOSHASHI</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07130d;color:#e6efe9;
font:16px/1.6 system-ui,sans-serif;padding:16px}main{max-width:440px;text-align:center}
a{color:#4C8DFF}button{font:inherit;padding:10px 22px;border:0;border-radius:2px;background:#e6efe9;
color:#07130d;cursor:pointer}</style></head><body><main><h1>${title}</h1><p>${text}</p>${extra}
<p><a href="${SITE}/">Back to noshashi.app</a></p></main></body></html>`);
}

async function unsubscribe(req, res) {
  const token = String(queryOf(req).unsubscribe || "");
  if (!TOKEN.test(token)) return page(res, 400, "Link not recognised", "This unsubscribe link is incomplete. Email support@noshashi.app and we will remove you by hand.");
  try {
    const r = await supabaseRpc("noshashi_unsubscribe", { p_token: token }, publishableKey());
    if (!r.ok) throw new Error(`rpc ${r.status}`);
    // A token that matched nothing was already used: the visitor is off
    // the list either way, so both cases say the same thing.
    return page(res, 200, "You're unsubscribed", "You will not get any more update emails from NOSHASHI.");
  } catch (error) {
    console.error("[subscribe] unsubscribe failed", error);
    return page(res, 502, "That did not go through", "Try the link again in a minute, or email support@noshashi.app.");
  }
}

/** The Supabase list: record the request and email a confirmation link. */
async function requestConfirmation(res, { email, source, key }) {
  const secret = serviceKey();
  // Without the server secret nothing can be stored, and without a mail
  // key nobody could ever confirm. Either way, say so before storing.
  if (!secret || !key) {
    console.error("[subscribe] needs SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) and RESEND_API_KEY");
    return res.status(503).json({ error: "Subscribing is unavailable right now. Try again later." });
  }
  const add = await supabaseRpc("noshashi_subscribe", { p_email: email, p_source: source }, secret);
  if (!add.ok) {
    console.error("[subscribe] supabase rejected the request", add.status);
    return res.status(502).json({ error: "That did not save. Try again, or email support@noshashi.app." });
  }
  const token = await add.json().catch(() => null);
  // No token: already confirmed, or a link went out in the last 15
  // minutes. Same answer as a new address, and no email.
  if (typeof token !== "string" || !TOKEN.test(token)) return res.status(200).json({ ok: true, message: ASKED });

  const mail = confirmEmail({ confirmUrl: `${SITE}/api/subscribe?confirm=${encodeURIComponent(token)}` });
  const sent = await fetchWithTimeout(`${API}/emails`, {
    timeout: 10_000,
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.CONTACT_FROM || "NOSHASHI <noreply@noshashi.app>",
      to: [email],
      subject: mail.subject,
      html: mail.html,
    }),
  });
  if (!sent.ok) {
    // Unlike a welcome email, this one matters: without it the address can
    // never be confirmed. The request is throttled for 15 minutes.
    console.error("[subscribe] confirmation email failed", sent.status);
    return res.status(502).json({ error: "The confirmation email did not send. Try again in 15 minutes, or email support@noshashi.app." });
  }
  return res.status(200).json({ ok: true, message: ASKED });
}

/** GET ?confirm= — a page with a button. Changes nothing. */
function confirmPage(req, res) {
  const token = String(queryOf(req).confirm || "");
  if (!TOKEN.test(token)) return page(res, 400, "Link not recognised", "This confirmation link is incomplete. Subscribe again at noshashi.app for a new one.");
  return page(res, 200, "Confirm your subscription", "One more step: confirm that you want NOSHASHI product updates at this address.",
    `<form method="post" action="/api/subscribe"><input type="hidden" name="confirm" value="${esc(token)}">
<button type="submit">Confirm subscription</button></form>`);
}

/** POST confirm=<token> — the button on that page. */
async function confirm(req, res, token) {
  const limit = take(`subscribe-confirm:${clientKey(req)}`, { limit: 20, windowMs: 10 * 60_000 });
  if (!limit.ok) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    return page(res, 429, "Too many attempts", "Try the link again in a few minutes.");
  }
  if (!TOKEN.test(token)) return page(res, 400, "Link not recognised", "This confirmation link is incomplete. Subscribe again at noshashi.app for a new one.");
  const secret = serviceKey();
  if (!secret) {
    console.error("[subscribe] confirm: no SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY");
    return page(res, 503, "That did not go through", "Confirmation is unavailable right now. Try the link again later.");
  }
  try {
    const r = await supabaseRpc("noshashi_confirm_subscription", { p_token: token }, secret);
    if (!r.ok) throw new Error(`rpc ${r.status}`);
    const done = await r.json().catch(() => null);
    if (done === true) return page(res, 200, "You're subscribed", "Thanks for confirming. Every update email has an unsubscribe link at the bottom.");
    return page(res, 410, "This link has expired", "Confirmation links work once, for 7 days. If you already confirmed, you're on the list. Otherwise subscribe again at noshashi.app for a new link.");
  } catch (error) {
    console.error("[subscribe] confirm failed", error);
    return page(res, 502, "That did not go through", "Try the link again in a minute, or email support@noshashi.app.");
  }
}

function parseBody(raw) {
  let body = raw;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = Object.fromEntries(new URLSearchParams(body)); }
  }
  return body && typeof body === "object" ? body : {};
}

export default async function handler(req, res) {
  if (req.method === "GET" && queryOf(req).unsubscribe !== undefined) return unsubscribe(req, res);
  if (req.method === "GET" && queryOf(req).confirm !== undefined) return confirmPage(req, res);
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store");

  const body = parseBody(req.body);
  if (body.confirm !== undefined) return confirm(req, res, String(body.confirm));

  const limit = take(`subscribe:${clientKey(req)}`, { limit: 5, windowMs: 10 * 60_000 });
  if (!limit.ok) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    return res.status(429).json({ error: "Too many attempts. Try again shortly." });
  }

  // Same two silent gates as the contact form.
  if (String(body.company_website || "").trim()) return res.status(200).json({ ok: true });
  if (Number(body.elapsed) >= 0 && Number(body.elapsed) < 2000) return res.status(200).json({ ok: true });

  const email = String(body.email || "").trim().slice(0, 200);
  if (!EMAIL.test(email)) {
    return res.status(400).json({ error: "That does not look like an email address." });
  }

  const key = process.env.RESEND_API_KEY;
  const audience = process.env.RESEND_AUDIENCE_ID;
  const source = String(body.source || "").slice(0, 80) || null;

  try {
    if (!(key && audience)) return await requestConfirmation(res, { email, source, key });

    const add = await fetchWithTimeout(`${API}/audiences/${encodeURIComponent(audience)}/contacts`, {
      timeout: 10_000,
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email, unsubscribed: false }),
    });
    if (!add.ok) {
      const detail = await add.json().catch(() => ({}));
      // An address already on the list is a success from the visitor's
      // side. Telling them otherwise invites a second attempt, and
      // confirming "you are already subscribed" to an arbitrary caller
      // leaks who is on the list.
      const already = add.status === 409 || /already/i.test(detail?.message || "");
      if (!already) {
        console.error("[subscribe] resend rejected the contact", add.status, detail?.message);
        return res.status(502).json({ error: "That did not save. Try again, or email support@noshashi.app." });
      }
      return res.status(200).json({ ok: true, message: "You're on the list." });
    }

    const from = process.env.CONTACT_FROM || "NOSHASHI <noreply@noshashi.app>";
    // Resend substitutes its own unsubscribe link for audience contacts.
    const welcome = welcomeEmail({ unsubscribeUrl: "{{{RESEND_UNSUBSCRIBE_URL}}}" });
    const sent = await fetchWithTimeout(`${API}/emails`, {
      timeout: 10_000,
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email], subject: welcome.subject, html: welcome.html }),
    });

    // The contact is saved either way; a failed welcome is worth logging
    // but is not worth telling the visitor they failed to subscribe.
    if (!sent.ok) console.error("[subscribe] welcome email failed", sent.status);

    return res.status(200).json({
      ok: true,
      message: sent.ok ? "Subscribed. Check your inbox." : "Subscribed.",
    });
  } catch (error) {
    console.error("[subscribe] threw", error);
    return res.status(502).json({ error: "That did not save. Try again shortly." });
  }
}
