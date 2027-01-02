# Pilot delivery without hosting

NOSHASHI reviews the customer's payments on its own computer and hands over a
signed folder. The customer checks that folder offline. Nothing is deployed, and
no result authorizes a payment.

## 1. Create the signing key (once)

```sh
node scripts/pilot-key.mjs NEW_FOLDER
```

Run this on the operator's computer, in a terminal. It asks for a passphrase of 16
characters or more and writes two files:

- `signing-key.encrypted.json`: the private key, encrypted with scrypt and
  AES-256-GCM. Never send it to anyone.
- `public-key.pem`: safe to share.

It also prints the fingerprint. The command refuses to write inside a Git folder or
over an existing one. Keep a backup of the encrypted file on a separate drive. A
lost passphrase cannot be recovered.

## 2. The customer's instructions

```json
{
  "schema": "noshashi.pilot-instructions.research.v0",
  "cases": [{
    "reference": "INV-1001",
    "hash": "64 capital hex characters",
    "destination": "r...",
    "asset": { "issuer": "r...", "currency": "USD" },
    "value": "100.5",
    "destinationTag": null
  }]
}
```

For XRP, `asset` is `null` and `value` is in drops (1 XRP is 1,000,000 drops). Token
values have no trailing zeros. A file with an invalid case is refused and the case
is named. The limit is 500 cases.

## 3. Build the delivery

```sh
node scripts/pilot-delivery.mjs INSTRUCTIONS.json KEY_FOLDER NEW_DELIVERY_FOLDER [standard|ripple]
```

`standard` reads through InFTF and Honeycluster, `ripple` through InFTF and Ripple.
Both must agree. The command runs the customer's check before it finishes.

| Outcome | Meaning |
| --- | --- |
| `MATCH` | Both providers show the instructed recipient, asset, exact amount and tag |
| `EXCEPTION` | The payment failed, differs, or its transaction is claimed by more than one case. The reasons are listed |
| `UNKNOWN` | The evidence was missing or the providers disagreed |

For tokens, `controlStatus` says whether the issuer, recipient and trust-line settings
were also read at the payment's ledger. A `MATCH` compares the payment only. Read
`settingsOn` for settings such as a freeze or clawback.
The verifier checks the issuer address format on both the instruction and the receipt,
even when controls are unavailable. This format check does not establish ownership.
For corroborated controls, `trustLineAuthorized` reports the line flag and
`issuerAuthorizationConditionMet` reports whether the issuer either does not require
authorization or has authorized that line. Both fields are null for `UNKNOWN` and
`NOT_APPLICABLE`. Neither field grants permission to move funds.

## 4. The customer's check

The customer needs Node.js 20 or later and these items:

1. The delivery folder.
2. Its own copy of the instructions.
3. `scripts/pilot-verify.mjs`, a single file with no packages.
4. The public key, with its fingerprint confirmed by phone or in person.

Items 3 and 4 must arrive separately from the delivery. A delivery cannot vouch for
its own key.

```sh
node pilot-verify.mjs DELIVERY_FOLDER INSTRUCTIONS.json PUBLIC_KEY.pem FINGERPRINT
```

The check needs no network. It confirms the signature, refuses missing, changed or
extra files, confirms that every instruction is answered, and works out each outcome
again from the recorded evidence. System files such as `.DS_Store` are ignored.

## Replacing the key

Create a new key folder and confirm the new fingerprint with the customer. Earlier
deliveries still verify with the old public key. If the old private key may have
leaked, tell the customer to stop trusting it, including for earlier deliveries:
the format has no trusted timestamp or revocation list.

## Rehearsal of 26 December 2026

[`docs/evidence/pilot-delivery-rehearsal-2026-12-26.json`](../evidence/pilot-delivery-rehearsal-2026-12-26.json)
covers 200 consecutive mainnet payments from ledger 109249335 plus five deliberate
mistakes, signed with a throwaway key and checked in a separate folder with
networking removed.

- 191 cases matched, 13 were exceptions and one was UNKNOWN, all as expected. Four
  of the exceptions are correct payments that a deliberate mistake also claimed.
- Settings were corroborated for all 26 token payments that have them.
- The untouched delivery was accepted. All nine altered or mismatched versions were
  refused.

```sh
node scripts/pilot-rehearsal.mjs OUT.json START_LEDGER_INDEX [COUNT]
```

