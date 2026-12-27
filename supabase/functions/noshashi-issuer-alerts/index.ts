/**
 * noshashi-issuer-alerts — tell a holder the moment an issuer's powers change.
 *
 *   GET  /powers?issuer=r…   The issuer's current powers, read live. Public.
 *
 *   POST /subscribe          { issuer, discord_webhook }  Public, from the
 *                            /alerts/ page. Posts a receipt with the issuer's
 *                            current powers and an unsubscribe link to the
 *                            webhook, so only whoever owns the channel ever
 *                            sees it.
 *
 *   POST /wallet-subscribe   { wallet, discord_webhook }  Public. Treasury
 *                            Guard, hosted: every validated transaction a
 *                            treasury wallet signs or receives (1 XRP+ or
 *                            any token) posted to the channel. Rules in
 *                            ../_shared/walletAlerts.ts.
 *
 *   POST /unsubscribe        { token }  Public. The token is in every alert,
 *                            issuer or wallet.
 *
 *   POST /telegram           The Telegram bot's webhook. Commands:
 *                            /check r…, /watch r…, /unwatch r…, /guard r…,
 *                            /unguard r…, /list, /start.
 *                            /check reads an issuer once and replies; it
 *                            subscribes nothing, so it has no limit beyond
 *                            Telegram's own.
 *                            Auth: Telegram's X-Telegram-Bot-Api-Secret-Token
 *                            header must equal TELEGRAM_WEBHOOK_SECRET.
 *
 *   POST /discord            Discord's interactions endpoint for the /check
 *                            slash command. Auth: Discord's Ed25519
 *                            signature over timestamp + body, checked
 *                            against DISCORD_PUBLIC_KEY. Replies are
 *                            deferred, because a ledger read can outlast
 *                            Discord's three-second window, then filled in
 *                            through the interaction's own webhook.
 *                            scripts/register-discord-command.mjs registers
 *                            the command once.
 *
 *   POST /tick               Every five minutes from pg_cron
 *                            (noshashi.issuer_alerts_kick), only while a
 *                            subscription is active. Reads each watched
 *                            issuer once, compares it with the last reading,
 *                            and posts any change to every subscriber.
 *                            Auth: the random token kept in Vault.
 *
 * Issuer Watch ($19 a month, noshashi.app/watch/) adds email delivery for
 * one issuer per paid subscription, outside the free limits; those rows are
 * written by noshashi-stripe-webhook.
 *
 * Free, within limits: FREE_ISSUERS_PER_TARGET issuers per Discord channel
 * or Telegram chat. The rules for what counts as a change are in
 * ../_shared/issuerPowers.ts. Every reading is live from the public XRPL
 * servers; an issuer that could not be read is skipped this round, never
 * reported as changed.
 *
 * Secrets: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (always present),
 * TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET (only for Telegram; the
 * Discord webhook alerts work without them), DISCORD_PUBLIC_KEY and
 * DISCORD_APPLICATION_ID (only for the Discord /check command).
 *
 * Deploy: supabase functions deploy noshashi-issuer-alerts --no-verify-jwt
 */

import { createClient } from "npm:@supabase/supabase-js@2";
import {
  ADDRESS_RE,
  alertText,
  describePowers,
  diffPowers,
  DISCORD_WEBHOOK_RE,
  powersFrom,
  type Powers,
} from "../_shared/issuerPowers.ts";
import { walletAlertText, walletEvents } from "../_shared/walletAlerts.ts";
import { alertEmailHtml } from "../_shared/alertEmail.ts";
import { readValidatedWatchPages, validatedAlertAccount, validatedAlertLedger, advancingAlertLedger } from "../_shared/watchEvidence.ts";

const XRPL_HTTP = ["https://xrplcluster.com/", "https://s2.ripple.com:51234/", "https://s1.ripple.com:51234/"];
const FREE_ISSUERS_PER_TARGET = 3;
const FREE_WALLETS_PER_TARGET = 3;
const WALLETS_PER_TICK = 100;
const ISSUERS_PER_TICK = 150;
const SITE = "https://www.noshashi.app";
const ALLOWED_ORIGINS = new Set([SITE, "https://noshashi.app"]);

// deno-lint-ignore no-explicit-any
type Json = any;

