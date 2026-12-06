import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const consoleJs = readFileSync(new URL("../site/assets/console.js", import.meta.url), "utf8");
const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const rewrites = new Set(vercel.rewrites.map((r) => r.source));

describe("Console workspaces", () => {
  it("only call API paths that are routed today", () => {
    const paths = [...new Set([...consoleJs.matchAll(/"(\/api\/[a-z0-9/_-]+)/g)].map((m) => m[1].replace(/\/$/, "")))];
    expect(paths.length).toBeGreaterThan(8);
    for (const path of paths) {
      const file = new URL(`../api/${path.replace(/^\/api\//, "")}.js`, import.meta.url);
      expect(rewrites.has(path) || existsSync(file), path).toBe(true);
    }
  });

  it("group every workspace under one of the four moments or the assistant", () => {
    const groups = [...consoleJs.matchAll(/group: "([^"]+)"/g)].map((m) => m[1]);
    for (const g of groups) expect(["Before payment", "After payment", "Exceptions", "Audit", "Assistant"]).toContain(g);
  });

  it("never sends the paid key to NOSH-X", () => {
    const noshx = consoleJs.slice(consoleJs.indexOf('fetch("/api/support-chat"'), consoleJs.indexOf('fetch("/api/support-chat"') + 400);
    expect(noshx).not.toMatch(/Authorization|keyValue/);
  });
});