## Limits

- Instructions came from the transactions themselves. No customer has used this.
- The signature shows who produced the files. It does not prove ledger consensus.
- The creation time comes from the operator's computer.
- Delivery files contain the customer's instructions in readable form. Agree on how
  they are sent and deleted.
- The rehearsal used the `ripple` pair. The `standard` pair was not reachable from
  the test environment.

## Sender-specific reconciliation

Use schema `noshashi.pilot-instructions.research.v1` and add a required
`source` classic XRPL address to every case when the expected payer account
matters. Supply the original instructions independently to the verifier.
A different sending account returns SOURCE_DIFFERS on successful payments.
Missing source evidence on an observed payment yields UNKNOWN. The v0 format
remains readable with sourceRequired false and cannot establish the sender.
An account match establishes neither the identity of its controller nor
permission to release funds. All deliveries remain on HOLD.

## Consistency of signed controls

For corroborated token controls, the offline verifier requires both account
roots and the trust line to agree with the payment ledger hash and index.
It checks holder, issuer, currency, freeze settings, deposit authorization,
clawback and the issuer authorization condition against the nested records.
A mismatch refuses the delivery even if the signing key is trusted. This
checks internal consistency only. Independent ledger replay remains separate.

## Recheck a public token payment

Run `node --test scripts/pilot-replay.test.mjs` for recorded evidence only.
For a read-only historical check against InFTF and Ripple, run
`NOSHASHI_LIVE_PILOT_REPLAY=1 node --test scripts/pilot-replay.test.mjs`.
This sends public fixture identifiers only. PAY-0043 at ledger 109249335
must match the recorded payment and nested controls. Unavailable evidence
fails the live test. The changed-sender case reuses the responses locally.
The key is temporary and no payment is authorized. Both tests passed
December 27, 2026. This checks one historical payment, not operator identity
or the present state of the accounts.

## Provider profiles

The builder accepts only the configured standard and ripple endpoint pairs.
It refuses substituted endpoints before any lookup. The offline verifier
checks the ordered profile labels even for an entirely UNKNOWN delivery.
Corroborated issuer and destination account roots must each report two
sources. Signed labels alone cannot establish which servers were contacted.
Use the separate live replay for that check.

## Cross-delivery review

Call `verifyDeliveryHistory(entries, publicKeyPem, expectedFingerprint)` from
pilot-verify.mjs with at least two {folder, instructions} entries under one
trusted key. Supply independently retained instructions for each folder.
Invalid deliveries throw. Repeated transaction hashes, including retries
and unknown results, require review. NO_REPEAT_IN_SUPPLIED_HISTORY covers
only the supplied set. This does not reserve transactions or authorize release.

## Optional persistent duplicate check (Node 24)

Use one private local directory outside Git per institution. Initialize once
and retain the printed ID separately. Use the same database across key rotations.

    node scripts/pilot-register.mjs init /private/claims.db
    node scripts/pilot-register.mjs record /private/claims.db ID FOLDER INSTRUCTIONS.json PUBLIC.pem FINGERPRINT

Use independently retained instructions and trusted public key and fingerprint.
Only signed v1 matches with known or inapplicable controls are recorded.
A single duplicate, even with a changed reference, rolls back the entire batch.
Treat any error as HOLD. Never initialize a replacement to work around a missing
registry. Restore and reconcile the original before resuming. Back up the
database securely. It retains transaction hashes, delivery IDs and key IDs.
RECORDED means local deduplication only. It does not clear freeze or policy
checks, authorize payment or prevent rollback of the database by its owner.
Separate copies cannot coordinate. No hosted API or payment path invokes this CLI.

### Check after an interrupted recording

    node scripts/pilot-register.mjs check /private/claims.db ID FOLDER INSTRUCTIONS.json PUBLIC.pem FINGERPRINT

This read-only check verifies the signed delivery again, then compares every
transaction hash, delivery ID and signing key ID in one database snapshot.
CLAIMS_CONFIRMED covers these fields only. It cannot prove that the original
files were retained. Missing or conflicting claims return HOLD. Investigate
before retrying. Concurrent writers wait up to three seconds for a lock
and fail closed on timeout. A duplicate remains an error even after a check.

## Shared claims evaluation