function service() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).schema("noshashi");
}
type Db = NonNullable<ReturnType<typeof service>>;

/** One rippled JSON-RPC call, tried on each public server in turn. */
async function ledgerCall(method: string, params: Json): Promise<Json> {
  let last: unknown = null;
  for (const endpoint of XRPL_HTTP) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method, params: [params] }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`${new URL(endpoint).host} replied ${response.status}`);
      const result = ((await response.json()) as { result?: Json }).result ?? {};
      if (result.error === "actNotFound") return result;
      if (result.error) throw new Error(String(result.error_message ?? result.error));
      return result;
    } catch (error) {
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error("ledger unreachable");
}

async function accountInfo(issuer: string): Promise<{ info: Json; ledgerIndex: number | null } | null> {
  let last: unknown = null;
  for (const endpoint of XRPL_HTTP) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: "account_info",
          params: [{ account: issuer, ledger_index: "validated", signer_lists: true }],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`${new URL(endpoint).host} replied ${response.status}`);
      const result = ((await response.json()) as { result?: Json }).result ?? {};
      // The account does not exist: the ledger's answer, not a transport fault.
      if (result.error === "actNotFound") return null;
      if (result.error) throw new Error(String(result.error_message ?? result.error));
      return { info: result, ledgerIndex: validatedAlertAccount(result, issuer) };
    } catch (error) {
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error("ledger unreachable");
}

function cors(origin: string | null): Record<string, string> {
  return origin && ALLOWED_ORIGINS.has(origin)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", Vary: "Origin" }
    : {};
}

function json(status: number, body: Json, origin: string | null = null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...cors(origin) },
  });
}

const unsubscribeUrl = (token: string) => `${SITE}/alerts/?unsubscribe=${token}`;

// ── Delivery ─────────────────────────────────────────────────────────

/** true: delivered; false: the target is gone for good (stop sending); null: try next time. */
async function sendDiscord(webhook: string, text: string): Promise<boolean | null> {
  if (!DISCORD_WEBHOOK_RE.test(webhook)) return false;
  try {
    const response = await fetch(`${webhook}?wait=false`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // No mentions: an alert must never be a way to ping @everyone.
      body: JSON.stringify({ content: text.slice(0, 1990), allowed_mentions: { parse: [] }, username: "NOSHASHI" }),
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (response.status === 404 || response.status === 401) return false;
    return response.ok ? true : null;
  } catch {
    return null;
  }
}

async function sendTelegram(chatId: string, text: string): Promise<boolean | null> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token || !/^-?\d{1,20}$/.test(chatId)) return null;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8_000),
    });
    // 403: the bot was blocked or removed from the chat.
    if (response.status === 403 || response.status === 400) return false;
    return response.ok ? true : null;
  } catch {
    return null;
  }
}

/**
 * Issuer Watch, the paid subscription, is delivered by email through
 * Resend (RESEND_API_KEY, the same key the evidence reports use). Email
 * subscriptions are written only by noshashi-stripe-webhook for a paid
 * subscription; the public /subscribe route never accepts an address.
 */
const BILLING_NOTE = "Stopping these emails with the link above does not cancel billing. To cancel Issuer Watch, reply to this email.";

async function sendEmail(to: string, text: string): Promise<boolean | null> {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey || !/^[^@\s]{1,64}@[^@\s]{1,255}$/.test(to)) return null;
  const inbox = Deno.env.get("SUPPORT_INBOX") || "support@noshashi.app";
  const [head = "", issuerLine = ""] = text.split("\n");
  const first = `${head}: ${issuerLine.split(" ")[0]}`.slice(0, 140);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: Deno.env.get("WATCH_FROM") || "NOSHASHI Issuer Watch <reports@mail.noshashi.app>",
        to: [to],
        reply_to: inbox,
        subject: first || "Issuer Watch alert",
        text: `${text}\n\n${BILLING_NOTE}`,
        html: alertEmailHtml(text, BILLING_NOTE),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    // 422: Resend refused the address itself.
    if (response.status === 422) return false;
    return response.ok ? true : null;
  } catch {
    return null;
  }
}

const deliver = (channel: string, target: string, text: string) =>
  channel === "discord" ? sendDiscord(target, text) : channel === "email" ? sendEmail(target, text) : sendTelegram(target, text);

