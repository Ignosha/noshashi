# NOSHASHI Institutional Case Review — research composition

Status: local read-only research code, not a deployed or enterprise-approved service.

## What works
The function `reviewInstitutionalCase(input, { lookup })` in `scripts/institutional-case-review.mjs` connects three existing research components:
1. Read-only XRPL Transaction Autopsy with two RPC provider corroboration.
2. Deterministic Approval Drift comparison of customer-supplied policy/control snapshots.
3. Unsigned, SHA-256 tamper-detectable Evidence Receipt of the corroborated transaction report.

This is the first cohesive prototype of the buyer value hypothesis: an investigator can review what the ledger confirms, what changed since approval, and export a local integrity digest for the ledger outcome.

**Critical distinction:** The control snapshots are supplied by the caller and NOT authenticated, attested, sourced from validated XRPL ledger objects, or tied to a real institution's approval system. The receipt covers the transaction report ONLY, not the control snapshots or review decision. Even if no drift is detected, the composite case verdict is ALWAYS HOLD and authorizationGranted is ALWAYS false. A report of SUCCESS is an on-chain outcome, not permission to make another payment.

## Safety boundaries
- Requires validated, two-source transaction result before issuing a digest receipt.
- Rejects mismatched transaction hashes and a current ledger snapshot older than the validated transaction.
- Rejects a current snapshot with the same ledger index but conflicting ledger hash.
- Missing/conflicting upstream evidence returns HOLD without a receipt.
- All network calls are delegated to the read-only Autopsy lookup; no signing, transaction submission, private key, custody access, real policy activation or user approval.
- A caller-supplied snapshot cannot establish issuer solvency, AML status, legal rights, or whether the ledger actually contained the supplied control states.

## Run tests
```sh
node --test scripts/autopsy-gateway.test.mjs scripts/approval-drift.test.mjs scripts/evidence-receipt.test.mjs scripts/institutional-case-review.test.mjs
```

## What must be built before a real institutional pilot
- Validated-ledger source adapters for issuer freeze, trust line authorization, destination tag rules, and historical snapshots at specific ledger indices.
- Customer-controlled authenticated approval snapshot, actor role and immutable policy version.
- Binding to intent/amount/asset, freshness/expiry, audit log and four-eyes authorization.
- A genuine review UI showing evidence provenance, unknowns and policy changes.
- Signed receipt including transaction, policy/approval context and evidence provenance with independent verification.
- Enterprise security, privacy, tenant isolation, support, and independent audit.

**Product positioning:** A prospective institution should pay only if this complete workflow measurably reduces exception review effort and creates defensible operational evidence. The current prototype is not that completed commercial product.

## Snapshot eligibility and destination binding

The reviewer now stops before receipt creation or signing when approval/current
snapshots fail the existing drift schema validator. The case reports
`EVIDENCE_SCHEMA_INVALID`, keeps HOLD and grants no authorization. Existing
transaction-identity and ledger-conflict error precedence is preserved.
When the verified transaction includes `paymentDestination`, both snapshots
must name that destination or the case returns
`CASE_PAYMENT_DESTINATION_MISMATCH` without a receipt or attestation.
Reports without an observed destination retain the existing research behavior;
this check does not authenticate caller snapshots or establish full intent,
amount, asset, actor or tenant binding.

Ledger Desk organization case closure uses the stored case events to match an approved
exception to a receipt digest and subject. A case ID on the exception further restricts
its use to that case. An exception requested before opening a case can still be cited
when its receipt is linked. New closures require a recorded expiry in the future.
Earlier case events retain their original hashes. This check binds the organization's
approval to its recorded receipt reference. Independent verification of the underlying
XRPL report and its signature is a separate step.

### Signed XRPL evidence for organization case closure

