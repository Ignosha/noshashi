import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { updateEmail } from "../api/_lib/email.js";
import { BATCH, personalEmails, sendBatches, supabaseRecipients } from "../scripts/send-update.mjs";

/**
 * Who an update goes to, on the Supabase list.
 *
 * Only addresses that confirmed and have not unsubscribed. The database
 * function filters; the script filters again, so a wrong function cannot
 * widen the send. Each email goes to one address with its own unsubscribe
 * link, so no recipient sees another's address.
 */

const KEY = "sb_secret_test_only";
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = (n, extra = {}) => ({
  id: uuid(n),
  email: `r${n}@example.com`,
  token: uuid(1000 + n),
  confirmed_at: "2026-12-01T00:00:00Z",
  unsubscribed_at: null,
  ...extra,
});

function listServer(pages) {
  const seen = [];
  const fetchImpl = vi.fn(async (url, init) => {
    seen.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(pages[seen.length - 1] ?? []), { status: 200 });
  });
  return { fetchImpl, seen };
}

describe("supabaseRecipients", () => {
  it("reads the list through the service-role-only function, a page at a time", async () => {
    const { fetchImpl, seen } = listServer([[row(1), row(2)], [row(3)]]);
    const out = await supabaseRecipients({ url: "https://db.example", key: KEY, fetchImpl, pageSize: 2 });
    expect(out.map((r) => r.email)).toEqual(["r1@example.com", "r2@example.com", "r3@example.com"]);
    expect(seen[0].url).toBe("https://db.example/rest/v1/rpc/noshashi_update_recipients");
    expect(seen[0].headers.apikey).toBe(KEY);
    expect(seen[0].body).toEqual({ p_after: null, p_limit: 2 });
    expect(seen[1].body).toEqual({ p_after: uuid(2), p_limit: 2 });
    expect(seen).toHaveLength(2);
  });

  it("drops anything unconfirmed or unsubscribed, even if the database returned it", async () => {
    const { fetchImpl } = listServer([[
      row(1),
      row(2, { confirmed_at: null }),
      row(3, { unsubscribed_at: "2026-12-02T00:00:00Z" }),
      row(4, { token: null }),
    ]]);
    const out = await supabaseRecipients({ url: "https://db.example", key: KEY, fetchImpl, pageSize: 10 });
    expect(out).toEqual([{ email: "r1@example.com", token: uuid(1001) }]);
  });

  it("will not read the list without the server key, and stops on an error", async () => {
    await expect(supabaseRecipients({ url: "https://db.example", key: "", fetchImpl: vi.fn() })).rejects.toThrow(/SERVICE_ROLE/);
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 401 }));
    await expect(supabaseRecipients({ url: "https://db.example", key: KEY, fetchImpl })).rejects.toThrow(/401/);
  });
});

describe("personalEmails and sendBatches", () => {
  const render = (unsubscribeUrl) =>
    updateEmail({ entries: [], headline: "v1.0.28 is out", intro: "Intro.", unsubscribeUrl });

  it("addresses each email to one recipient with their own unsubscribe link", () => {
    const emails = personalEmails([{ email: "a@example.com", token: uuid(7) }, { email: "b@example.com", token: uuid(8) }], render, "NOSHASHI <noreply@noshashi.app>");
    expect(emails.map((e) => e.to)).toEqual([["a@example.com"], ["b@example.com"]]);
    const link = `https://www.noshashi.app/api/subscribe?unsubscribe=${uuid(7)}`;
    expect(emails[0].headers["List-Unsubscribe"]).toBe(`<${link}>`);
    expect(emails[0].html).toContain(link);
    expect(emails[0].html).not.toContain(uuid(8));
    expect(emails[0].html).not.toContain("b@example.com");
  });

  it("sends in batches of at most 100 and stops at the first failure", async () => {
    const emails = Array.from({ length: 250 }, (_, i) => ({ to: [`r${i}@example.com`] }));
    const sizes = [];
    const ok = vi.fn(async (url, init) => { sizes.push(JSON.parse(init.body).length); return new Response("{}", { status: 200 }); });
    expect(await sendBatches(emails, { key: "re_test", fetchImpl: ok, pause: 0 })).toBe(250);
    expect(sizes).toEqual([BATCH, BATCH, 50]);
    expect(ok.mock.calls[0][0]).toBe("https://api.resend.com/emails/batch");

    let n = 0;
    const second = vi.fn(async () => new Response("{}", { status: (n += 1) === 2 ? 429 : 200 }));
    await expect(sendBatches(emails, { key: "re_test", fetchImpl: second, pause: 0 })).rejects.toMatchObject({ sent: 100 });
    expect(second).toHaveBeenCalledTimes(2);
  });
});


it("the push workflow renders only and cannot load mail or database credentials", () => {
  const workflow = readFileSync(".github/workflows/send-update.yml", "utf8");
  expect(workflow).not.toMatch(/secrets\.|--send\b|SUPABASE_SERVICE_ROLE_KEY|RESEND_API_KEY/);
  expect(workflow).toContain('node scripts/send-update.mjs --auto --base "$BASE"');
});