The optional scripts/pilot-shared.mjs adapter verifies signed v1 deliveries
before one atomic insert. Use one dedicated non-owner login per institution
across all its reviewers, with membership in pilot_recorder only. Supply the
expected role name, trusted key, fingerprint and dedicated autocommit pool
from trusted server configuration. Never accept a pool, file path, login or
trust anchor from an untrusted request. Use a private, immutable input snapshot.
A duplicate aborts the batch. The adapter reports PAYMENT_ALREADY_RECORDED only
when PostgreSQL identifies a unique violation on pilot_review.claims for
claims_pkey or, in reviewed mode only, reviewed_payment_once. This identifies
a conflict somewhere in the batch. It cannot confirm which rows were previously
recorded. Other constraints or missing database error fields yield
CLAIMS_UNCONFIRMED. Treat HOLD as unresolved, including a lost
commit response. Reconcile before retrying. RECORDED never authorizes payment.

On Linux with Node 24, pg 8.23.1 and PostgreSQL server tools available
through pg_config, run `bash docs/evaluation/test-pilot-claims.sh` from
the repository root as a non-root user. The runner starts a disposable
cluster with TCP disabled and a private Unix socket. It requires two tests
to pass. Two independently signed deliveries compete for one payment.
The winning delivery must survive a rejected mixed batch, and a different
institution must be unable to read or delete its claim. The second test uses a simulated reviewer session and checks
that PostgreSQL reports a missing reviewed writer (42883), the adapter
returns HOLD and no direct claim appears. Both tests use
recorded ledger responses and exercises the database directly.

For the manual opt-in test use a disposable, empty local PostgreSQL cluster on
127.0.0.1 port 56439, database postgres, with pg 8.23.1 available to Node 24.
As the scratch owner run docs/evaluation/pilot-claims.sql once, then
CREATE ROLE pilot_a LOGIN IN ROLE pilot_recorder and likewise for pilot_b.
Run NOSHASHI_SCRATCH_CLAIMS=1 node --test scripts/pilot-delivery.test.mjs
with isolated test authentication, then discard the cluster.
The script is outside migrations. No hosted endpoint, production grants,
replication, independent retention or synchronization with SQLite are provided.
Direct database writers remain trusted. Verify institution identity and
authorization separately before any integration.

## Authenticated case-review adapter (evaluation only)

Call recordReviewedPayment(exceptionId, {asCaller, resolveReviewer}) in
scripts/pilot-shared.mjs from a trusted server. Only the exception UUID may
come from the request. Use a fresh caller-scoped Supabase client with the
same immutable session for getUser, current aal2 and the row-level-security
read of noshashi.policy_exceptions. Never use a service client for this read.

resolveReviewer receives actor, organizationId and exceptionId. The adapter calls
it before loading a delivery and again after the final session and case checks.
Use a fresh permission lookup on each call. Return the same dedicated pool
instance and unchanged identity, requester, institution and signing keys.
A revoked or unavailable grant, changed binding or key rotation returns HOLD
before the write. A grant can still change after this check. External
authorization does not participate in the database transaction. Independently
verify current membership and recording permission and return these identifiers,
canRecord true, the original requester UUID, evidencePem and instructionPem,
the trusted delivery pem and fingerprint, the institution role and its pool,
and loadDelivery() returning a private immutable folder and independent
instructions. Deny on missing data. Never expose recordShared as a route.

Only one v1 case per delivery is supported. Its reference must equal case_id.
The transaction hash and signed evidence digest must match the stored payment
verified by reconcileCasePayment. Requesters cannot record their own case.
Recording is separate from the approval RPC and does not approve a payment.
The host must handle authorization changes between the read and write.
The session and grant resolver are mocked in tests. The scratch test uses
real database roles. No live identity provider, route or migration is enabled.

### Independent reviewer identity

The caller-visible exception must include requested_by. Missing or malformed requester UUIDs, self-review, and disagreement with the trusted reviewer grant all return HOLD before any claim is written. Staging schema inspection confirmed the UUID column and insert policy binding it to auth.uid(). This inspection does not establish a successful MFA session or a deployed claims store.

### Loopback MFA integration

Use only a clean, disposable, single-user Linux x64 checkout with Node 24, curl, openssl, and unused loopback ports 56439, 59997 and 59998. The temporary PostgreSQL cluster trusts local connections. Run unprivileged. Never use a shared runner or existing database.

