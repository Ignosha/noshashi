# Research evidence receipts and detached attestations
Status: deterministic prototype. Implementation: scripts/evidence-receipt.mjs. Tests: scripts/evidence-receipt.test.mjs.

This research format accepts only a non-simulated VERIFIED_FACT Autopsy report with validated=true, a pinned ledger index/hash, and two named corroborating RPC sources. It canonicalizes JSON by sorting keys and records a SHA-256 digest. The verifier detects local modifications to the receipt's evidence. It cannot prove that an issuer, institution, RPC provider or NOSHASHI actually authored the evidence. Any attacker who can replace both evidence and digest can create a different internally consistent unsigned receipt.

The digest receipt declares signed=false and independentlyAuthenticated=false. It must never be called cryptographically signed, notarized, immutable, legally sufficient, or independently verified. UNKNOWN, simulated, and unvalidated inputs are rejected.

A local case reviewer can opt in by passing an Ed25519 private `KeyObject` as the server-side `attestationKey` option. The case response includes a detached `evidenceAttestation`. The underlying receipt retains its original format. Invalid signing configuration keeps the case on HOLD and returns `EVIDENCE_ATTESTATION_UNAVAILABLE`.

Call `verifyEvidenceAttestation(receipt, evidenceAttestation, trustedPublicKey)` with the expected Ed25519 public `KeyObject` obtained independently. The envelope's `keyId` is the lowercase SHA-256 fingerprint of the DER-encoded SPKI public key. The signature is unpadded base64url over UTF-8 canonical JSON containing the schema, algorithm, key ID and evidence digest. The verifier reapplies receipt eligibility, checks the digest and requires a signature from the expected key.

For a successful issued-asset payment with corroborated and transaction-bound controls, the composed reviewer also emits a separate `controlAttestation`. Call `verifyControlEvidenceAttestation(receipt, controls, controlAttestation, trustedPublicKey)`. This signature uses the same envelope layout with schema `noshashi.control-attestation.research.v0`. The signed digest is SHA-256 over canonical JSON containing `transactionDigest` and `controls`. Changes to either invalidate it. Transaction and control signatures are not interchangeable.

The attestation covers the transaction report. The separate control attestation binds the observed flags and provider diagnostics to the transaction receipt. Caller-supplied approvals, current policy, case verdict, tenant identity and event time remain outside both statements. The local tests and live smoke use ephemeral keys. A commercial implementation still requires managed key custody, rotation and revocation, actor and tenant binding, replay controls, durable append-only persistence, retention controls and independent review.

No API endpoint, signing key, billing or production storage is enabled by this prototype.

## Offline composed-control verification

`npm run evidence:verify-controls -- --input ARCHIVE.json --public-key TRUSTED.pem`
performs a read-only offline check of a composed
`noshashi.case-ledger-controls.research.v0` archive. The public key must be
obtained independently; a key bundled beside an archive is not a trust anchor.
The verifier requires both the transaction evidence attestation and the
transaction-bound control attestation to match that Ed25519 key. It rechecks
the receipt, validated XRPL mainnet success, AccountRoot/RippleState schemas,
provider identities, pinned ledger coordinates and summarized freeze and
authorization flags. Missing, malformed, contradictory, modified or
differently signed evidence exits unsuccessfully.

A successful result is labeled `VERIFIED_EVIDENCE` and always returns
`authorizationGranted: false`. It does not authenticate the surrounding case
snapshot, approval actors, tenant, policy, current ledger state, legal effect,
or deployment. The command is an offline research verifier, not a production
Ledger Desk integration or case authorization service.

The live XRPL smoke workflow also serializes a composed review of a historical
issued-asset payment and checks it with the offline verifier. It asserts that
the archived evidence matches the expected transaction and pinned ledger,
returns no authorization, and fails verification under a second public key.
Both keys are ephemeral test keys.

Ledger Desk offers the same read-only check inside Investigations under
**Verify an XRPL control archive**. Choose the archive and a separately
obtained public-key PEM file. The workstation checks both signatures locally
using Web Crypto and displays the transaction, ledger index and signer
fingerprint. A browser without Ed25519 support reports the archive as
unverified. This independent check creates no case event and does not link
the evidence to the selected case.

The Intel macOS CI job runs a Playwright WebKit walkthrough of the Ledger
Desk panel with an ephemeral signed fixture. It checks the displayed ledger
and signer fingerprint, then changes a signed freeze observation and checks
that the panel clears the old result and reports the archive as unverified.
The walkthrough runs in a browser on the CI runner. A native app walkthrough
on the target Mac remains a separate acceptance check.

The draft CI run also builds an Intel `NOSHASHI.app`, checks the packaged
bundle identifier and executable architecture, and verifies its ad hoc
signature. This step keeps its output on the runner and disables updater
artifact generation. Distribution signing, notarization, and a launch on
the target Mac are separate checks.

### Installed Intel Mac acceptance

From the Ledger Desk draft checkout on the target Intel Mac, run:

```sh
npm ci --no-audit --no-fund
APPLE_SIGNING_IDENTITY=- npm run tauri:build -- --bundles app \
  --target x86_64-apple-darwin --config '{"bundle":{"createUpdaterArtifacts":false}}' -- --locked
node scripts/prepare-control-archive-acceptance.mjs ./control-archive-acceptance
```

