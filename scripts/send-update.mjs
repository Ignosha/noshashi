#!/usr/bin/env node
/*
 * Send a product update to the subscriber list.
 *
 *   node scripts/send-update.mjs --headline "v0.4.0 is out" [--since 2026-09-01]
 *   node scripts/send-update.mjs --headline "..." --send        # actually sends
 *
 * Without --send it renders the email, writes it to /private/tmp and
 * prints what it would do. That default is deliberate: a broadcast
 * cannot be recalled, and the version of this script that sends by
 * default is the version that eventually sends a draft.
 *
 * The body is built from the mission log — repository notices merged
 * with the GitHub releases feed — which means an email cannot announce
 * something the site does not already say. Add the entry to
 * site/data/updates.json, deploy, then send.
 *
 * Automatic mode, for CI (.github/workflows/send-update.yml):
 *
 *   node scripts/send-update.mjs --auto --base <sha> [--send]
 *
 * sends only the entries added to site/data/updates.json since commit
 * <sha>: releases, milestones and notes. Maintenance windows and
 * incidents stay on the status page; they are not news to a subscriber
 * list. No new entry, no email.
 *
 * Two lists, chosen the same way /api/subscribe chooses where to store:
 *
 *   - RESEND_AUDIENCE_ID set: a Resend broadcast to that audience.
 *   - Otherwise the Supabase list (noshashi.update_subscribers), read with
 *     SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY through
 *     noshashi_update_recipients: confirmed addresses that have not
 *     unsubscribed, and nothing else. Each one gets its own email, with its
 *     own unsubscribe link, through Resend's batch endpoint.
 *
 * Sending needs RESEND_API_KEY and one of the two.
 */

import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { getProjectFeed } from "../api/_lib/project-feed.js";
import { updateEmail } from "../api/_lib/email.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = "https://api.resend.com";
const SITE = "https://www.noshashi.app";
const SUPABASE_URL_DEFAULT = "https://xiurbiwuwcfowqnpmwki.supabase.co";
/** Resend's batch endpoint takes at most 100 emails per call. */
export const BATCH = 100;
/** Entry kinds that become an email. */
export const NEWS_KINDS = new Set(["release", "milestone", "note"]);

/**
 * Entries in `now` that are not in `before` (matched on date and title),
 * news kinds only, newest first, shaped for updateEmail().
 */
export function newEntries(before, now) {
  const seen = new Set((Array.isArray(before) ? before : []).map((e) => `${e?.date}|${e?.title}`));
  return (Array.isArray(now) ? now : [])
    .filter((e) => e && !seen.has(`${e.date}|${e.title}`) && NEWS_KINDS.has(e.kind) && Number.isFinite(Date.parse(e.date)) && e.title)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .map((e) => ({
      kind: e.kind,
      title: String(e.title),
      body: String(e.body || ""),
      at: new Date(Date.parse(e.date)).toISOString(),
      url: typeof e.link === "string" && e.link ? (e.link.startsWith("/") ? `${SITE}${e.link}` : e.link) : "",
    }));
}

export function updatesAt(sha, cwd = ROOT) {
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) throw new Error(`--base is not a commit: ${sha}`);
  const options = { cwd, encoding: "utf8" };
  const file = "site/data/updates.json";
  // A verified commit without a mission log is a valid first publication.
  // An unreadable commit or corrupt log must stop the broadcast.
  if (!execFileSync("git", ["ls-tree", "--name-only", sha, "--", file], options).trim()) return [];
  const entries = JSON.parse(execFileSync("git", ["show", `${sha}:${file}`], options));
  if (!Array.isArray(entries)) throw new Error("Previous mission log must contain an array.");
  return entries;
}

/**
 * Every address on the Supabase list that may be emailed: confirmed, not
 * unsubscribed. The database function already filters; the same rule is
 * applied again here so a wrong function cannot widen who gets mail.
 */
export async function supabaseRecipients({ url, key, fetchImpl = fetch, pageSize = 500 }) {
  if (!key) throw new Error("SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY is required to read the list.");
  const out = [];
  let after = null;
  for (;;) {
    const r = await fetchImpl(`${url}/rest/v1/rpc/noshashi_update_recipients`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_after: after, p_limit: pageSize }),
    });
    if (!r.ok) throw new Error(`Reading the list failed: ${r.status}`);
    const rows = await r.json();
    if (!Array.isArray(rows)) throw new Error("Reading the list returned something other than rows.");
    for (const row of rows) {
      if (row && row.confirmed_at && !row.unsubscribed_at && typeof row.email === "string" && row.token) {
        out.push({ email: row.email, token: String(row.token) });
      }
    }
    if (rows.length < pageSize) return out;
    after = rows[rows.length - 1].id;
  }
}

/** One email per recipient, each addressed to that recipient alone. */
export function personalEmails(recipients, render, from) {
  return recipients.map(({ email, token }) => {
    const unsubscribeUrl = `${SITE}/api/subscribe?unsubscribe=${encodeURIComponent(token)}`;
    const mail = render(unsubscribeUrl);
    return {
      from,
      to: [email],
      subject: mail.subject,
      html: mail.html,
      headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
    };
  });
}