Install pg@8.23.1, @embedded-postgres/linux-x64@19.0.0-beta.20, @supabase/auth-js@2.121.0, @supabase/postgrest-js@2.121.0 and otpauth@9.6.0 locally without saving or updating the lockfile. Extract the verified upstream Supabase Auth v2.200.0 amd64 archive (including migrations) and PostgREST v18.0 linux-static-x86-64 archive into an empty scratch/ directory. Run `bash docs/evaluation/local-review.sh` from the root. The harness starts local services, generates an ephemeral JWT secret and removes the cluster on exit.

The synthetic account must stop before case lookup at AAL1, complete a TOTP challenge, see no unrelated case through PostgREST, record the assigned signed fixture once and reject replay. The disposable schema mirrors the staging is_org_member visibility predicate and has_org_role lookup. Only the synthetic compliance role can record in this test. Check that a different organization cannot reach grant resolution, a viewer can see the case but cannot record, and downgrade and membership deletion take effect on the same MFA session. The role choice is a test fixture. Institution-specific authorization and trusted key selection remain host responsibilities. It does not validate hosted organization membership, staging schema exposure or payment authorization. Run separately from the scratch claims suite.

### Restricted single-case read candidate

In an empty disposable PostgreSQL database run docs/evaluation/reader-fixture.sql, pilot-reader.sql and reader-check.sql in that order from the same directory. Never install the fixture on a hosted project. Its role lookup and JWT are simulated. The candidate uses caller privileges, existing RLS, a single exception UUID, MFA and an independent compliance reviewer. Only the seven fields used for reconciliation are returned. Null or error means HOLD. This grants no recording or payment authority.

Before any hosted installation confirm institutional role approval, actual auth helpers and grants, and test with a live staging session. The adapter calls public.pilot_review_case using a request-scoped caller client with the same session for Auth and PostgREST. Missing RPC, denial and null results hold without a direct table fallback. The loopback harness exposes only public and uses a synthetic host grant after database authorization. No hosted switch is enabled.

### Access changes during review

After verifying the delivery, the adapter rechecks the caller identity, AAL2 and the complete single-case response before submitting a claim. Loss of access, changed evidence or a failed reread returns REVIEW_UNVERIFIED. The loopback test downgrades a reviewer during delivery loading and checks that no claim was inserted. The disposable loopback harness installs pilot-reviewed-write.sql after the reader. The reviewed path requires a dedicated autocommit login in pilot_review_host only, separate from the direct pilot_recorder example above. A database administrator binds that login to one organization. Do not share it with other organizations or grant direct insert privileges. Missing writer support fails closed.

The writer checks the login binding, compliance membership, independent requester, transaction hash and exact case snapshot under shared row locks in the insert statement. Tests change membership, evidence context and tenant mapping after the last RPC, then check that a competing role change times out while a successful test transaction is held open. The rollback in this lock test is deliberate. Normal use requires autocommit.

This is a same-database evaluation fixture only. The trusted host still supplies reviewer identity, checks MFA and verifies signatures. Auth session revocation and external grant changes are outside the SQL transaction. Never expose this function to API clients. Hosted membership row policies, least-privilege role provisioning, stable login lifecycle, external authorization and independent review require separate validation before use.

### Writer row isolation

The evaluation writer requires row security on both organization_members and policy_exceptions. Its policies use the original database login's organization binding for case and membership locks, and limit membership reads to compliance reviewers. The lock policies reject updated row versions. The loopback harness probes the writer role independently of the function joins with a second organization and a viewer. Keep the writer role NOLOGIN and never grant it to the host. Before any hosted use, review inherited grants and overlapping policies separately. This fixture does not install hosted permissions.

### Replay protection during login rotation

The reviewed writer converts a fresh, empty claims fixture to reviewed-only use. It removes direct recorder access and requires a non-null organization UUID from the locked binding. The unique organization and transaction hash pair survives a change of database login. The original login remains on the claim and its existing uniqueness check still applies. Never reuse logins across organizations. The adapter requires the returned organization to match the case before reporting RECORDED.

The loopback test moves the binding to a second login, checks that the former login loses access and verifies that the replacement receives PAYMENT_ALREADY_RECORDED with exactly one original claim remaining. This is not an upgrade script for populated databases. Historical claims require independently verified ownership mapping and reconciliation before any migration. Never clear history to enable installation.