The app is under `src-tauri/target/x86_64-apple-darwin/release/bundle/macos/`.
Open that local test app and navigate to **Investigations → Verify an XRPL
control archive**. Use `synthetic-public-key.pem` with both archives below.
The generator creates a new folder and emits only the public test key.

1. Check `synthetic-signed.json`. Expect signature verification and the
   transaction hash, ledger index and signer fingerprint printed by the generator.
2. Switch to `synthetic-altered.json`. The old result should clear. Click Verify
   and expect **Archive unverified**.

3. Record the commit, macOS version, and observed results for both cases.
   These fixtures are synthetic and intended solely for acceptance testing.
The local kit regression runs with `node --test scripts/verify-control-archive.test.mjs`. It checks both files and refuses output folder reuse. It does not run the installed app.

## Control flag consistency

Control attestation creation and verification require explicit boolean summary
flags that match their attached observations: destination tag requirement,
issuer global freeze and RequireAuth, and trust-line freeze and authorization.
The derived authorization condition must equal
`!issuerRequireAuth || trustLineAuthorized`. Missing or contradictory flags fail
with `INCONSISTENT_CONTROL_EVIDENCE` during signing, and verification returns
false. This validates internal consistency; provider corroboration and signer
trust remain separate requirements. Regression coverage exercises missing,
null, string and opposite values for each of the six summary fields.

Control attestation creation and verification require a current `noshashi.xrpl.trustline.corroborated.v1` observation. The older interpretation could mistake an owner reserve flag for issuer authorization. Legacy control attachments retain only the interpreted flags, so regenerate them from the pinned RippleState evidence before signing. Transaction-only receipts and attestations remain verifiable under their original rules.

## Deep-freeze consistency

The control attestation also requires `issuerDeepFrozen` and `holderDeepFrozen`
to be explicit booleans matching the attached corroborated trust-line
observation. Missing, malformed, or contradictory deep-freeze flags prevent
signing and make verification return false, including when the supplied
signature is cryptographically valid. Existing receipts without these fields
must be regenerated from complete corroborated evidence before control
attestation verification can succeed. All four matching boolean combinations
remain eligible for an evidence attestation; a signature records evidence and
does not grant payment permission or clear a freeze.

## Sparse-array rejection

Canonical evidence rejects JavaScript arrays with missing elements. Previously,
a one-element sparse array could canonicalize to `[]`, making its digest
indistinguishable from an empty array. Creation now rejects that input and
verification returns false for an altered receipt containing missing elements.
Dense JSON arrays, including explicit `null` elements, retain their existing
encoding. Regression coverage includes leading holes, multiple holes and
receipt substitution without changing the digest.

Control attestations require the transaction and each pinned AccountRoot and RippleState observation to identify the same two evidence providers. Missing, duplicate or mismatched provider labels invalidate a control attestation.

The SQL case-binding suite exercises a proof from a different case with the same subject, transaction hash and key ID but a different attached evidence digest. The approval RPC must reject the proof, leave the request pending and create no verification audit event. The transaction signature authenticates the report independently of case identity.

The Node endpoint regression runs the actual decision handler with an authenticated reviewer and synthetic Supabase responses. A valid receipt for another destination gets HTTP 422 without calling the approval RPC. A matching receipt is forwarded with the selected exception ID and authenticated actor. Hosted authentication and persistence require a separate staging check.

### Archive CLI trust file

Supply exactly one independently trusted Ed25519 SPKI public key in a
PUBLIC KEY PEM block. The CLI accepts LF and CRLF and checks the decoded
key against its canonical encoding. Private keys, concatenated blocks and
extra non-whitespace text fail verification. Use only synthetic keys for tests.

Ledger Desk also rejects noncanonical public-key base64 padding bits before
Web Crypto import. This prevents alternate text encodings of identical key
bytes from passing the panel while failing the CLI.

Pinned AccountRoot and RippleState lookup identifiers must be strings.
Array-wrapped addresses, currencies and hashes return UNKNOWN before RPC.

### RPC failure handling

AccountRoot and RippleState checks accept direct results or a single RPC
wrapper. If present, status must be success at both levels. Error fields,
nested results and explicit null results invalidate the observation even
when ledger fields otherwise match. A single invalid observation leaves
the pair UNKNOWN with null control flags.

Transaction evidence uses the same RPC checks. Every supplied transaction
hash at the result and tx_json levels must match the requested hash.
Lookup requires two distinct provider labels and HTTPS hostnames before
sending requests. Different hosts alone cannot establish independent
ownership or consensus. Run node --test scripts/autopsy-gateway.test.mjs.

Institutional case review checks the mainnet network label and pairs
tesSUCCESS with SUCCESS and finalized tec-class results with FAILED before
issuing a receipt. A failed transaction can document failure only. Missing or
contradictory outcomes leave the case on HOLD without a receipt.

The shared v0 receipt verifier requires the original disclaimer and exact
JSON field set. Store annotations outside the receipt. Additional claims such
as authorizationGranted are rejected even when the evidence digest matches.
