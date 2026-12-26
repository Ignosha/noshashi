import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { decide, loadPolicy, sha256 } from "./guard.ts";
import { issueHybridPassportWithSigner, signHybridEvidence } from "./hybrid-passport.ts";
import { managedHybridSigner } from "./managed-signer.ts";
import { assessCryptoInventory } from "./quantum-assurance.ts";
import type { Config } from "./server.ts";

// Exercise both wire formats with a synthetic, non-authorizing challenge.
// Verification uses the operator's pinned public keys, never broker-supplied keys.
export async function checkBroker(config: Config) {
  const broker = config.managedEvidenceSigner;
  if (!broker || config.shadowOnly !== true || config.passportMode !== "hybrid-required" ||
      broker.institution !== config.auditEncryption?.context || config.passportPrivateKey || config.passportMlDsaPrivateKey ||
      (config.scopedAccess && config.scopedAccess.institution !== broker.institution) ||
      (config.evaluationAccess && config.evaluationAccess.institution !== broker.institution)) {
    throw new Error("An institution-bound shadow broker is required");
  }
  const policyText = readFileSync(config.policy, "utf8");
  const policy = loadPolicy(JSON.parse(policyText));
  const signer = managedHybridSigner(broker);
  const challenge = "synthetic-" + randomUUID();
  const now = new Date();
  const report = assessCryptoInventory({ inventoryId: challenge, assets: [{ assetId: "broker-test", purpose: "signature" }] }, now);
  const decision = decide({ requestId: challenge, asset: "XRPL" }, [{
    id: "broker_check", severity: "critical", title: "Synthetic broker check", detail: "No payment requested.",
  }], policy, { seen: null, ledgerIndex: null, policyHash: sha256(policyText), decidedAt: now.toISOString() });
  const started = performance.now();
  const hybridEvidence = await signHybridEvidence("quantum-assurance", report, signer);
  const signed = performance.now();
  const passport = await issueHybridPassportWithSigner(decision, signer);
  return {
    schema: "noshashi.protect.broker-check/1", authorizationGranted: false, environment: "shadow",
    timingMs: { assessment: signed - started, passport: performance.now() - signed },
    report, hybridEvidence, passport,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    if (process.argv.length !== 3) throw new Error("Guard config required");
    const config = JSON.parse(readFileSync(process.argv[2], "utf8")) as Config;
    console.log(JSON.stringify(await checkBroker(config)));
  } catch {
    console.error("Broker check failed. Verify shadow configuration, pinned keys, socket access and permitted evidence purposes.");
    process.exitCode = 1;
  }
}