// ── Subscriptions ────────────────────────────────────────────────────

type SubscribeResult = { ok: true; token: string; powers: Powers; ledgerIndex: number | null } | { ok: false; status: number; error: string; message: string };

async function subscribe(db: Db, issuer: string, channel: "discord" | "telegram", target: string): Promise<SubscribeResult> {
  if (!ADDRESS_RE.test(issuer)) return { ok: false, status: 400, error: "invalid_issuer", message: "That is not an XRPL classic address. They begin with r." };

  const { count, error: countError } = await db
    .from("issuer_alert_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("channel", channel).eq("target", target).eq("active", true).neq("issuer", issuer);
  if (countError) throw countError;
  if ((count ?? 0) >= FREE_ISSUERS_PER_TARGET) {
    return { ok: false, status: 402, error: "limit_reached", message: `Free alerts cover ${FREE_ISSUERS_PER_TARGET} issuers per channel. Unwatch one, or write to institutions@noshashi.app for more.` };
  }

  const read = await accountInfo(issuer);
  if (!read) return { ok: false, status: 404, error: "issuer_not_found", message: "No account with that address exists on the ledger." };
  const powers = powersFrom(read.info);
  if (!powers) return { ok: false, status: 502, error: "unreadable", message: "The issuer could not be read. Try again shortly." };

  // The first reading is the baseline. Kept if one exists, so a new
  // subscriber does not reset what everyone else is compared against.
  const { error: stateError } = await db.from("issuer_alert_state").upsert(
    { issuer, powers, ledger_index: read.ledgerIndex, checked_at: new Date().toISOString() },
    { onConflict: "issuer", ignoreDuplicates: true },
  );
  if (stateError) throw stateError;

  const { data, error } = await db
    .from("issuer_alert_subscriptions")
    .upsert({ issuer, channel, target, active: true, failures: 0 }, { onConflict: "issuer,channel,target" })
    .select("unsubscribe_token")
    .single();
  if (error) throw error;
  return { ok: true, token: data.unsubscribe_token as string, powers, ledgerIndex: read.ledgerIndex };
}

/** One live reading for /check: nothing is stored, nothing is subscribed. */
async function checkText(issuer: string): Promise<string> {
  if (!ADDRESS_RE.test(issuer)) return "Send /check followed by an XRPL classic address. They begin with r.";
  let read;
  try {
    read = await accountInfo(issuer);
  } catch {
    return "The ledger could not be read just now. Nothing here is a pass. Try again shortly.";
  }
  if (!read) return "No account with that address exists on the ledger.";
  const powers = powersFrom(read.info);
  if (!powers) return "The issuer could not be read. Try again shortly.";
  return [
    "NOSHASHI · issuer check",
    `${issuer}${read.ledgerIndex ? ` (ledger ${read.ledgerIndex})` : ""}`,
    "",
    describePowers(powers),
    "",
    "Ledger facts, not a rating or advice.",
    `Full reading: ${SITE}/certificate/?issuer=${issuer}`,
    `Alert this chat if it changes: /watch ${issuer}`,
  ].join("\n");
}

function receiptText(issuer: string, ledgerIndex: number | null, powers: Powers, token: string): string {
  return [
    "NOSHASHI · watching issuer",
    `${issuer}${ledgerIndex ? ` (ledger ${ledgerIndex})` : ""}`,
    "",
    describePowers(powers),
    "",
    "You will get a message here the moment any of these change: freeze, clawback, signing keys, signer list, transfer fee, holding permission, domain.",
    `Full reading: ${SITE}/certificate/?issuer=${issuer}`,
    `Stop: ${unsubscribeUrl(token)}`,
  ].join("\n");
}

async function handleSubscribe(db: Db, request: Request, origin: string | null): Promise<Response> {
  let body: Json;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "invalid_json" }, origin);
  }
  const issuer = String(body?.issuer ?? "").trim();
  const webhook = String(body?.discord_webhook ?? "").trim();
  if (!DISCORD_WEBHOOK_RE.test(webhook)) {
    return json(400, { error: "invalid_webhook", message: "Paste a Discord channel webhook URL (Server Settings → Integrations → Webhooks → Copy Webhook URL)." }, origin);
  }
  const result = await subscribe(db, issuer, "discord", webhook);
  if (!result.ok) return json(result.status, { error: result.error, message: result.message }, origin);

  const sent = await sendDiscord(webhook, receiptText(issuer, result.ledgerIndex, result.powers, result.token));
  if (sent === false) {
    await db.from("issuer_alert_subscriptions").update({ active: false }).eq("unsubscribe_token", result.token);
    return json(400, { error: "webhook_rejected", message: "Discord refused that webhook. Check it was copied whole and still exists." }, origin);
  }
  // The token is not returned: it is in the Discord message, which only the
  // channel's members can read. Returning it here would let anyone who knew a
  // webhook URL mint unsubscribe links for it.
  return json(200, { ok: true, issuer, ledger_index: result.ledgerIndex, powers: result.powers, receipt_delivered: sent === true }, origin);
}

