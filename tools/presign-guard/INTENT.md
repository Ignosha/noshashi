# XRPL wallet handoff evaluation

[TypeScript contract and verifier](intent.ts) · [Synthetic examples](intent.test.mjs) · [Private client](managed-client.ts)

This sandbox adapter tests whether an independently supplied payment, provider record and Guard passport still match at the wallet boundary. **It has no payment authority.** The wallet must independently authenticate the operator, bind the actual mainnet connection, validate signing keys, approve policy, enforce idempotency and control execution. A provider record match alone establishes neither account control nor beneficial ownership. The adapter cannot prevent a signer from bypassing it.

## Protocol

1. Independently pin three active Ed25519 and ML-DSA-65 key pairs for the beneficiary directory, business intent issuer and Guard. Bind the directory's issuer and the institution audience in trusted configuration. Maintain a shared set of revoked public-key fingerprints, separate per-institution trust stores and a trusted clock. Fail closed if these dependencies are stale. Never trust keys in a client payload.
2. For the beneficiary, use a signed `{value, proof}` with purpose `beneficiary-binding`. The only accepted claim is a provider record match. Use an opaque reference with no personal data. The example times below are expired Unix milliseconds.
3. The business system issues a separate `{value, proof}` with purpose `xrpl-payment-intent`. Set `beneficiaryHash` to SHA-256 of the canonical beneficiary value. Use the institution's pinned policy file SHA-256 and a unique intent identifier. Both proofs use the existing hybrid evidence format and sorted-key JSON implementation. Use only JSON values. The provided evidence library signs assessment data and cannot sign transactions.
4. On an approved private evaluation, use `sdk.diagnoseIntent(intent.value)` with the exact unsigned payment. This sends the transaction and a request ID equal to the canonical intent digest. The signed receipt binds that digest, the XRPL signing hash and the ledger anchor. The operator must supply the same policy and two independently approved providers. The offline template returns RETRY. Observe-mode receipts cannot satisfy this adapter.
5. Pass `{intent, beneficiary, passport}`, the actual candidate unsigned transaction and an independently sourced `Trial` to `inspectHandoff`. Reject any error or changed ledger. To record each observation once, provision `initializeHandoffStore(path)` once under the service identity in a private 0700 directory and call `recordShadowHandoff(path, bundle, candidate, trial)`. The store retains digests and observation times with uniqueness on both business intent and payment hash. Preserve it through backup and restore. A missing, damaged or unavailable store must stop the workflow. Do not reinitialize to clear a hold.
6. Output `EVIDENCE_MATCH` carries `authorizationGranted: false`. It is a shadow observation. Treat errors as HOLD and request fresh evidence. Do not mark a transaction settled without a separate validated delivery observation. There is no atomicity between this local store and an external wallet.

### Example values before evidence signing

```json
{
  "schema": "noshashi.protect.beneficiary/1",
  "issuer": "fixture",
  "audience": "trial-a",
  "reference": "opaque-34",
  "network": "xrpl-mainnet",
  "destination": "rrpNnNLKrartuEqfJGpqyDwPj1AFPg9vn1",
  "tag": 0,
  "claim": "provider_record_matches",
  "issuedAt": 1700000000000,
  "expiresAt": 1700000600000
}
```

```json
{
  "schema": "noshashi.protect.xrpl-intent/1",
  "id": "trial-001",
  "audience": "trial-a",
  "network": "xrpl-mainnet",
  "payment": {
    "TransactionType": "Payment",
    "Account": "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
    "Destination": "rrpNnNLKrartuEqfJGpqyDwPj1AFPg9vn1",
    "DestinationTag": 0,
    "Sequence": 10,
    "Fee": "12",
    "LastLedgerSequence": 110,
    "SigningPubKey": "EDAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    "Amount": "1200000"
  },
  "beneficiaryHash": "<computed canonical beneficiary digest>",
  "policyHash": "<approved policy file digest>",
  "issuedAt": 1700000001000,
  "expiresAt": 1700000061000
}
```

## Constraints pending institution review

Direct mainnet XRP in drops and the pinned mainnet RLUSD issuer only. Required fields include signing public key, positive fee below one million drops and expiry within 20 ledgers. The adapter requires a positive sequence or sequence zero with a positive ticket. Null beneficiary tag means absent. Tag zero is explicit. Partial payments, paths, extra fields and multisignature flows are held. Claims expire within 24 hours, intents within two minutes and assessments within 30 seconds, with an exact independently refreshed ledger match. These restrictive defaults can produce false holds and require customer replay measurement. Key ownership, identity proofing, actual issuer services, historical trust, execution integration and independently authenticated off-chain payout evidence are external requirements.