### Offline receipt and provider checks

The standalone verifier requires the issuer, destination and RippleState observations to name the same two providers as the transaction, in either order. Missing sources, disagreement codes or independent authentication claims invalidate corroborated controls. The embedded v0 receipt remains an unsigned digest even inside a signed delivery. Altered receipt metadata and contradictions between the XRPL result code and disposition invalidate the delivery. Treat verification errors as HOLD. These checks establish internal consistency only and cannot independently confirm what a provider returned.

### RPC response boundaries

Payment, AccountRoot and RippleState lookups accept a direct result or a single RPC wrapper. When a result is nested, the outer object may carry transport metadata such as the request ID. Repeating ledger identity, validation, transaction or ledger entry fields outside the result makes the observation ambiguous even when values agree. The lookup discards it. Without two usable observations the affected fact stays UNKNOWN and cannot support a reviewed claim.

### Conflicting control representations

For account_info, the pinned AccountRoot Flags field remains mandatory. If the provider includes account_flags, any supplied destination tag, authorization, global freeze, deposit authorization and trust-line clawback booleans must agree with the corresponding bits. Missing optional summaries do not supply defaults. A malformed summary or a contradiction invalidates that provider observation. A RippleState reply must supply one JSON entry, without a competing binary entry or an outer ledger_entry. In either failure case, the affected controls remain UNKNOWN until two usable observations agree.

### Legacy payment review preflight

Before testing a hosted write, confirm the reviewer is distinct from the requester and has an active MFA session. Check that a fresh case includes a nonblank case ID, a corroborated sender in the receipt and a separately signed v2 instruction binding that sender to the case, organization and policy digest. Presence alone does not verify signatures. If any element is missing, leave the case on HOLD. Never infer the sender, assign an ID retroactively or sign on behalf of the institution. Use a newly issued evaluation case and confirm one claim on first submission and no additional claim on replay.

### Unambiguous delivered assets

The pilot accepts XRP drops or an issued amount with exactly currency, issuer and value. An MPT issuance ID mixed into an issued amount invalidates that observation, including when it appears only in the duplicate DeliveredAmount metadata. Two identical malformed replies still produce UNKNOWN. The offline verifier and institutional case reader also reject extra fields in normalized amount and asset objects, even with a valid signature. Multi-Purpose Token payments remain outside this evaluation.

### Tracing a reviewed claim

In a fresh disposable reviewed database, the insert copies the reviewer account ID from the locked compliance membership and the exception ID and payment evidence digest from the locked case. Retain these identifiers as sensitive review data. The digest identifies the payment evidence, separate from the policy receipt digest. Login rotation and duplicate submissions leave the original attribution intact.

The host confirms all three fields against the authenticated actor, requested exception and verified receipt before reporting RECORDED. Missing or inconsistent fields mean HOLD with CLAIMS_UNCONFIRMED. An autocommit write may already have succeeded. Reconcile the original claim with the database owner before retrying.

The host supplies the reviewer identity. The row alone cannot prove who used the session or establish that an external grant remained active after the final check. This fixture grants no hosted access or payment authority. Do not backfill old claims from current membership.

### Issued currency identity

Use the three-character form for standard currencies such as USD. The pilot excludes 40-digit hexadecimal codes beginning with 00, including all zeros and padded standard codes. Matching provider replies cannot establish payment or trust-line authorization for these inputs. The offline verifier and case reader reject them even when signed. Nonzero first bytes such as the RLUSD fixture remain supported.

### Conflicting ledger fields

Payment, AccountRoot and RippleState checks use the validated result as the ledger reference. Nested objects can omit the ledger fields. If present, validation must be true and the index and hash must match the result. Hash comparison ignores letter case. A nested RPC error, second result, transaction or metadata object makes that observation unusable even if both providers repeat it. An unavailable control stays UNKNOWN and cannot support a reviewed claim.

### Exact issued amounts