async function handleUnsubscribe(db: Db, request: Request, origin: string | null): Promise<Response> {
  let token = "";
  try {
    token = String((await request.json())?.token ?? "");
  } catch { /* fall through to the shape check */ }
  if (!/^[0-9a-f]{48}$/.test(token)) return json(400, { error: "invalid_token" }, origin);
  const { data, error } = await db.from("issuer_alert_subscriptions").update({ active: false }).eq("unsubscribe_token", token).select("issuer");
  if (error) throw error;
  if (data?.length) return json(200, { ok: true, issuer: data[0].issuer }, origin);
  const { data: wallets, error: walletError } = await db.from("wallet_alert_subscriptions").update({ active: false }).eq("unsubscribe_token", token).select("wallet");
  if (walletError) throw walletError;
  if (!wallets?.length) return json(404, { error: "not_found", message: "That link is not valid, or was already used." }, origin);
  // `issuer` kept for the existing /alerts/ page, which shows it as the address.
  return json(200, { ok: true, issuer: wallets[0].wallet, wallet: wallets[0].wallet }, origin);
}

async function handleTelegram(db: Db, request: Request): Promise<Response> {
  const secret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET");
  if (!secret || request.headers.get("x-telegram-bot-api-secret-token") !== secret) return json(401, { error: "unauthorized" });
  const update: Json = await request.json().catch(() => null);
  const message = update?.message ?? update?.channel_post;
  const chatId = message?.chat?.id !== undefined ? String(message.chat.id) : "";
  const text = String(message?.text ?? "").trim();
  if (!chatId || !text.startsWith("/")) return json(200, { ok: true });

  const [command, argument = ""] = text.split(/\s+/, 2);
  const name = command.split("@")[0].toLowerCase();
  const reply = (body: string) => sendTelegram(chatId, body);

  if (name === "/check") {
    await reply(await checkText(argument));
  } else if (name === "/watch") {
    const result = await subscribe(db, argument, "telegram", chatId);
    await reply(result.ok ? receiptText(argument, result.ledgerIndex, result.powers, result.token) : result.message);
  } else if (name === "/unwatch") {
    const { data, error } = await db.from("issuer_alert_subscriptions").update({ active: false })
      .eq("channel", "telegram").eq("target", chatId).eq("issuer", argument).eq("active", true).select("id");
    if (error) throw error;
    await reply(data?.length ? `Stopped watching ${argument}.` : `This chat was not watching ${argument}.`);
  } else if (name === "/guard") {
    const result = await subscribeWallet(db, argument, "telegram", chatId);
    await reply(result.ok ? walletReceiptText(argument, result.ledgerIndex, result.token) : result.message);
  } else if (name === "/unguard") {
    const { data, error } = await db.from("wallet_alert_subscriptions").update({ active: false })
      .eq("channel", "telegram").eq("target", chatId).eq("wallet", argument).eq("active", true).select("id");
    if (error) throw error;
    await reply(data?.length ? `Stopped watching wallet ${argument}.` : `This chat was not watching wallet ${argument}.`);
  } else if (name === "/list") {
    const { data, error } = await db.from("issuer_alert_subscriptions").select("issuer")
      .eq("channel", "telegram").eq("target", chatId).eq("active", true);
    if (error) throw error;
    const { data: wallets, error: walletError } = await db.from("wallet_alert_subscriptions").select("wallet")
      .eq("channel", "telegram").eq("target", chatId).eq("active", true);
    if (walletError) throw walletError;
    const parts = [
      ...(data?.length ? [`Issuers:\n${data.map((r) => r.issuer).join("\n")}`] : []),
      ...(wallets?.length ? [`Treasury wallets:\n${wallets.map((r) => r.wallet).join("\n")}`] : []),
    ];
    await reply(parts.length ? parts.join("\n\n") : "Not watching anything. Send /watch r… for an issuer or /guard r… for a treasury wallet.");
  } else {
    await reply([
      "NOSHASHI issuer alerts. Read-only: this bot never asks for keys or seeds, and never will.",
      "",
      "/check r…    what an XRPL issuer can do right now, read from the ledger",
      "/watch r…    alert this chat when an XRPL issuer's powers change",
      "/unwatch r…  stop",
      "/guard r…    alert this chat on a treasury wallet's transactions",
      "/unguard r…  stop",
      "/list        what this chat watches",
      "",
      `Free for up to ${FREE_ISSUERS_PER_TARGET} issuers and ${FREE_WALLETS_PER_TARGET} wallets per chat. ${SITE}/alerts/`,
    ].join("\n"));
  }
  return json(200, { ok: true });
}

