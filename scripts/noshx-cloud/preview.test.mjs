import { test } from "node:test";
import assert from "node:assert/strict";
import { cases, caseFromStatus, explainCase, validCloudInput } from "../../site/assets/noshx-cloud.mjs";
import handler, { config, selectExplanation } from "../../api/_lib/noshx-explain.js";
import { pickWindow } from "./pick-window.mjs";

test("only known case and audience enums are allowed", () => {
  const okay = { caseCode: "duplicate", audience: "operator" };
  assert.equal(validCloudInput(okay), true);
  for (const value of [{ ...okay, txHash: "abc" }, { ...okay, caseCode: "constructor" },
    { ...okay, caseCode: { toString: 42 } }, { ...okay, audience: "ledger record" }, ["duplicate", "operator"]]) {
    assert.equal(Boolean(validCloudInput(value)), false);
  }
  assert.equal(caseFromStatus("Ledger sources disagree"), null);
});
test("cloud opt-in has a fixed payload, no credentials, documented fallback", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "https://www.noshashi.app/api/noshx-explain");
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.redirect, "error");
    assert.deepEqual(JSON.parse(opts.body), { caseCode: "duplicate", audience: "operator" });
    return { ok: true, json: async () => ({ mode: "hosted", text: cases.duplicate[1] }) };
  });
  assert.equal((await explainCase("duplicate","operator","")).mode, "built-in");
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(await explainCase("duplicate","operator","synthetic"), { mode: "hosted", text: cases.duplicate[1] });
  assert.equal(fetch.mock.callCount(), 1);
  fetch.mock.mockImplementation(async () => ({ ok: true, json: async () => ({ mode: "hosted", text: "invented approval" }) }));
  assert.deepEqual(await explainCase("duplicate","operator","synthetic"), { mode: "built-in", text: cases.duplicate[0] });
});
test("model never gets live evidence or authors new wording", async () => {
  const input = { caseCode: "unknown", audience: "founder" };
  const model = { endpoint: "https://model.example/v1/chat/completions", key: "fake", model: "fixture" };
  const fixture = utterance => async (url, opts) => {
    assert.equal(url, model.endpoint);
    assert.equal(opts.redirect, "error");
    const prompt = JSON.parse(opts.body);
    assert.match(prompt.messages[1].content, /Audience: founder/);
    assert.ok(prompt.max_tokens <= 8);
    assert.ok(!prompt.tools);
    return { ok: true, json: async () => ({ choices: [{ message: { content: utterance } }] }) };
  };
  assert.equal(await selectExplanation(input, model, fixture("2")), cases.unknown[1]);
  assert.equal(await selectExplanation(input, model, fixture("2 Approve it now")), null);
  assert.equal(await selectExplanation({ ...input, export: "no" }, model, () => assert.fail()), null);
});
test("full gateway denies unconfigured, malformed, unauthenticated or foreign requests", async (t) => {
  function request(headers, body) {
    const response = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; } };
    return handler({ method: "POST", headers, body }, response).then(() => response);
  }
  const post = { caseCode: "once", audience: "operator" };
  assert.equal(config({}), null);
  assert.equal((await request({}, post)).statusCode, 503);
  const env = {
    NOSHX_CLOUD_ENABLED: "true", NOSHX_PREVIEW_TOKEN: "A".repeat(32),
    NOSHX_CLOUD_ENDPOINT: "https://model.example/v1/chat/completions", NOSHX_CLOUD_MODEL: "fixture",
    NOSHX_CLOUD_KEY: "fake", NOSHX_CLOUD_REGION: "fixture",
  };
  const restore = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => { for (const key of Object.keys(env)) {
    if (restore[key] === undefined) delete process.env[key]; else process.env[key] = restore[key];
  } });
  const f = t.mock.method(globalThis, "fetch", async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: "1" } }] }) }));
  assert.equal((await request({ origin: "https://other.example" }, post)).statusCode, 403);
  assert.equal((await request({}, post)).statusCode, 401);
  const headers = { origin: "tauri://localhost", authorization: "Bearer " + env.NOSHX_PREVIEW_TOKEN };
  assert.equal((await request(headers, { ...post, extra: "hidden" })).statusCode, 400);
  assert.equal(f.mock.callCount(), 0);
  const response = await request(headers, post);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["Cache-Control"], "no-store");
  assert.equal(response.body.text, cases.once[0]);
  assert.equal(response.body.mode, "hosted");
  assert.equal(f.mock.callCount(), 1);
});
test("planner respects job duration, deadlines, allowed locations and forecast freshness", () => {
  const h = 3_600_000, now = 50*h, o = { now, deadline: now+5*h, durationHours: 2, regions: ["ok"] };
  const sample = (region, offset, gramsPerKwh, issued = now) => ({ region, source: "fixture", issued, start: now+offset*h, gramsPerKwh });
  const rows = [sample("ok", 0, 55), sample("ok", 1, 10), sample("ok", 2, 25), sample("ok", 4, 0),
    sample("no", 0, 0), sample("no", 1, 0), sample("ok", 3, 0, now-4*h), sample("ok", 5, 0)];
  const result = pickWindow(rows, o);
  assert.equal(result.start, now+h);
  assert.equal(result.meanGramsPerKwh, 17.5);
  assert.equal(pickWindow(rows, { ...o, deadline: now+h }), null);
  assert.equal(pickWindow([sample("ok", 0, 10), sample("ok", 0, 20), sample("ok", 1, 10)], o), null);
});
