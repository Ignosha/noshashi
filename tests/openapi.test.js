import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

import tools from "../api/tools.js";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const spec = read("site/openapi.json");
const live = read("tests/fixtures/openapi/live-2026-12-25.json").responses;
const rewrites = read("vercel.json").rewrites.map((r) => r.source);

const resolve = (schema) =>
  schema.$ref ? resolve(schema.$ref.slice(2).split("/").reduce((node, key) => node[key], spec)) : schema;

const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);

/** The JSON Schema keywords this file uses, and no others. */
function problems(schemaIn, value, at = "$") {
  const schema = resolve(schemaIn);
  if (schema.anyOf) return schema.anyOf.some((s) => problems(s, value, at).length === 0) ? [] : [`${at}: no anyOf branch matches`];
  if ("const" in schema) return value === schema.const ? [] : [`${at}: expected ${schema.const}`];
  const out = [];
  const type = typeOf(value);
  if (schema.type && type !== schema.type && !(schema.type === "number" && type === "integer")) return [`${at}: ${type}, expected ${schema.type}`];
  if (schema.enum && !schema.enum.includes(value)) out.push(`${at}: ${value} is not in the enum`);
  if (schema.pattern && !new RegExp(schema.pattern).test(value)) out.push(`${at}: pattern`);
  for (const key of schema.required ?? []) if (!(key in value)) out.push(`${at}.${key}: missing`);
  if (type === "object") for (const [k, v] of Object.entries(value)) if (schema.properties?.[k]) out.push(...problems(schema.properties[k], v, `${at}.${k}`));
  if (type === "array" && schema.items) value.forEach((v, n) => out.push(...problems(schema.items, v, `${at}[${n}]`)));
  return out;
}

const okSchema = (path) => spec.paths[path].get.responses["200"].content["application/json"].schema;

function call(path, query = {}) {
  return new Promise((done) => {
    const res = {
      setHeader() {},
      status(code) { this.code = code; return this; },
      json(body) { done({ code: this.code, body }); return this; },
    };
    tools({ method: "GET", headers: {}, query: { tool: path.replace("/api/", ""), ...query } }, res);
  });
}

describe("site/openapi.json", () => {
  it("only lists endpoints the site serves", () => {
    for (const path of Object.keys(spec.paths)) {
      expect(rewrites.includes(path) || existsSync(new URL(`..${path}.js`, import.meta.url)), path).toBe(true);
    }
  });

  it("resolves every $ref", () => {
    for (const [, ref] of JSON.stringify(spec).matchAll(/"\$ref":"([^"]+)"/g)) expect(resolve({ $ref: ref }), ref).toBeTruthy();
  });

  it("describes recorded live responses", () => {
    for (const [path, body] of Object.entries(live)) expect(problems(okSchema(path), body), path).toEqual([]);
  });

  it("catches a response that drifts from the schema", () => {
    const { delivered_amount: _dropped, ...drifted } = live["/api/v1/payment-receipt"];
    expect(problems(okSchema("/api/v1/payment-receipt"), drifted)).toEqual(["$.delivered_amount: missing"]);
    expect(problems(okSchema("/api/authority"), { ...live["/api/authority"], verdict: "GO" })).toHaveLength(1);
  });

  it("describes the refusals the routes send for a missing input", async () => {
    for (const path of Object.keys(spec.paths).filter((p) => p !== "/api/authority")) {
      const { code, body } = await call(path);
      expect(code, path).toBe(400);
      expect(problems(spec.paths[path].get.responses["400"].content["application/json"].schema, body), path).toEqual([]);
    }
  });
});