// ── Discord /check ───────────────────────────────────────────────────

const hexBytes = (hex: string) => new Uint8Array((hex.match(/../g) ?? []).map((b) => parseInt(b, 16)));

/** Discord signs timestamp + raw body with the application's Ed25519 key. */
async function discordSignatureOk(request: Request, body: string): Promise<boolean> {
  const publicKey = Deno.env.get("DISCORD_PUBLIC_KEY") ?? "";
  const signature = request.headers.get("x-signature-ed25519") ?? "";
  const timestamp = request.headers.get("x-signature-timestamp") ?? "";
  if (!/^[0-9a-f]{64}$/i.test(publicKey) || !/^[0-9a-f]{128}$/i.test(signature) || !timestamp) return false;
  try {
    const key = await crypto.subtle.importKey("raw", hexBytes(publicKey), { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify("Ed25519", key, hexBytes(signature), new TextEncoder().encode(timestamp + body));
  } catch {
    return false;
  }
}

async function handleDiscord(request: Request): Promise<Response> {
  const body = await request.text();
  if (!(await discordSignatureOk(request, body))) return json(401, { error: "invalid request signature" });
  const interaction: Json = JSON.parse(body);
  if (interaction?.type === 1) return json(200, { type: 1 }); // PING

  const appId = Deno.env.get("DISCORD_APPLICATION_ID") ?? String(interaction?.application_id ?? "");
  const token = String(interaction?.token ?? "");
  if (interaction?.type !== 2 || interaction?.data?.name !== "check" || !/^\d{15,22}$/.test(appId) || !token) {
    return json(200, { type: 4, data: { content: "Use /check with an XRPL issuer address.", flags: 64 } });
  }
  const issuer = String((interaction.data.options ?? []).find((o: Json) => o?.name === "issuer")?.value ?? "").trim();
  const followUp = (async () => {
    const content = (await checkText(issuer)).replace(/\/watch r\S*$/m, `${SITE}/alerts/`);
    await fetch(`https://discord.com/api/v10/webhooks/${appId}/${token}/messages/@original`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: content.slice(0, 1990), allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(8_000),
    }).catch(() => undefined);
  })();
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime?.waitUntil?.(followUp);
  return json(200, { type: 5 }); // "thinking…", replaced by the follow-up
}

// ── Treasury wallets ─────────────────────────────────────────────────
//
// Treasury Guard in the desktop app watches only while the app is open.
// These are the same readings kept server-side: every five minutes each
// watched wallet's new validated transactions are read and posted to the
// subscriber's channel. Read-only, public data: a wallet address is all
// that is ever needed, and nothing here can move funds.

type WalletSubscribeResult = { ok: true; token: string; ledgerIndex: number } | { ok: false; status: number; error: string; message: string };

async function subscribeWallet(db: Db, wallet: string, channel: "discord" | "telegram", target: string): Promise<WalletSubscribeResult> {
  if (!ADDRESS_RE.test(wallet)) return { ok: false, status: 400, error: "invalid_wallet", message: "That is not an XRPL classic address. They begin with r." };
  const { count, error: countError } = await db
    .from("wallet_alert_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("channel", channel).eq("target", target).eq("active", true).neq("wallet", wallet);
  if (countError) throw countError;
  if ((count ?? 0) >= FREE_WALLETS_PER_TARGET) {
    return { ok: false, status: 402, error: "limit_reached", message: `Free treasury alerts cover ${FREE_WALLETS_PER_TARGET} wallets per channel. Unwatch one, or write to institutions@noshashi.app for more.` };
  }
  const info = await ledgerCall("account_info", { account: wallet, ledger_index: "validated" });
  if (info.error === "actNotFound") return { ok: false, status: 404, error: "wallet_not_found", message: "No account with that address exists on the ledger." };
  let ledgerIndex: number;
  try { ledgerIndex = validatedAlertAccount(info, wallet); } catch { return { ok: false, status: 502, error: "unreadable", message: "The wallet could not be read. Try again shortly." }; }

  // Alerts start from the ledger the subscription was made at. An existing
  // baseline is kept, so a new subscriber never replays or skips history
  // for anyone else watching the same wallet.
  const { error: stateError } = await db.from("wallet_alert_state").upsert(
    { wallet, last_ledger: ledgerIndex, checked_at: new Date().toISOString() },
    { onConflict: "wallet", ignoreDuplicates: true },
  );
  if (stateError) throw stateError;
  const { data, error } = await db
    .from("wallet_alert_subscriptions")
    .upsert({ wallet, channel, target, active: true, failures: 0 }, { onConflict: "wallet,channel,target" })
    .select("unsubscribe_token")
    .single();
  if (error) throw error;
  return { ok: true, token: data.unsubscribe_token as string, ledgerIndex };
}

function walletReceiptText(wallet: string, ledgerIndex: number, token: string): string {
  return [
    "NOSHASHI · watching treasury wallet",
    `${wallet} (from ledger ${ledgerIndex})`,
    "",
    "You will get a message here within five minutes of any validated transaction this wallet signs (payments out, offers, trust lines, settings, signing keys), anything done to it (freeze, clawback), and incoming payments of 1 XRP or more or any token.",
    "Read-only: NOSHASHI never needs keys or seeds for this, and never asks for them.",
    `Treasury report: ${SITE}/treasury/?wallets=${wallet}`,
    `Stop: ${unsubscribeUrl(token)}`,
  ].join("\n");
}

async function handleWalletSubscribe(db: Db, request: Request, origin: string | null): Promise<Response> {
  let body: Json;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "invalid_json" }, origin);
  }
  const wallet = String(body?.wallet ?? "").trim();
  const webhook = String(body?.discord_webhook ?? "").trim();
  if (!DISCORD_WEBHOOK_RE.test(webhook)) {
    return json(400, { error: "invalid_webhook", message: "Paste a Discord channel webhook URL (Server Settings → Integrations → Webhooks → Copy Webhook URL)." }, origin);
  }
  const result = await subscribeWallet(db, wallet, "discord", webhook);
  if (!result.ok) return json(result.status, { error: result.error, message: result.message }, origin);
  const sent = await sendDiscord(webhook, walletReceiptText(wallet, result.ledgerIndex, result.token));
  if (sent === false) {
    await db.from("wallet_alert_subscriptions").update({ active: false }).eq("unsubscribe_token", result.token);
    return json(400, { error: "webhook_rejected", message: "Discord refused that webhook. Check it was copied whole and still exists." }, origin);
  }
  return json(200, { ok: true, wallet, ledger_index: result.ledgerIndex, receipt_delivered: sent === true }, origin);
}

