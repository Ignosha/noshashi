import test from "node:test";
import assert from "node:assert/strict";
import {controlEvidencePayload, ACCOUNT_ROOT_CORROBORATED_SCHEMA, TRUSTLINE_CORROBORATED_SCHEMA}
  from "../supabase/functions/_shared/control-evidence-contract.mjs";

test("browser control payload fails closed on conflicting provider diagnostics", () => {
  const evidenceSources = ["InFTF", "Ripple"];
  const pinned = {status:"CORROBORATED", ledgerHash:"B".repeat(64), ledgerIndex:42, evidenceSources};
  const diagnostics = evidenceSources.map(provider => ({provider, status:"OBSERVED", reasonCodes:[]}));
  const root = {...pinned, schema:ACCOUNT_ROOT_CORROBORATED_SCHEMA, providerDiagnostics:diagnostics};
  const issuer = "r9cZA1mLK5R5Am25ArfXFmqgNwjZgnfk59", holder = "rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY";
  const receipt = {evidenceDigest:"a".repeat(64), evidence:{...pinned, status:"VERIFIED_FACT",
    network:"xrpl-mainnet", resultCode:"tesSUCCESS", disposition:"SUCCESS",
    paymentDestination:holder, paymentAsset:{issuer,currency:"USD"}}};
  const flags = {issuerDeepFrozen:false, holderDeepFrozen:false, trustLineFrozen:false, trustLineAuthorized:true};
  const controls = {...pinned, ...flags, schema:"noshashi.xrpl.payment-controls.research.v0",
    authorizationGranted:false, issuerRequireAuth:true, issuerAuthorizationConditionMet:true,
    issuerGlobalFreeze:false, requireDestinationTag:false, evidence:{
      destination:{...root, account:holder, requireDestinationTag:false},
      issuer:{...root, account:issuer, globalFreeze:false, requireAuth:true},
      trustLine:{...pinned, ...flags, schema:TRUSTLINE_CORROBORATED_SCHEMA, holder, issuer,
        currency:"USD", providerDiagnostics:[...diagnostics].reverse()},
    }};
  assert.equal(controlEvidencePayload(receipt, controls).transactionDigest, receipt.evidenceDigest);
  for (const subject of Object.keys(controls.evidence)) {
    for (const patch of [{status:"UNKNOWN"}, {provider:"Other"}, {reasonCodes:["FAILED"]}]) {
      const row = controls.evidence[subject];
      const [first, second] = row.providerDiagnostics;
      const altered = {...controls, evidence:{...controls.evidence,
        [subject]:{...row, providerDiagnostics:[first, {...second, ...patch}]}}};
      assert.throws(() => controlEvidencePayload(receipt, altered), /UNBOUND_CONTROL_EVIDENCE/);
    }
  }
});
