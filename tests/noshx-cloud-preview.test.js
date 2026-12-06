import { execFileSync } from "node:child_process";
import { describe, it } from "vitest";

describe("NOSHX private cloud preview", () => {
  it("passes the dependency-free request, privacy and forecast contract", () => {
    execFileSync(process.execPath, ["--test", "scripts/noshx-cloud/preview.test.mjs"], { stdio: "pipe" });
  });
});