async function walletTick(db: Db): Promise<Json> {
  const { data: subs, error } = await db.from("wallet_alert_subscriptions")
    .select("id, wallet, channel, target, unsubscribe_token, failures").eq("active", true);
  if (error) throw error;
  const byWallet = new Map<string, Json[]>();
  for (const s of subs ?? []) byWallet.set(s.wallet, [...(byWallet.get(s.wallet) ?? []), s]);
  if (!byWallet.size) return { wallets: 0 };

  const { data: states, error: stateError } = await db.from("wallet_alert_state")
    .select("wallet, last_ledger, checked_at").in("wallet", [...byWallet.keys()]);
  if (stateError) throw stateError;
  const stateOf = new Map((states ?? []).map((s) => [s.wallet, s]));
  const order = [...byWallet.keys()]
    .sort((a, b) => String(stateOf.get(a)?.checked_at ?? "").localeCompare(String(stateOf.get(b)?.checked_at ?? "")))
    .slice(0, WALLETS_PER_TICK);

  let read = 0, active = 0, sent = 0, unreadable = 0;
  for (const wallet of order) {
    const from = Number(stateOf.get(wallet)?.last_ledger ?? 0);
    if (!from) { unreadable += 1; continue; }
    // Pin the upper bound and traverse only complete ledgers. In contrast
    // to the old single-page cursor, an incomplete/misbound range cannot
    // advance the cursor or deliver a fabricated empty result.
    let reviewed;
    try {
      const latest = validatedAlertLedger(await ledgerCall("ledger", { ledger_index: "validated", transactions: false, expand: false }));
      if (latest < from || !Number.isSafeInteger(from) || from < 1) throw new Error("Invalid wallet alert cursor");
      if (latest === from) { read += 1; await db.from("wallet_alert_state").update({ checked_at: new Date().toISOString() }).eq("wallet", wallet); continue; }
      reviewed = await readValidatedWatchPages({ address: wallet, from: from + 1, to: latest,
        fetchPage: marker => ledgerCall("account_tx", {
          account: wallet, ledger_index_min: from + 1, ledger_index_max: latest,
          forward: true, limit: 200, api_version: 2, ...(marker != null ? { marker } : {})
        }) });
    } catch {
      unreadable += 1;
      continue;
    }
    read += 1;
    const upTo = reviewed.processedTo;
    const events = walletEvents(reviewed.rows, wallet).filter((e) => e.ledgerIndex > from && e.ledgerIndex <= upTo);

    if (events.length) {
      active += 1;
      for (const s of byWallet.get(wallet) ?? []) {
        const ok = await deliver(s.channel, s.target, walletAlertText(wallet, events, unsubscribeUrl(s.unsubscribe_token)));
        if (ok === true) {
          sent += 1;
          await db.from("wallet_alert_subscriptions").update({ last_notified_at: new Date().toISOString(), failures: 0 }).eq("id", s.id);
        } else {
          const failures = Number(s.failures ?? 0) + 1;
          await db.from("wallet_alert_subscriptions").update({ failures, active: ok === null && failures < 288 }).eq("id", s.id);
        }
      }
    }
    // Existing delivery-attempt semantics: the cursor is for ledger reads,
    // not proof of delivery to every subscriber. An acknowledged outbox
    // is a separate production gate.
    await db.from("wallet_alert_state").update({ last_ledger: upTo, checked_at: new Date().toISOString() }).eq("wallet", wallet);
  }
  return { wallets: byWallet.size, read, active, sent, unreadable };
}

