# XRPL wallet handoff evaluation

[TypeScript contract and verifier](intent.ts) · [Synthetic examples](intent.test.mjs) · [Private client](managed-client.ts)

This sandbox adapter tests whether an independently supplied payment, provider record and Guard passport still match at the wallet boundary. **It has no payment authority.** The wallet must independently authenticate the operator, bind the actual mainnet connection, validate signing keys, approve policy, enforce idempotency and control execution. A provider record match alone establishes neither account control nor beneficial ownership. The adapter cannot prevent a signer from bypassing it.

## Protocol

1. Independently pin three active Ed25519 and ML-DSA-65 key pairs for the beneficiary directory, business intent issuer and Guard. Bind the directory's issuer and the institution audience in trusted configuration. Maintain a shared set of revoked public-key fingerprints, separate per-institution trust stores and a trusted clock. Fail closed if these dependencies are stale. Never trust keys in a client payload.
2. For the beneficiary, use a signed `{value, proof}` with purpose `beneficiary-binding`. The only accepted claim is a provider record match. Use an opaque reference with no personal data. The example times below are expired Unix milliseconds.
3. The business system issues a separate `{value, proof}` with purpose `xrpl-payment-intent`. Set `beneficiaryHash` to SHA-256 of the canonical beneficiary value. Use the institution's pinned policy file SHA-256 and a unique intent identifier. Both proofs use the existing hybrid evidence format and sorted-key JSON implementation. Use only JSON values. The provided evidence library signs assessment data and cannot sign transactions.
4. On an approved private evaluation, use `sdk.diagnoseIntent(intent.value)` with the exact unsigned payment. This sends the transaction and a request ID equal to the canonical intent digest. The signed receipt binds that digest, the XRPL signing hash and the ledger anchor. The operator must supply the same policy and two independently approved providers. The offline template returns RETRY. Observe-mode receipts cannot satisfy this adapter.
5. Pass `{intent, beneficiary, passport}`, the actual candidate unsigned transaction and an independently sourced `Trial` to `inspectHandoff`. Reject any error or changed ledger. To record each observation once, provision `initializeHandoffStore(path)` once under the service identity in a private 0700 directory and call `recordShadowHandoff(path, bundle, candidate, trial)`. The store retains only digests with uniqueness on both business intent and payment hash. Preserve it through backup and restore. A missing, damaged or unavailable store must stop the workflow. Do not reinitialize to clear a hold.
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
