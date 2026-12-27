import { readFileSync } from "node:fs";
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";

import handler from "../api/subscribe.js";

/**
 * The product-update list: /api/subscribe.
 *
 * The anon key is public, so the database must not let it add anyone: the
 * subscribe functions are service-role only and this endpoint, with its
 * rate limit, is the only way in. The Supabase list is double opt-in: a
 * request is stored unconfirmed, a link is emailed, and only the button
 * behind that link confirms. Leaving needs only the emailed token.
 */

const SECRET = "sb_secret_test_only";
const PUBLISHABLE = "sb_publishable_5Kk09a9QEwX1iALqmX-w8g_2fLY7tHO";
const TOKEN = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";

let calls;
let replies;
let ip = 0;

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    send(payload) { this.body = payload; return this; },
  };
}

async function call(req, { sameClient = false } = {}) {
  // A fresh client address per call keeps the rate limiter out of the way.
  if (!sameClient) ip += 1;
  const full = { headers: { host: "example.test", "x-forwarded-for": `10.1.0.${ip}` }, ...req };
  const res = mockRes();
  await handler(full, res);
  return res;
}

const subscribe = (extra = {}, opts) =>
  call({ method: "POST", body: { email: "reader@example.com", elapsed: 20_000, source: "inline:/", ...extra } }, opts);

const rpc = (name) => calls.filter((c) => c.url.endsWith(`/rest/v1/rpc/${name}`));
const resend = () => calls.filter((c) => c.url.startsWith("https://api.resend.com/"));