// ── The tick ─────────────────────────────────────────────────────────

async function tick(db: Db): Promise<Json> {
  const { data: subs, error } = await db.from("issuer_alert_subscriptions")
    .select("id, issuer, channel, target, unsubscribe_token, failures").eq("active", true);
  if (error) throw error;

  const byIssuer = new Map<string, Json[]>();
  for (const s of subs ?? []) byIssuer.set(s.issuer, [...(byIssuer.get(s.issuer) ?? []), s]);

  // Least recently checked first, so a long list is covered in turn.
  const { data: states, error: stateError } = await db.from("issuer_alert_state")
    .select("issuer, powers, ledger_index, checked_at").in("issuer", [...byIssuer.keys()]);
  if (stateError) throw stateError;
  const stateOf = new Map((states ?? []).map((s) => [s.issuer, s]));
  const order = [...byIssuer.keys()]
    .sort((a, b) => String(stateOf.get(a)?.checked_at ?? "").localeCompare(String(stateOf.get(b)?.checked_at ?? "")))
    .slice(0, ISSUERS_PER_TICK);

  let read = 0, changed = 0, sent = 0, unreadable = 0;
  for (const issuer of order) {
    let reading;
    try {
      reading = await accountInfo(issuer);
    } catch {
      unreadable += 1;
      continue;
    }
    const after = reading ? powersFrom(reading.info) : null;
    if (!after || !reading || reading.ledgerIndex === null) { unreadable += 1; continue; }
    const previousIndex = stateOf.get(issuer)?.ledger_index;
    if (!advancingAlertLedger(previousIndex, reading.ledgerIndex)) {
      if (previousIndex !== reading.ledgerIndex) unreadable += 1;
      else await db.from("issuer_alert_state").update({ checked_at: new Date().toISOString() }).eq("issuer", issuer);
      continue;
    }
    read += 1;

    const before = (stateOf.get(issuer)?.powers ?? null) as Powers | null;
    const changes = diffPowers(before, after);
    if (changes.length) {
      changed += 1;
      for (const s of byIssuer.get(issuer) ?? []) {
        const ok = await deliver(s.channel, s.target, alertText(issuer, reading!.ledgerIndex, changes, unsubscribeUrl(s.unsubscribe_token)));
        if (ok === true) {
          sent += 1;
          await db.from("issuer_alert_subscriptions").update({ last_notified_at: new Date().toISOString(), failures: 0 }).eq("id", s.id);
        } else {
          // Gone for good, or failing for a day of ticks: stop trying.
          const failures = Number(s.failures ?? 0) + 1;
          await db.from("issuer_alert_subscriptions").update({ failures, active: ok === null && failures < 288 }).eq("id", s.id);
        }
      }
    }
    // Existing baseline/delivery-attempt semantics; not a delivery receipt.
    await db.from("issuer_alert_state").upsert({ issuer, powers: after, ledger_index: reading!.ledgerIndex, checked_at: new Date().toISOString() });
  }
  return { issuers: byIssuer.size, read, changed, sent, unreadable };
}