The [XRPL token amount encoding](https://xrpl.org/docs/references/protocol/binary-format) uses a normalized 16-digit mantissa and an exponent from −96 through 80. The smallest positive delivery is 1e−81 and the largest is 9.999999999999999e95. Instructions and signed evidence use plain decimal strings. Provider replies can also use scientific notation.

The pilot never rounds an amount to fit. For example, 12345678901234560000 is representable because the trailing zeros only change the scale. 1.0000000000000001 is not. Even matching provider replies yield UNKNOWN for such amounts. The offline and institutional reviewers reject those receipts regardless of signature.

### XRP drop limits

The pilot accepts positive whole drops through the [XRPL maximum](https://xrpl.org/docs/references/protocol/data-types/currency-formats) of 100000000000000000 drops, inclusive. It compares decimal strings without converting to floating point. A delivery one drop above the limit returns UNKNOWN even if both providers agree. The instruction reader and receipt reviewers reject it. Passing this format check alone does not establish available funds or settlement.

### Institutional review before signing

The case reviewer checks delivery evidence from a host lookup even when no expected payment was supplied. A successful payment with a destination requires a valid tag or explicit null and an exact XRP or issued delivery. Extra asset identifiers, impossible quantities, amounts without a recipient and deliveries attached to failed transactions stop review before receipt creation or attestation. The verdict stays HOLD. A receipt without an instruction comparison does not establish a match.

### In-flight instruction changes

The batch builder takes a private copy of the submitted instructions before reviewing the first payment. Every lookup, comparison, signature and final file check uses that copy. Editing the original array or a nested asset does not change a pending delivery. Submit corrections as a new review and retain the original instructions for independent verification.

Institutional review also snapshots requests without instruction signatures before waiting for ledger data. A request that cannot be copied returns HOLD before lookup. Copying an instruction does not authenticate it or authorize a payment.

### Transaction result consistency

The gateway emits an empty transaction reason list for `tesSUCCESS` with `SUCCESS`. A finalized `tec` failure has disposition `FAILED` and exactly one reason equal to its result code. Institutional review withholds the receipt on missing or conflicting reasons. A signed attachment can support a case payment only for consistent success. Offline verification rejects inconsistent or nonfinal results even when the digest and delivery signature verify. These checks concern transaction evidence. The case can still report exceptions such as a different delivered amount.

### Automated reviewer rehearsal

The Linux case-review job checks pinned SHA-256 digests before extracting Auth and PostgREST and uses PostgreSQL from pg_config when the embedded binaries are absent. Use only an isolated, single-user runner. The fixture trusts loopback database connections and creates disposable credentials. The test must finish the MFA branch and report one pass. A skipped test or mock-only run fails this step. Only failure locations are printed from the test log.

This exercises TOTP, a caller-scoped case read, database role checks, signed evidence, reviewer attribution and duplicate rejection. The grant resolver and organization data are synthetic. Hosted identity, role provisioning, institutional approval and retention remain separate checks.

### Conflicting delivery evidence

If either provider reports a failed Payment with a `delivered_amount` or `DeliveredAmount` field, that observation is unusable. Without a consistent pair after retries the batch reports UNKNOWN and omits the transaction receipt. A corroborated failure without those fields remains a PAYMENT_FAILED exception. Offline verification requires a delivered amount exactly when the receipt describes a successful payment to a recipient. Re-signing contradictory evidence does not make it valid.

### Provider diagnostics

For CORROBORATED controls, the standalone verifier requires the destination and issuer AccountRoot observations and the RippleState observation to each contain one OBSERVED result per transaction provider, with empty reason lists. Order is irrelevant. Missing, duplicate, unknown or conflicting results invalidate the delivery even if its signature verifies. Recollect incomplete evidence before relying on it.

The shared control attestation module used by Node and the Academy workstation also checks all three observations whenever diagnostics appear. For compatibility it still accepts the older form with no diagnostics anywhere. That form cannot establish per-provider diagnostic coverage or satisfy the standalone delivery check.

The shared module checks consistency before a control attestation is signed or verified. This does not authenticate RPC providers or authorize a payment. Regenerate Academy from source with `npm run site:academy` when the shared module changes.

### RippleState balance currency

When a provider includes Balance, its currency must match both limit currencies and the requested asset. Three-character codes are case-sensitive. Hexadecimal letter case is immaterial. A malformed or conflicting currency at either source leaves controls UNKNOWN even when both sources repeat the same error. A transaction can still MATCH the payment instructions. That result grants no authorization.

The parser continues to accept flag-only observations with both limits and no Balance. It does not verify the balance amount or use the balance issuer to determine which party set a flag.

### Case snapshots and claim confirmation

The reviewer copies the caller-visible case before resolving permissions. If the original response changes during that lookup, the recorder returns HOLD before loading delivery files. It verifies the signed instruction against the copy and compares a fresh case read with that same copy before submitting the claim.

Both recording paths require an actual returned row for each expected transaction. A matching row count with missing entries yields HOLD with CLAIMS_UNCONFIRMED. A write may already have committed. Reconcile the registry before retrying.

### Transaction metadata consistency

Only the transaction result's `meta` object can supply `TransactionResult`, `delivered_amount` or `DeliveredAmount`. The gateway rejects those fields on the wrapper, result itself or nested transaction. Requested payment amounts remain separate from delivered quantities.

Metadata may omit validation and ledger identifiers. When present, validation must be true, ledger height and hash must agree with the validated result, and the transaction hash must match the request. An error or conflicting pin at either provider leaves the payment and its controls UNKNOWN. The signed batch reports that uncertainty without issuing a payment receipt.

### Unambiguous JSON files

The delivery, verification and registration commands require UTF-8 payment instructions with unique field names within each object. The verifier applies the same rule to the signed manifest and case files, including nested evidence. Escaped and literal spellings of the same name count as duplicates. A valid signature cannot resolve conflicting values.

For programmatic use, call `parsePilotJson(readFileSync(path))` on the original file before passing instructions to the pilot functions. A previously parsed object cannot reveal discarded duplicate fields.

### Gateway and provider JSON

The local autopsy gateway and the AccountRoot and RippleState lookups import the byte parser from `scripts/pilot-verify.mjs`. Keep that file alongside the gateway scripts. The offline verifier still works alone.

The gateway rejects ambiguous request JSON with HTTP 400 before any lookup. Each bounded provider response must also be valid UTF-8 with unique field names per object. Even identical replies from both providers cannot confirm an ambiguous observation. If retries yield no usable transaction pair, the batch reports UNKNOWN without a receipt. If only the control lookups fail, the transaction comparison remains available and controls stay UNKNOWN.

### Partial AccountRoot settings

A pinned RippleState observation alone cannot establish complete controls. Destination DepositAuth and issuer AllowTrustLineClawback and RequireAuth must each be explicit booleans. Missing or malformed settings leave the lookup PARTIAL_CORROBORATED even when both providers observed the line. Case review retains freeze and unmet authorization warnings, stays on HOLD and does not attest partial controls. The pilot delivery reports UNKNOWN controls if no complete observation is available after retries. A payment comparison can still MATCH.

### Provider checks before case review signing

For an issued payment with a verified destination, the case reviewer checks complete controls against the transaction receipt even when no signing key is configured. The receipt must match the reviewed transaction and requested hash. Destination, issuer and RippleState observations must each identify the same two providers and ledger as the payment, with successful diagnostics from both providers. Provider order may differ.

Missing diagnostics or conflicting evidence returns HOLD with CONTROL_EVIDENCE_UNAVAILABLE, no control summary and no control attestation. This does not change verification of older archived attestations. A receipt digest alone does not authenticate a provider.

The Node case reviewer snapshots the request before review and passes a separate copy to the review callback. It copies the returned transaction and receipt before starting ledger lookups, then copies the control observations before checking and returning them. Editing the original objects cannot correct a mismatched request or supply a missing receipt during lookup. An uncloneable request returns HOLD with CASE_REVIEW_UNAVAILABLE before either callback runs. Use plain data records and keep signing keys and database connections in the trusted options.

### Reviewer identity across sessions

The evaluation reader returns the database caller’s auth.uid() as reviewer_id. The host requires that ID to match the authenticated user before resolving permissions and checks the entire snapshot again before recording. The writer compares the snapshot with the locked compliance member’s ID and case. Missing or different reviewer IDs produce HOLD. Use matching reader, host and writer versions in a disposable environment. The writer still trusts the host to perform authentication and MFA checks. This does not establish hosted readiness.

### Transaction type agreement

For fresh lookups, each provider must supply a transaction type in the transaction
object. The gateway requires an uppercase initial followed by letters or digits
and compares the two names exactly, including for non-payments. Payment must use its exact capitalization. A missing,
malformed or conflicting type leaves the payment UNKNOWN without a receipt.
This checks naming and agreement only. It does not validate every transaction
type against a registry or retroactively recheck archived deliveries.