beforeEach(() => {
  calls = [];
  replies = {
    noshashi_subscribe: () => new Response(JSON.stringify(TOKEN), { status: 200 }),
    noshashi_confirm_subscription: () => new Response("true", { status: 200 }),
    noshashi_unsubscribe: () => new Response("true", { status: 200 }),
    emails: () => new Response(JSON.stringify({ id: "email_1" }), { status: 200 }),
  };
  vi.stubEnv("RESEND_API_KEY", "re_test_only");
  vi.stubEnv("NOSHASHI_UPDATE_OPT_IN_ENABLED", "true");
  vi.stubEnv("RESEND_AUDIENCE_ID", "");
  vi.stubEnv("SUPABASE_SECRET_KEY", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SECRET);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url: String(url), headers: init.headers || {}, body });
    const name = String(url).split("/").pop();
    return (replies[name] || (() => new Response("{}", { status: 200 })))();
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("subscribe (Supabase list, double opt-in)", () => {
  it("refuses before any writes or email when opt-in is disabled", async () => {
    vi.stubEnv("NOSHASHI_UPDATE_OPT_IN_ENABLED", "");
    vi.stubEnv("RESEND_AUDIENCE_ID", "legacy-audience");
    expect((await subscribe()).statusCode).toBe(503);
    expect(calls).toHaveLength(0);
    const confirmation = await call({ method: "POST", body: { confirm: TOKEN } });
    expect(confirmation.statusCode).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it("never adds someone directly to a legacy Resend audience", async () => {
    vi.stubEnv("RESEND_AUDIENCE_ID", "legacy-audience");
    expect((await subscribe()).statusCode).toBe(200);
    expect(rpc("noshashi_subscribe")).toHaveLength(1);
    expect(resend()).toHaveLength(1);
    expect(resend()[0].url).toBe("https://api.resend.com/emails");
  });

  it("stores the request with the service-role key, never the publishable one", async () => {
    const res = await subscribe();
    expect(res.statusCode).toBe(200);
    const [add] = rpc("noshashi_subscribe");
    expect(add.body).toEqual({ p_email: "reader@example.com", p_source: "inline:/" });
    expect(add.headers.apikey).toBe(SECRET);
    expect(add.headers.Authorization).toBe(`Bearer ${SECRET}`);
    expect(JSON.stringify(calls)).not.toContain(PUBLISHABLE);
  });

  it("emails a confirmation link, not a welcome, and says to confirm", async () => {
    const res = await subscribe();
    const [mail] = resend();
    expect(mail.url).toBe("https://api.resend.com/emails");
    expect(mail.body.to).toEqual(["reader@example.com"]);
    expect(mail.body.subject).toMatch(/confirm/i);
    expect(mail.body.html).toContain(`https://www.noshashi.app/api/subscribe?confirm=${TOKEN}`);
    expect(mail.body.html).not.toContain("unsubscribe=");
    expect(res.body.message).toMatch(/confirm/i);
    expect(rpc("noshashi_confirm_subscription")).toHaveLength(0);
  });

  it("gives an address already on the list (no token) the same answer and no email", async () => {
    const fresh = await subscribe();
    replies.noshashi_subscribe = () => new Response("null", { status: 200 });
    calls = [];
    const again = await subscribe();
    expect(again.statusCode).toBe(200);
    expect(again.body).toEqual(fresh.body);
    expect(resend()).toHaveLength(0);
  });

  it("accepts SUPABASE_SECRET_KEY as the server key", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_other");
    await subscribe();
    expect(rpc("noshashi_subscribe")[0].headers.apikey).toBe("sb_secret_other");
  });

  it("refuses without the server key instead of falling back to the public one", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const res = await subscribe();
    expect(res.statusCode).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it("refuses without a mail key: an unconfirmable request is not stored", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const res = await subscribe();
    expect(res.statusCode).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it("reports a confirmation email that did not send", async () => {
    replies.emails = () => new Response("{}", { status: 500 });
    const res = await subscribe();
    expect(res.statusCode).toBe(502);
    expect(res.body.error).toMatch(/confirmation email/i);
  });

  it("keeps the rate limit: the sixth attempt from one client is refused before the database", async () => {
    ip += 1;
    for (let i = 0; i < 5; i += 1) expect((await subscribe({}, { sameClient: true })).statusCode).toBe(200);
    calls = [];
    const res = await subscribe({}, { sameClient: true });
    expect(res.statusCode).toBe(429);
    expect(res.headers["retry-after"]).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it("keeps the silent bot gates and the address check", async () => {
    expect((await subscribe({ company_website: "spam.example" })).statusCode).toBe(200);
    expect((await subscribe({ elapsed: 300 })).statusCode).toBe(200);
    expect(calls).toHaveLength(0);
    expect((await subscribe({ email: "not-an-address" })).statusCode).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

describe("confirming", () => {
  it("the emailed link only shows a button: a link scanner's GET confirms nothing", async () => {
    const res = await call({ method: "GET", url: `/api/subscribe?confirm=${TOKEN}`, query: { confirm: TOKEN } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<form method="post" action="/api/subscribe">');
    expect(res.body).toContain(`name="confirm" value="${TOKEN}"`);
    expect(calls).toHaveLength(0);
  });

  it("the button confirms with the service-role key (form-encoded or parsed body)", async () => {
    for (const body of [`confirm=${TOKEN}`, { confirm: TOKEN }]) {
      calls = [];
      const res = await call({ method: "POST", body });
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain("You're subscribed");
      const [done] = rpc("noshashi_confirm_subscription");
      expect(done.body).toEqual({ p_token: TOKEN });
      expect(done.headers.apikey).toBe(SECRET);
      expect(rpc("noshashi_subscribe")).toHaveLength(0);
    }
  });

  it("says when a link is used or expired", async () => {
    replies.noshashi_confirm_subscription = () => new Response("false", { status: 200 });
    const res = await call({ method: "POST", body: { confirm: TOKEN } });
    expect(res.statusCode).toBe(410);
    expect(res.body).toContain("expired");
  });

  it("rejects a malformed token without calling the database", async () => {
    const get = await call({ method: "GET", url: "/api/subscribe?confirm=nope", query: { confirm: "nope" } });
    const post = await call({ method: "POST", body: { confirm: "x'); drop table" } });
    expect(get.statusCode).toBe(400);
    expect(post.statusCode).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

describe("unsubscribing", () => {
  it("still works with the publishable key alone", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const res = await call({ method: "GET", url: `/api/subscribe?unsubscribe=${TOKEN}`, query: { unsubscribe: TOKEN } });
    expect(res.statusCode).toBe(200);
    const [leave] = rpc("noshashi_unsubscribe");
    expect(leave.body).toEqual({ p_token: TOKEN });
    expect(leave.headers.apikey).toBe(PUBLISHABLE);
  });
});

describe("the update-list migrations", () => {
  const fix = readFileSync("supabase/migrations/20261221120000_update_list_double_opt_in.sql", "utf8");

  it("takes subscribe away from anon and authenticated and gives it to service_role", () => {
    expect(fix).toMatch(/revoke all on function public\.noshashi_subscribe\(text, text\) from public, anon, authenticated;/);
    expect(fix).toMatch(/grant execute on function public\.noshashi_subscribe\(text, text\) to service_role;/);
    expect(fix).not.toMatch(/grant execute on function public\.noshashi_(subscribe|confirm_subscription|update_recipients)\([^)]*\) to (anon|authenticated)/);
  });

  it("leaves unsubscribe callable by anon", () => {
    expect(fix).toMatch(/grant execute on function public\.noshashi_unsubscribe\(uuid\) to anon;/);
  });

  it("only ever lists confirmed, not-unsubscribed rows", () => {
    const recipients = fix.slice(fix.indexOf("function public.noshashi_update_recipients"));
    expect(recipients).toMatch(/s\.confirmed_at is not null\s+and s\.unsubscribed_at is null/);
  });

  it("re-subscribing does not clear unsubscribed_at: only confirming does", () => {
    const sub = fix.slice(fix.indexOf("function public.noshashi_subscribe"), fix.indexOf("function public.noshashi_confirm_subscription"));
    expect(sub).not.toMatch(/unsubscribed_at\s*=\s*null/);
    expect(sub).toMatch(/confirmed_at = null/);
  });
});
