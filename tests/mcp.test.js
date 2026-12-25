import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import mcp, { LEGACY, MODERN, argumentProblem, originAllowed } from "../api/_lib/routes/mcp.js";

const live = JSON.parse(readFileSync(new URL("./fixtures/openapi/live-2026-12-25.json", import.meta.url), "utf8")).responses;
const hash = live["/api/v1/payment-receipt"].transaction_hash;
const issuer = live["/api/authority"].issuer;
const replies = (status, body) => async (_req, res) => res.status(status).json(body);
const routes = {
  check_xrpl_payment: replies(200, live["/api/v1/payment-receipt"]),
  check_xrpl_issuer: replies(200, live["/api/authority"]),
};

let caller = 0;
async function send(body, { headers = {}, method = "POST", deps = { routes } } = {}) {
  const out = { headers: {}, status: 200, body: undefined };
  const res = {
    setHeader: (k, v) => { out.headers[k.toLowerCase()] = v; return res; },
    status: (code) => { out.status = code; return res; },
    json: (value) => { out.body = JSON.parse(JSON.stringify(value)); return res; },
    end: () => res,
  };
  await mcp({ method, headers: { "x-forwarded-for": `test-${(caller += 1)}`, ...headers }, body }, res, deps);
  return out;
}

const legacyCall = (method, params, options) => send({ jsonrpc: "2.0", id: 1, method, params }, options);
const meta = { "io.modelcontextprotocol/protocolVersion": MODERN, "io.modelcontextprotocol/clientCapabilities": {} };
const modernCall = (method, params = {}, { headers = {}, ...options } = {}) =>
  send({ jsonrpc: "2.0", id: 1, method, params: { _meta: meta, ...params } }, {
    headers: { "mcp-protocol-version": MODERN, "mcp-method": method, ...(params.name ? { "mcp-name": params.name } : {}), ...headers }, ...options,
  });