## From review to delivery

The [settlement adapter](intent-settlement.ts) is for an isolated institution-hosted evaluation. Use the original signed bundle and independently retained review context, including the policy digest and the ledger index and hash at handoff. Use current key status and revocations. Only active keys qualify for this operational check. The settlement signer must be the same pair that issued the passport. A rotation or revocation requires a separate historical review.

After independently obtaining a transaction ID from the wallet's execution record, the institution can compare a validated payment to the reviewed payment. The code never sends a payment. The receipt's `networkId` must be zero. Older passports lacking a corroborated network ID cannot qualify.

```ts
import { settlementRequest, inspectSettlement } from "./intent-settlement.ts";

// The client connects to an analyst-enabled Guard in hybrid-required mode.
// Keep the private handoff store and context on the institution's side.
const input = settlementRequest(storePath, bundle, context, walletTransactionId);
const receipt = await analystClient.reconcile(input);
const result = inspectSettlement(storePath, bundle, context, walletTransactionId, receipt);
```

Use `createManagedClient` with a separate `analystToken` on a scoped Guard with mutual hybrid TLS. The dedicated `managed-shadow-v1` evaluation service permits only diagnose and assess. Do not add settlement privileges to trial tokens. The standard SDK can also call the scoped endpoint. Always verify the returned evidence before relying on it. Treat every thrown error as HOLD.

- The request derives the invoice ID from the canonical intent digest and passport receipt hash, includes the sender, preserves absent versus zero tags, and converts XRP drops to an exact decimal string. The digest replaces any customer invoice reference. Supply the same request to a mainnet monitoring subscription to continue observing the specific transaction.
- The optional `expected_signing_hash` on `POST /v1/protect/reconcile` requests the stronger check. Two distinct configured hosts must each report network ID 0, return an API v2 single-signed transaction whose serialized bytes reproduce the supplied transaction ID, and agree on the ledger and payment observations. Only the transaction ID goes to the ledger providers. A different signing hash yields `SIGNING_HASH_MISMATCH`. Unavailable or contradictory evidence yields `UNRESOLVED`. An unbound response cannot satisfy the adapter.
- A signing hash match alone cannot clear an underpayment. The adapter independently checks delivered amount, asset, sender, destination, tag, partial-payment flag, successful result, signed findings, evidence keys and ledger window. The settlement ledger must follow the review and fall within `LastLedgerSequence`. RPC agreement is an observation. It does not independently verify validator consensus, signing authority, beneficiary identity or credit.
- Preserve the bundle separately under institution retention controls. Newly recorded handoffs store its digest and local observation time atomically with replay prevention. The additive table is created on first write, preserving earlier replay keys. Older rows without a retained digest and time cannot be backfilled from a caller assertion. The recorded time allows later settlement checks after the original intent expires. It cannot renew a signing window and is not externally timestamped.

### Optional provider statement

Without a provider statement, `providerCredit` is `UNKNOWN` even if `ledger` is `MATCHED`. There is no connected payment processor. To test an independent assertion, configure `creditProvider` and `creditKeys` in the trusted context and pass a sixth argument to `inspectSettlement`. Its shape is `{value, proof}` as defined by `CreditObservation`. The new proof purpose is `provider-credit-observation`. Keep these keys independent of the Guard, business issuer and beneficiary directory.

The statement binds an opaque reference, provider, audience, beneficiary digest, transaction ID, settlement receipt digest, observation time in Unix milliseconds and a status of `credited`, `pending` or `declined`. The sandbox accepts observations at or after ledger close, no more than five minutes old and never in the future. Repeated identical observations are idempotent. The private database retains digests and a timestamp to prevent older or conflicting statements replacing the latest accepted observation, or one provider reference describing multiple transactions. Preserve that state through recovery. Missing evidence, mismatched trust or an unavailable store must never trigger a payout, credit posting or reversal.

Run `node --use-system-ca tools/presign-guard/live-settlement.mjs` on an approved read-only network to reproduce the historical CSC partial-payment check. This fixture uses a reconstructed signing hash and the public transaction's observed sender. It illustrates delivery verification without asserting that NOSHASHI reviewed that historical payment before signing.