Attach JSON with four fields when requesting the exception in Ledger Desk:
`transactionHash` (the nominated uppercase XRPL transaction hash), `receipt`
(the complete research evidence receipt), and `attestation` (its detached
Ed25519 transaction attestation) and `instructionAttestation` (see below). The independent reviewer can see the submitted
transaction hash before deciding. The policy receipt digest identifies the
desk verdict and is distinct from the transaction evidence digest.

The exception decision function reads the stored attachment under the reviewer's
session. It verifies the receipt with the server-configured public SPKI PEM in
`NOSHASHI_EVIDENCE_PUBLIC_KEY_PEM` and checks a successful mainnet payment to
the case subject. Invalid or missing trust configuration blocks signed approvals.
The database records the signer fingerprint, transaction hash, and both digests
in the same transaction as four-eyes approval. Closing as an approved exception
requires that audit record along with the existing tenant, case, role, linked
receipt and expiry checks. An ordinary approval without a signed attachment
remains usable for its original policy workflow. For case closure it needs a new
review with signed evidence. Historical closures retain their original hashes.

The requester nominates the payment and the reviewer assesses its relevance.
The signature authenticates the report to the configured key. It does not
establish the correspondence of payment amount to policy amount, signer key
custody, provider independence, or hosted service readiness.

### Staging verification and key rotation

The decision function checks the one configured public key on each signed approval.
The local rotation regression uses two ephemeral key pairs to sign the same report.
Switching trust to the replacement preserves the evidence digest, records the new
signer fingerprint, and rejects the retired signature even if the attachment claims
the new fingerprint. Missing trust holds new signed approvals. Previously recorded
verification and approval events are historical: changing the verifier key does
not revoke an existing unexpired exception. Incident revocation needs a separate
control before relying on rotation to invalidate existing decisions.

For a hosted rehearsal, first verify that the target has organization cases,
approval expiry, case-to-receipt binding, the signed-approval RPC, and the
matching decision function. Use dedicated staging accounts for requester and
reviewer. Submit independent pending requests for each trial so a retry of a
decided request cannot mask a verifier failure. Record the two public key
fingerprints, approved transaction hash and both receipt digests. Check that
the retired signature is refused after replacement, the replacement can be
approved, and only the successful decision adds a verification audit event.
Keep staging signing keys separate from installer and production keys.

## Optional delivery comparison

Pass an additional top-level `expectedPayment` to either local case reviewer.
For XRP use `{"asset":null,"value":"1000000","destinationTag":null}` (drops).
For issued assets use an asset object with issuer and currency. Use positive
decimal strings without exponents, leading zero padding or trailing fractional
zeros. The destination comes from the approved and current snapshots.
A null tag requires both snapshots to explicitly say a tag is optional.
Zero is a distinct tag. Missing evidence or conflicts with the instruction
withhold the case receipt and stop downstream control lookup.

Only an explicit `paymentComparison` of `MATCH` on the institutional case
compares these supplied terms with delivery. Omitting the instruction preserves
the prior transaction-only review. The receipt covers transaction evidence.
It does not authenticate the instruction, comparison or approver. HOLD remains.

## Local instruction verification

A trusted caller can require verification by passing an own option
`instructionTrust: {publicKey, attestation}` to either reviewer. Pin the
Ed25519 public KeyObject outside the request. Never use a request-supplied
key or let a request decide whether to require verification. Omission uses
the legacy unauthenticated mode. Explicit null or undefined fails closed.

The detached proof uses the shared signAttestation format with schema
`noshashi.payment-instruction.research.v0` and the lowercase SHA-256 hex
digest of UTF-8 canonicalEvidence({hash, approved, expectedPayment}).
Use exactly the original hash casing. The current observation is separate.
Verification precedes lookup. Only a successful comparison with a verified
proof returns instructionAuthenticated true on the inner case. The receipt
itself still covers only transaction evidence. Retain the instruction and
proof separately for replay. This local check establishes no signer role,
expiry, single-use guarantee, independent second approval or signing authority.