/** Sends `emails` through Resend's batch endpoint. Returns how many went. */
export async function sendBatches(emails, { key, fetchImpl = fetch, pause = 600 }) {
  let sent = 0;
  for (let i = 0; i < emails.length; i += BATCH) {
    const chunk = emails.slice(i, i + BATCH);
    const r = await fetchImpl(`${API}/emails/batch`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(chunk),
    });
    if (!r.ok) {
      const detail = await r.json().catch(() => ({}));
      const error = new Error(`Batch ${i / BATCH + 1} failed: ${r.status} ${detail?.message || ""}`.trim());
      error.sent = sent;
      throw error;
    }
    sent += chunk.length;
    // Resend's default rate limit is 2 requests a second.
    if (pause && i + BATCH < emails.length) await new Promise((done) => setTimeout(done, pause));
  }
  return sent;
}

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")
    ? process.argv[i + 1]
    : fallback;
}
const FLAG = (name) => process.argv.includes(`--${name}`);

async function main() {
  if (FLAG("auto")) return send(await autoMail());
  const headline = arg("headline");
  if (!headline) {
    console.error('A headline is required:  --headline "v0.4.0 is out"');
    process.exit(1);
  }
  const intro = arg("intro",
    "Everything below is in the public mission log, so this email cannot claim something the site does not.");
  const since = arg("since");

  const feed = await getProjectFeed({ limit: 30, root: ROOT });
  let entries = feed.entries;
  if (since) {
    const cutoff = Date.parse(since);
    if (!Number.isFinite(cutoff)) throw new Error(`--since is not a date: ${since}`);
    entries = entries.filter((e) => Date.parse(e.at) >= cutoff);
  }
  entries = entries.slice(0, 6);

  if (!entries.length) {
    console.error("No log entries to send. Add one to site/data/updates.json first.");
    process.exit(1);
  }

  const render = (unsubscribeUrl) => updateEmail({ entries, headline, intro, unsubscribeUrl });
  // Resend substitutes this per recipient on a broadcast.
  return send({ mail: render("{{{RESEND_UNSUBSCRIBE_URL}}}"), render, entries });
}

/** The email for the entries added since --base, or null when there are none. */
async function autoMail() {
  const base = arg("base");
  if (!base) throw new Error("--auto needs --base <sha>");
  const now = JSON.parse(await readFile(path.join(ROOT, "site", "data", "updates.json"), "utf8"));
  const entries = newEntries(updatesAt(base), now).slice(0, 6);
  if (!entries.length) return null;
  const headline = entries.length === 1 ? entries[0].title : `${entries.length} new updates`;
  const intro = "Everything below is in the public mission log, so this email cannot claim something the site does not.";
  const render = (unsubscribeUrl) => updateEmail({ entries, headline, intro, unsubscribeUrl });
  return { mail: render("{{{RESEND_UNSUBSCRIBE_URL}}}"), render, entries };
}

async function send(built) {
  if (!built) {
    console.log("No new release, milestone or note in the mission log. Nothing to send.");
    return;
  }
  const { mail, render, entries } = built;
  const preview = path.join(os.tmpdir(), "noshashi-update-preview.html");
  await writeFile(preview, mail.html, "utf8");

  console.log(`subject:  ${mail.subject}`);
  console.log(`entries:  ${entries.length}`);
  for (const e of entries) console.log(`  · ${e.at.slice(0, 10)}  ${e.kind.padEnd(11)} ${e.title}`);
  console.log(`preview:  ${preview}`);

  if (!FLAG("send")) {
    console.log("\nDRY RUN — nothing sent. Open the preview, then re-run with --send.");
    return;
  }

  const key = process.env.RESEND_API_KEY;
  const audience = process.env.RESEND_AUDIENCE_ID;
  const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !(audience || supabaseKey)) {
    console.error("\nRESEND_API_KEY and either RESEND_AUDIENCE_ID or SUPABASE_SECRET_KEY (SUPABASE_SERVICE_ROLE_KEY) must be set to send.");
    process.exit(1);
  }

  const from = process.env.CONTACT_FROM || "NOSHASHI <noreply@noshashi.app>";

  if (!audience) {
    const recipients = await supabaseRecipients({ url: process.env.SUPABASE_URL || SUPABASE_URL_DEFAULT, key: supabaseKey });
    console.log(`list:     Supabase, ${recipients.length} confirmed subscriber${recipients.length === 1 ? "" : "s"}`);
    if (!recipients.length) {
      console.log("\nNobody has confirmed yet. Nothing sent.");
      return;
    }
    try {
      const sent = await sendBatches(personalEmails(recipients, render, from), { key });
      console.log(`\nSENT — ${sent} email${sent === 1 ? "" : "s"}`);
    } catch (error) {
      console.error(`${error.message}. ${error.sent ?? 0} of ${recipients.length} were sent before it stopped; re-running sends to everyone again.`);
      process.exit(1);
    }
    return;
  }

  // Created as a broadcast, then sent as a separate call. Resend needs
  // both, and the split means a creation failure never half-sends.
  const created = await fetch(`${API}/broadcasts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ audience_id: audience, from, subject: mail.subject, html: mail.html }),
  });
  const draft = await created.json().catch(() => ({}));
  if (!created.ok || !draft?.id) {
    console.error("Broadcast could not be created:", created.status, draft?.message || draft);
    process.exit(1);
  }

  const sent = await fetch(`${API}/broadcasts/${draft.id}/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!sent.ok) {
    const detail = await sent.json().catch(() => ({}));
    console.error(`Broadcast ${draft.id} was created but NOT sent:`, sent.status, detail?.message || detail);
    console.error("It is a draft in the Resend dashboard — send or delete it there.");
    process.exit(1);
  }

  console.log(`\nSENT — broadcast ${draft.id}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("send-update failed:", error.message);
    process.exit(1);
  });
}
