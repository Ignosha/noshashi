import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "node",
    include: [
      "tools/presign-guard/intent.test.mjs",
      "tools/presign-guard/managed-guard.test.mjs",
      "tools/presign-guard/ledger-integrity.test.mjs",
      "tools/presign-guard/hybrid-passport.test.mjs",
      "tools/presign-guard/hybrid-tls.test.mjs",
      "tools/presign-guard/hybrid-evidence-api.test.mjs",
      "tools/presign-guard/monitor.test.mjs",
      "tools/presign-guard/scoped-pilot.test.mjs",
      "tools/presign-guard/sandbox.test.mjs",
      "tools/presign-guard/evaluation-access.test.mjs",
      "tools/presign-guard/checkpoint-archive.test.mjs",
      "tools/presign-guard/recovery.test.mjs",
      "tools/presign-guard/stellar-reconcile.test.mjs",
      "tools/presign-guard/stellar-lifecycle.test.mjs",
    ],
  },
});