describe("legacy clients", () => {
  it("negotiates a version this server speaks", async () => {
    for (const version of LEGACY) expect((await legacyCall("initialize", { protocolVersion: version })).body.result.protocolVersion).toBe(version);
    expect((await legacyCall("initialize", { protocolVersion: "2024-11-05" })).body.result.protocolVersion).toBe(LEGACY[0]);
  });

  it("accepts the initialized notification with no body", async () => {
    const reply = await send({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect([reply.status, reply.body]).toEqual([202, undefined]);
  });

  it("lists read-only tools and calls one", async () => {
    const { tools } = (await legacyCall("tools/list")).body.result;
    expect(tools).toHaveLength(7);
    for (const tool of tools) expect(tool.annotations.readOnlyHint, tool.name).toBe(true);
    const { result } = (await legacyCall("tools/call", { name: "check_xrpl_payment", arguments: { hash } })).body;
    expect(result.isError).toBe(false);
    expect(result.structuredContent.delivered_amount.value).toBe("3958.6406220523");
    expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
  });
});

describe("modern clients", () => {
  it("answers discovery, listing and calls without a handshake", async () => {
    const discover = (await modernCall("server/discover")).body.result;
    expect(discover).toMatchObject({ resultType: "complete", supportedVersions: [MODERN], cacheScope: "public" });
    expect((await modernCall("tools/list")).body.result).toMatchObject({ resultType: "complete", ttlMs: 3_600_000 });
    expect((await modernCall("tools/call", { name: "check_xrpl_payment", arguments: { hash } })).body.result).toMatchObject({ resultType: "complete", isError: false });
  });

  it("refuses headers that disagree with the body", async () => {
    const params = { name: "check_xrpl_payment", arguments: { hash } };
    for (const headers of [{ "mcp-method": "tools/list" }, { "mcp-name": "check_xrpl_issuer" }, { "mcp-protocol-version": "2025-11-25" }]) {
      const reply = await modernCall("tools/call", params, { headers });
      expect([reply.status, reply.body.error.code], JSON.stringify(headers)).toEqual([400, -32020]);
    }
    const encoded = `=?base64?${Buffer.from("check_xrpl_payment").toString("base64")}?=`;
    expect((await modernCall("tools/call", params, { headers: { "mcp-name": encoded } })).status).toBe(200);
  });

  it("names the supported version, and the missing field", async () => {
    const version = "1900-01-01";
    const old = await modernCall("tools/list", { _meta: { ...meta, "io.modelcontextprotocol/protocolVersion": version } }, { headers: { "mcp-protocol-version": version } });
    expect([old.status, old.body.error.code, old.body.error.data]).toEqual([400, -32022, { supported: [MODERN], requested: version }]);
    const bare = await modernCall("tools/list", { _meta: {} });
    expect([bare.status, bare.body.error.code]).toEqual([400, -32602]);
    expect((await modernCall("prompts/list")).status).toBe(404);
  });
});

describe("tool results", () => {
  it("never turns a failed read into a finding", async () => {
    const down = await legacyCall("tools/call", { name: "check_xrpl_payment", arguments: { hash } }, { deps: { routes: { check_xrpl_payment: replies(503, { error: "XRPL transaction data is temporarily unavailable." }) } } });
    expect(down.body.result).toEqual({ content: [{ type: "text", text: "XRPL transaction data is temporarily unavailable." }], isError: true });

    const unread = { verdict: "no-go", checks: [{ id: "AUTHORITY_READABLE", passed: false, detail: "control: fetch failed" }] };
    const { result } = (await legacyCall("tools/call", { name: "check_xrpl_issuer", arguments: { issuer } }, { deps: { routes: { check_xrpl_issuer: replies(200, unread) } } })).body;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).not.toContain("no-go");

    const thrown = await legacyCall("tools/call", { name: "check_xrpl_payment", arguments: { hash } }, { deps: { routes: { check_xrpl_payment: async () => { throw new Error("secret detail"); } } } });
    expect(thrown.body.result.isError).toBe(true);
    expect(JSON.stringify(thrown.body)).not.toContain("secret detail");
  });

  it("explains bad arguments and refuses unknown tools", async () => {
    const { result } = (await legacyCall("tools/call", { name: "check_xrpl_payment", arguments: {} })).body;
    expect(result).toMatchObject({ isError: true, content: [{ text: "Missing argument: hash." }] });
    expect((await legacyCall("tools/call", { name: "send_payment" })).body.error.code).toBe(-32602);
    const schema = { properties: { tag: { type: "integer", minimum: 0, maximum: 9, description: "" } }, required: [] };
    expect([{ tag: 3 }, { tag: "3" }, { tag: -1 }, { other: 1 }].map((a) => argumentProblem(schema, a) === null)).toEqual([true, false, false, false]);
  });
});

describe("transport", () => {
  it("only takes POST, and only one well-formed request", async () => {
    for (const method of ["GET", "DELETE"]) expect((await send(undefined, { method })).status).toBe(405);
    expect((await send("{not json")).body.error.code).toBe(-32700);
    expect((await send([{ jsonrpc: "2.0", id: 1, method: "ping" }])).status).toBe(400);
    expect((await send({ jsonrpc: "2.0", id: null, method: "ping" })).status).toBe(400);
    expect((await send({ jsonrpc: "2.0", id: 1, method: "ping", params: { x: "a".repeat(40_000) } })).status).toBe(413);
  });

  it("refuses opaque and malformed origins", async () => {
    expect([undefined, "https://claude.ai", "http://localhost:6274", "null", "http://example.com", "https://a.example/path"].map(originAllowed))
      .toEqual([true, true, true, false, false, false]);
    expect((await legacyCall("ping", undefined, { headers: { origin: "null" } })).status).toBe(403);
  });

  it("limits one caller", async () => {
    const headers = { "x-forwarded-for": "one-caller" };
    let last;
    for (let i = 0; i < 61; i += 1) last = await legacyCall("ping", undefined, { headers });
    expect([last.status, Boolean(last.headers["retry-after"])]).toEqual([429, true]);
  });
});