// ── HTTP ─────────────────────────────────────────────────────────────

Deno.serve(async (request: Request): Promise<Response> => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  try {
    const db = service();
    if (!db) return json(503, { error: "not_configured" });
    const url = new URL(request.url);
    const route = url.pathname.split("/").filter(Boolean).pop();

    if (route === "powers" && request.method === "GET") {
      const issuer = url.searchParams.get("issuer") ?? "";
      if (!ADDRESS_RE.test(issuer)) return json(400, { error: "invalid_issuer" }, origin);
      const read = await accountInfo(issuer);
      if (!read) return json(404, { error: "issuer_not_found" }, origin);
      const powers = powersFrom(read.info);
      return json(powers ? 200 : 502, { issuer, ledger_index: read.ledgerIndex, powers, summary: powers ? describePowers(powers) : null }, origin);
    }
    if (route === "subscribe" && request.method === "POST") return await handleSubscribe(db, request, origin);
    if (route === "wallet-subscribe" && request.method === "POST") return await handleWalletSubscribe(db, request, origin);
    if (route === "unsubscribe" && request.method === "POST") return await handleUnsubscribe(db, request, origin);
    if (route === "telegram" && request.method === "POST") return await handleTelegram(db, request);
    if (route === "discord" && request.method === "POST") return await handleDiscord(request);

    if (route === "tick" && request.method === "POST") {
      const auth = request.headers.get("authorization") ?? "";
      const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
      if (!/^[0-9a-f]{64}$/.test(bearer)) return json(401, { error: "unauthorized" });
      const { data, error } = await db.rpc("issuer_alerts_token_ok", { p_token: bearer });
      if (error) throw error;
      if (data !== true) return json(401, { error: "unauthorized" });
      const issuers = await tick(db);
      let wallets: Json;
      try {
        wallets = await walletTick(db);
      } catch (error) {
        wallets = { error: error instanceof Error ? error.message : String(error) };
      }
      return json(200, { ...issuers, wallets });
    }
    return json(404, { error: "not_found", routes: ["GET /powers?issuer=", "POST /subscribe", "POST /wallet-subscribe", "POST /unsubscribe", "POST /telegram", "POST /discord", "POST /tick"] }, origin);
  } catch (error) {
    console.error(JSON.stringify({ level: "error", where: "issuer-alerts", message: error instanceof Error ? error.message : String(error) }));
    return json(500, { error: "internal" }, origin);
  }
});
