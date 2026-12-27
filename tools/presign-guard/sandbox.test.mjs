import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSandbox } from "./sandbox.ts";
import { createPublicKey } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import sandbox from "../../api/_lib/routes/protect-sandbox.js";
import { verifyHybridEvidence, verifyHybridPassport } from "./hybrid-passport.ts";

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_GIT_COMMIT_REF", "protect/rapid-response-v1");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function get(query, overrides = {}) {
  return sandbox({ method: "GET", url: "/api/v1/protect/sandbox?" + query, ...overrides }, {
    setHeader() {},
    status(code) { return { json: body => ({ code, body }) }; },
  });
}

it("isolates preview examples from production, arbitrary inputs and alternate branches", async () => {
  for (const q of ["", "scenario=__proto__", "scenario=inventory&scenario=missing-tag", "scenario=inventory&url=x"]) {
    expect((await get(q)).code).toBe(400);
  }
  expect((await get("scenario=inventory", { method: "POST" })).code).toBe(405);
  expect((await get("scenario=inventory", { body: {} })).code).toBe(400);
  vi.stubEnv("VERCEL_ENV", "production");
  expect((await get("scenario=inventory")).code).toBe(404);
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_GIT_COMMIT_REF", "main");
  expect((await get("scenario=inventory")).code).toBe(404);
});

it("returns verifiable synthetic passports and an assessment with independent ephemeral keys", async ({ onTestFinished }) => {
  const json = JSON.stringify(await buildSandbox());
  const root = mkdtempSync(join(tmpdir(), "protect-preview-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "site/protect"), { recursive: true });
  vi.spyOn(process, "cwd").mockReturnValue(root);
  expect((await get("scenario=inventory")).code).toBe(503);
  writeFileSync(join(root, "site/protect/sandbox.json"), json);
  for (const scenario of ["missing-tag", "disagreement", "inventory"]) {
    const { code, body } = await get("tool=v1/protect/sandbox&scenario=" + scenario);
    expect(code).toBe(200);
    expect(body).toMatchObject({ scenario, environment: "synthetic_sandbox", authorizationGranted: false });
    expect(JSON.stringify(body)).not.toContain("PRIVATE KEY");
    const keys = { ed25519: createPublicKey(body.verificationKeys.ed25519), mlDsa65: createPublicKey(body.verificationKeys.mlDsa65) };
    expect(body.result.authorizationGranted).toBe(false);
    if (scenario === "inventory") {
      const { hybridEvidence, ...report } = body.result;
      expect(verifyHybridEvidence("quantum-assurance", report, hybridEvidence, keys)).toBe(true);
      expect(report.assets[0].findings[0].code).toBe("CLASSICAL_PUBLIC_KEY_EXPOSURE");
    } else {
      expect(body.result.assessedAction).toBe(scenario === "missing-tag" ? "REJECT" : "RETRY");
      expect(verifyHybridPassport(body.result.passport, keys)).toBe(true);
      expect(verifyHybridPassport({ ...body.result.passport, authorizationGranted: true }, keys)).toBe(false);
    }
  }
});