Run `node scripts/instruction-live-smoke.mjs` for a historical mainnet
replay via InFTF and Tatum with a 25-second diagnostic timeout. This uses
a synthetic instruction and ephemeral key. It leaves default routing intact.

## Two-role instruction verification

For the local two-role mode, supply exactly `instructionTrust: {maker, checker}`.
Each role has a trusted principalId, publicKey and detached attestation. Configure
the two identities and pinned keys outside request data. Use stable lowercase
principal IDs with no aliases. Both roles sign the same instruction digest
described above, using separate schemas
`noshashi.payment-instruction.maker.research.v1` and
`noshashi.payment-instruction.checker.research.v1`. Missing proofs, reused
identities or keys, and swapped roles stop the lookup.

Require `dualInstructionVerified === true` on the inner case when this mode
is mandatory. Legacy single-key mode cannot supply this result. The diagnostic
uses two temporary keys and synthetic identities. No identity directory,
revocation, expiry or durable replay protection is connected. Two valid proofs
alone cannot establish that two people participated. The verdict stays HOLD.

## Expiring single-use review on one host

For this optional local mode, configure instructionTrust with exactly maker,
checker, tenant, directory and validity. The trusted caller pins tenant and an
absolute, private, existing directory outside request data. Both roles sign
the preceding digest format with validity added alongside hash, approved and
expectedPayment. Include tenant (1–64 lowercase letters, digits, underscores or
hyphens), nonce (16 random bytes as lowercase hex), issuedAt and expiresAt
(Unix milliseconds) inside validity. The research limit is five minutes.
The start is inclusive and expiry exclusive. Time is checked again after
transaction lookup before receipt creation.

Require singleUseVerified true on the inner case. The earlier modes do not
provide it. A verified pair claims one tenant and nonce by exclusive file
creation before lookup. A failed lookup still consumes the nonce. Retry with
a newly signed instruction. Missing storage or a duplicate fails closed.
Preserve the directory and markers across processes. This assumes a trusted
clock and local filesystem with atomic exclusive creation. It provides no
multi-host coordination, crash durability guarantee or payment authorization.
The live diagnostic uses disposable storage and tests a duplicate submission.

## Shared PostgreSQL evaluation

Replace directory in the expiring two-role configuration with a trusted
node-postgres autocommit Pool named pool. Pin every reviewer to the same
writable database and schema. Include replayScope equal to "postgres-v1"
alongside validity in the signed payload. File-mode proofs cannot substitute.
Require sharedClaimVerified on the inner case. A missing or ambiguous database
acknowledgement stops review without fallback. The unique tenant and nonce
claim is consumed even if subsequent ledger lookup fails. Use bounded query
and connection timeouts. Never supply a transaction-scoped client.

### Restricted reviewer recovery test

Run `node scripts/check-instruction-recovery.mjs` as an unprivileged user
with local PostgreSQL initdb and pg_ctl on PATH, the optional pg driver
available, and loopback port 55487 free. The test creates its own temporary
cluster with random credentials. It loads instruction-claims.sql and
instruction-reviewer.sql from scripts. Never apply the fixture to an existing
database. No production grants or migrations are included.

The desk-a login can insert and read tenant and nonce for its own tenant.
The test checks cross-tenant visibility and insert denial, blocks update,
delete and truncate, then runs the four-pool race under that login. The child
process receives NOSHASHI_DISPOSABLE_PG_PASSWORD only for this test.
Ordinary unit tests use a stub. After immediate shutdown and PostgreSQL
recovery, both committed claims must remain visible and the original nonce
must still be rejected. The harness stops the server and removes its cluster.

Reserve both loopback ports 55487 and 55488. The harness copies the stopped
cluster, then commits a new claim on the restarted primary. The restored
standby must reject writes and initially lack that claim. After enabling
streaming, the test requires both the original and newer claims within
15 seconds. It stops the primary before promotion and verifies that both
replays fail while a fresh claim succeeds. Both clusters are disposable.

