import { generateKeyPairSync } from "node:crypto";
import { attestControlEvidence, attestEvidenceReceipt, createEvidenceReceipt } from "../evidence-receipt.mjs";

const holder = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
const issuer = "r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59";
const ledgerHash = "B".repeat(64);
const evidenceSources = ["provider-a", "provider-b"];

export function controlArchiveFixture() {
  const keys = generateKeyPairSync("ed25519");
  const receipt = createEvidenceReceipt({
    schema: "noshashi.autopsy.v1",
    status: "VERIFIED_FACT",
    validated: true,
    simulated: false,
    hash: "A".repeat(64),
    ledgerHash,
    ledgerIndex: 123,
    provenance: "two-rpc-providers",
    evidenceSources,
    network: "xrpl-mainnet",
    resultCode: "tesSUCCESS",
    disposition: "SUCCESS",
    paymentDestination: holder,
    paymentAsset: { issuer, currency: "USD" },
  });
  const pinned = { status: "CORROBORATED", ledgerHash, ledgerIndex: 123, evidenceSources };
  const controls = {
    ...pinned,
    schema: "noshashi.xrpl.payment-controls.research.v0",
    authorizationGranted: false,
    requireDestinationTag: false,
    issuerGlobalFreeze: false,
    issuerRequireAuth: true,
    trustLineFrozen: false,
    trustLineAuthorized: true,
    issuerDeepFrozen: false,
    holderDeepFrozen: false,
    issuerAuthorizationConditionMet: true,
    evidence: {
      destination: {
        ...pinned,
        schema: "noshashi.xrpl.account-root.corroborated.v0",
        account: holder,
        requireDestinationTag: false,
      },
      issuer: {
        ...pinned,
        schema: "noshashi.xrpl.account-root.corroborated.v0",
        account: issuer,
        globalFreeze: false,
        requireAuth: true,
      },
      trustLine: {
        ...pinned,
        schema: "noshashi.xrpl.trustline.corroborated.v1",
        holder,
        issuer,
        currency: "USD",
        trustLineFrozen: false,
        trustLineAuthorized: true,
        issuerDeepFrozen: false,
        holderDeepFrozen: false,
      },
    },
  };
  return {
    keys,
    archive: {
      schema: "noshashi.case-ledger-controls.research.v0",
      verdict: "HOLD",
      authorizationGranted: false,
      controlEvidenceAuthenticated: false,
      caseReview: {
        receipt,
        evidenceAttestation: attestEvidenceReceipt(receipt, keys.privateKey),
      },
      controls,
      controlAttestation: attestControlEvidence(receipt, controls, keys.privateKey),
    },
  };
}
