import { generateKeyPairSync } from "node:crypto";
import { canonical, checks, decide, extractDirect, loadPolicy, sha256 } from "./guard.ts";
import { issueHybridPassport, localHybridEvidenceSigner, signHybridEvidence } from "./hybrid-passport.ts";
import { assessCryptoInventory } from "./quantum-assurance.ts";

// Only fixed public examples enter this signer. Each example has its own disposable trust root.
export async function sandboxExample(scenario: "missing-tag" | "disagreement" | "inventory") {
  const ed = generateKeyPairSync("ed25519");
  const ml = generateKeyPairSync("ml-dsa-65");
  const privateKeys = { ed25519: ed.privateKey, mlDsa65: ml.privateKey };
  const publicKeys = { ed25519: ed.publicKey, mlDsa65: ml.publicKey };
  const example = {
    environment: "synthetic_sandbox", scenario, authorizationGranted: false,
    trust: "Ephemeral example keys. Never add these to an institutional trust registry.",
    verificationKeys: {
      ed25519: ed.publicKey.export({ type: "spki", format: "pem" }),
      mlDsa65: ml.publicKey.export({ type: "spki", format: "pem" }),
    },
  };
  const now = new Date();
  if (scenario === "inventory") {
    const input = { inventoryId: "synthetic-sandbox", assets: [{
      assetId: "example-edge", purpose: "transport", algorithm: "rsa", dataLifetimeYears: 7,
      tls: { minimumVersion: "TLSv1.3", keyExchangeGroups: ["X25519"] },
    }] };
    const report = assessCryptoInventory(input, now);
    const signer = localHybridEvidenceSigner(privateKeys, publicKeys);
    const hybridEvidence = await signHybridEvidence("quantum-assurance", report, signer);
    return { ...example, input, result: { ...report, hybridEvidence } };
  }
  if (scenario !== "missing-tag" && scenario !== "disagreement") throw new Error("Unknown example");
  const missingTag = scenario === "missing-tag";
  const policy = loadPolicy({
    version: "synthetic-sandbox-v1", mode: "enforce", xrplAssets: ["XRP"], otherAssets: "reject",
    configChanges: "reject", sourceAccounts: [], allowedTypes: ["Payment"], allowKeyChanges: false,
    acceptedIssuers: {}, unlistedTokens: "reject", knownDestinations: [], onReview: "reject", requireExactTransaction: true,
  });
  const input = { requestId: "synthetic-" + scenario, tx_json: {
    TransactionType: "Payment", Account: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
    Destination: "rrrrrrrrrrrrrrrrrrrrBZbvji", Amount: "1000000", Fee: "12", Sequence: 1, SigningPubKey: "",
    ...(missingTag ? {} : { DestinationTag: 42 }),
  } };
  const { seen, findings } = extractDirect(input);
  if (!seen) throw new Error("Invalid example transaction");
  const facts = {
    ledgerIndex: 100, reserveBaseXrp: 1, destinationInfo: { account_data: { Flags: 0x00020000 } },
    sanctions: {}, threats: {}, issuers: {},
    simulations: [
      { server: "a.invalid", engineResult: missingTag ? "tecDST_TAG_NEEDED" : "tesSUCCESS" },
      { server: "b.invalid", engineResult: "tecDST_TAG_NEEDED" },
    ],
  };
  const decision = decide({ requestId: input.requestId, asset: "XRPL" }, [...findings, ...checks(seen.tx, facts, policy)], policy, {
    seen, tx: seen.tx, ledgerIndex: facts.ledgerIndex, policyHash: sha256(canonical(policy)), decidedAt: now.toISOString(),
  });
  const passport = issueHybridPassport(decision, privateKeys, publicKeys);
  return { ...example, input, result: { action: "ADVISORY", assessedAction: decision.enforced,
    findings: decision.findings, authorizationGranted: false, passport } };
}

export async function buildSandbox() {
  return {
    "missing-tag": await sandboxExample("missing-tag"),
    disagreement: await sandboxExample("disagreement"),
    inventory: await sandboxExample("inventory"),
  };
}