This single-host exercise uses synthetic tenants and a quiet primary.
Two sampled claims cannot prove full replication. Keep review writes
disabled after a restore until the old writer is fenced and all acknowledged
claims are independently reconciled. Multi-host failover, automated fencing,
real staff identity, credential rotation and production isolation remain open.

### Approval ledger ordering

The approval snapshot must precede or share the validated transaction ledger.
At equal indices its hash must match, even when the current observation is newer.
A conflict returns HOLD without a receipt. A matching ledger cannot establish
the order of events within that ledger or authenticate a customer's approval.

When an RPC response includes tx_json, the gateway requires an object.
Any nested validation flag, ledger index or ledger hash must agree with
the outer validated report before the response can count toward corroboration.

### Signed exception evidence

The exception reviewer requires a signed positive delivered amount, matching
asset representation and explicit destination tag (null when absent).
Older destination-only receipts must be regenerated from verified observations.
Missing delivery evidence returns HTTP 422 before the approval RPC. The authenticated decision handler
also requires a distinct Ed25519 public SPKI PEM in
`NOSHASHI_INSTRUCTION_PUBLIC_KEY_PEM`. Legacy delivery-only attachments
cannot be approved through this path.

The instruction authority signs the SHA-256 hex digest of canonicalEvidence
over the following fields under `noshashi.case-payment-instruction.research.v2`.
Use the original authorized values and bind the nominated transaction hash.

- organizationId (lowercase UUID), caseId (exact stored case), policyReceiptDigest (uppercase hex)
- network (xrpl-mainnet), transactionHash (uppercase hex), source (approved sender), destination
- destinationTag (integer or null), asset (null for XRP or issuer and currency)
- value (exact normalized decimal string, in drops for XRP)

The handler reconstructs this payload from the stored organization and policy
receipt plus the verified delivery. A mismatch withholds the approval RPC.
This is a new research signature format. Separate keys do not establish
independent staff identities or signing time. No institutional signer is
connected. The proposed migration records both signer fingerprints and digests.

### Duplicate delivery metadata

A successful Payment requires delivered_amount. When DeliveredAmount also
appears, the gateway checks both fields within each provider response before
comparing providers. Native drops must match exactly. Issued quantities use
decimal text normalization and must agree on currency and issuer. Expanded
values over the reviewer's 180-character limit, missing primary evidence
and conflicting fields return UNKNOWN even when both providers agree.

### Payment source consistency

The gateway requires both providers to report the same source Account for a
Payment. If tx_json is present, duplicated transaction type, sender, recipient
and destination tag must agree with the outer response. Contradictions return
UNKNOWN. The report includes paymentSource for receipt integrity. This is an
observed address with a format check. No wallet ownership or authorization
is inferred. Case instruction v2 requires an exact source match.

### Case binding, replay protection and offline verification

The draft 20261226090000 migration reserves each transaction hash once per
organization, including prior verified audit entries. Invalid historical
records can block migration and need investigation. A refused decision
releases the provisional reservation. A successful decision retains it
after expiry. Reversals and legitimate re-use need separate policy review.
The v2 case path requires a nonempty case ID and signed sender. Legacy
proofs cannot authorize new closures. Existing case events are unchanged.
Deploying only the function or only the schema is unsupported.

For an offline check, export an object containing exception (the immutable
case request with id and evidence) and audit (the matching verification event).
Run the following with independently pinned public keys, never private keys.

    node scripts/verify-case-payment-archive.mjs bundle.json delivery.pem instruction.pem

A match verifies both signatures and the listed audit references. Unsigned
fields such as actor, event time and exception ID lack independent provenance.
The verifier establishes neither approval nor freshness. Store exports with
an independent custodian and verify retrieval separately. No external archive,
signer service or production migration has been configured.
