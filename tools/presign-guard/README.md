# NOSHASHI Pre-Sign Guard

A Fireblocks API Co-signer **Callback Handler** for XRP Ledger transactions.
The Co-signer calls it before every signature. It answers APPROVE, REJECT or
RETRY within the Co-signer's 30 seconds, and it logs a receipt for each answer.

The institution hosts it next to its Co-signer. NOSHASHI never receives a
request, a key or a decision. The guard cannot create a signature: it can
only withhold approval, and Fireblocks fails closed when it does.

## What it checks before a signature

| Check | What it refuses |
|---|---|
| **Is this the transaction being signed?** The XRPL signing hash is recomputed from `rawTx` or the XRP SDK's `unhashedTxPayload`. It is then compared with the hash the Co-signer was asked to sign, and with the destination, tag and amount Fireblocks shows. | A transaction that differs from what Fireblocks shows: the destination, tag or amount has been swapped. |
| **Who controls the account afterwards** | `SetRegularKey`, `SignerListSet`, `AccountDelete`, or `AccountSet` that disables the master key, unless the policy allows key changes |
| **The destination**, with the same screening as the NOSHASHI app | A destination on the OFAC SDN list or the scam registry, or funded by such an account up to three hops back; address poisoning (a lookalike of a known destination); a missing required tag; a payment too small to create the account |
| **Every issued-token amount** | A ticker from an issuer you don't accept (counterfeit RLUSD), a token you haven't listed, or an issuer under Global Freeze |
| **The ledger's own answer**: `simulate` on two servers run by different operators | Any transaction the ledger would refuse (`tec`, `tef`, `tem`) |

The direct pre-sign ledger reader is Mainnet-only: both configured HTTPS
providers must report network ID 0 and agree on the validated ledger
anchor before unsigned transaction simulation. Mainnet transactions must
omit the [NetworkID field](https://xrpl.org/docs/references/protocol/transactions/common-fields#networkid-field).
Different ports or a fully qualified trailing-dot hostname are not a second
provider; separate hostnames still do not establish operator independence.
Do not disable TLS certificate verification. Test-network reads belong to
the separately configured read-only monitor; never exercise the direct
guard against customer funds or signer enforcement until production gates
are approved.

A fact it cannot read (a server, the sanctions list or an issuer) means RETRY,
never a pass. The Co-signer retries every 3 minutes for up to an hour by default.

## Where it fits next to what you already run

Fireblocks Policy decides who may move which amounts to which whitelisted
destinations. Chainalysis KYT and Elliptic score sanctions and AML risk,
and Fireblocks can reject on their scores. **Keep both.** This guard covers
XRPL-specific checks that neither performs:

- it confirms the signed bytes match the transaction Fireblocks shows;
- it refuses key and signer-list changes;
- it checks token issuers by address, not by ticker;
- it reads issuer freeze state;
- it asks the ledger whether the transaction would succeed.

Transaction-simulation firewalls such as Blockaid, Hypernative and Blowfish
publish EVM and Solana support. We found no XRPL support from any of them
as of November 2026.

## Run it

Requirements: Node 22.6 or later, run from a checkout of this repository. It
uses only `ripple-binary-codec`, which is already a dependency.

1. **Keys.** Generate the handler's signing key. An ECDSA P-256 key needs
   Co-signer version 2026.08.19 or later; otherwise use RSA 2048.
   ```bash
   openssl ecparam -name prime256v1 -genkey -noout -out callback_private.pem
   openssl ec -in callback_private.pem -pubout -out callback_public.pem
   ```
   Give `callback_public.pem` to the Co-signer when you configure the
   Callback Handler. Export the Co-signer's public key from the Co-signer
   (see Fireblocks' maintenance guide) and save it as `cosigner_public.pem`.
2. **Policy.** Copy `policy.example.json` and fill it in. List your vault
   addresses in `sourceAccounts`, the issuers you accept per ticker in
   `acceptedIssuers`, and the destinations you pay in `knownDestinations`.
   Every field is required, so a missing one stops the guard from starting.
3. **Config.** Save this as `guard.config.json`:
   ```json
   {
     "listen": { "host": "0.0.0.0", "port": 8443 },
     "tls": { "cert": "server.crt", "key": "server.key" },
     "cosignerPublicKey": "cosigner_public.pem",
     "handlerPrivateKey": "callback_private.pem",
     "policy": "policy.json",
     "auditLog": "audit.jsonl",
     "servers": ["https://your-rippled-1:51234/", "https://your-rippled-2:51234/"]
   }
   ```
   Fireblocks requires HTTPS with a CA-signed certificate. You can leave out
   `tls` and terminate TLS in front of the guard instead.
   Without `servers`, the guard uses s1.ripple.com and xrplcluster.com, both on port 443. In
   production, use your own nodes.
4. **Start it.**
   ```bash
   node --experimental-strip-types tools/presign-guard/server.ts guard.config.json
   ```
   Point the Co-signer's Callback Handler URL at the base URL. The Co-signer
   adds `/v2/tx_sign_request` and `/v2/config_change_sign_request` itself.
5. **Roll out in observe mode first.** With `"mode": "observe"` the guard
   approves everything and records what enforce mode would have answered.
   Read the log for a week, tune the policy, then switch to `"enforce"`.

## Without Fireblocks: `POST /v1/check` and the command line

The same checks work with any signing setup: your own HSM or wallet
service, a custodian with no approval hook, or a script. Call the guard
just before you sign, and sign only on `APPROVE`.

```bash
curl -s https://guard.internal:8443/v1/check \
  -H "Authorization: Bearer $GUARD_TOKEN" -H 'content-type: application/json' \
  -d '{"tx_json": {...the unsigned transaction...}, "signingHash": "optional: the hash you are about to sign", "requestId": "your reference"}'
```

`tx_blob` (unsigned, hex, with or without the `53545800` prefix) works in
place of `tx_json`. Fields a ledger reply adds (`hash`, `ctid`, `date`,
`DeliverMax` and so on) are dropped before hashing, so a transaction copied
from an API reply hashes the same way it is signed. An already-signed
transaction is refused.

The answer includes:

- `action`, and `enforced` (what enforce mode decided);
- `reason`;
- `signingHash`;
- `ledgerIndex`;
- every finding;
- the receipt and its `receiptHash`.

The endpoint is off by default. Turn it on in the config:

```json
"check": { "enabled": true, "tokenEnv": "GUARD_TOKEN" }
```

`tokenEnv` names an environment variable that holds a bearer token of at
least 32 characters. The guard refuses to serve `/v1/check` beyond loopback
without one. A deployment that only uses `/v1/check` can leave out both
Fireblocks key paths.

From the command line, against live ledgers:

```bash
node --experimental-strip-types tools/presign-guard/check.ts policy.json tx.json
```

It prints the same answer and exits with 0 for APPROVE, 1 for REJECT and 2 for RETRY.

**Under load.** A transaction whose fee is below the network's current
fee is refused before the ledger evaluates it (`telCAN_NOT_QUEUE`). The
guard then simulates a copy at the open-ledger fee, so it still learns
whether the transaction itself would succeed, and records that the signed
fee is low. The signed transaction and its hash are not changed.

On 19 November 2026, at ledger 108439461, a 1 XRP payment to Bitstamp
behaved like this:

- **Without its tag:** refused, with `tecDST_TAG_NEEDED` on both servers.
- **With its tag:** approved, with `tesSUCCESS` at 5,041 drops after a first `telCAN_NOT_QUEUE` at 12.

## Ask Fireblocks Support to enable rawTx

A plain XRP transfer (the SDK's `xrpTransfer()`, or a transfer made in the
Console) carries no `unhashedTxPayload`. Its exact bytes reach the
Callback Handler only through `rawTx`, which Fireblocks enables per
workspace on request. Without it, the guard can screen Fireblocks'
destination and amount, but it cannot prove those are what is signed. With
`requireExactTransaction: true` it refuses such requests outright.

The guard accepts XRPL `rawTx` with or without the `53545800` signing prefix.
Fireblocks does not document which form it sends for XRP, so run observe mode
on a sandbox workspace before enforcing.

## Receipts and the audit log

Each decision is written to a receipt and appended to `auditLog` as one
JSON line. A receipt records:

- the request and transaction IDs;
- the signing hash;
- the answer, and what enforce mode would have answered;
- the finding IDs;
- the validated ledger index;
- the policy version and its SHA-256.

Each log line's SHA-256 includes the preceding hash. `verifyAuditLog()` checks
links and record content. Detecting a removed suffix or a deleted log requires
an independently retained checkpoint.
A REJECT's `rejectionReason` ends with the first 16 hex characters of the
receipt hash. Fireblocks doesn't store rejection reasons, so the log is the
record.

## What it does not do

- **Other chains.** It inspects XRP Ledger transactions only. For other
  assets it gives the answer set in `otherAssets`.
- **Hand a transaction to a person.** Fireblocks doesn't allow a Callback
  Handler to route a signing request to a Console user. Findings that need a
  person's judgment are therefore decided by `onReview`.
- **Replace your sanctions programme.** The OFAC check reads the SDN list's
  published XRPL addresses through the free NOSHASHI lookup. It doesn't
  resolve entities or names.

These are ledger facts read at signing time, not legal or compliance advice.

## NOSHASHI Protect diagnosis and signed assessment evidence (development branch)

`POST /v1/protect/diagnose` accepts the same unsigned transaction body as
`/v1/check` and inherits its opt-in and authentication settings. It returns
`action: "ADVISORY"`, an `assessedAction` reflecting enforce-mode policy,
`authorizationGranted: false`, findings, and remediation guidance. It never
grants permission to sign or modifies the payment.

For a private evaluation deployment, configure check.enabled and a strong
bearer token, use HTTPS, and optionally configure a **dedicated** Ed25519
evidence key. Generate it locally (never commit the private key):

```sh
umask 077
openssl genpkey -algorithm ED25519 -out passport_private.pem
openssl pkey -in passport_private.pem -pubout -out passport_public.pem
```

Add `"passportPrivateKey": "passport_private.pem"` to the local guard
configuration. Use a protected key directory and distribute the public
key through an authenticated, independent onboarding channel. Do not reuse
a wallet or custody signing key. Store signed assessment evidence with
appropriate access controls and retention limits; receipts contain
transaction metadata.

With evidence signing enabled, diagnosis returns `passportStatus: "signed"`
and a passport object. Without it, the response explicitly reports
`passportStatus: "not_configured"`. Signing failures return HTTP 503.
A decision deadline may return advisory retry without a passport.

To verify a saved passport JSON object using the repository module:

```ts
import { readFileSync } from "node:fs";
import { createPublicKey } from "node:crypto";
import { verifyPassport } from "./tools/presign-guard/passport.ts";

const trustedKey = createPublicKey(readFileSync("passport_public.pem"));
const passport = JSON.parse(readFileSync("passport.json", "utf8"));
if (!verifyPassport(passport, trustedKey)) throw new Error("Invalid evidence");
```

Verification establishes signature and receipt integrity under the supplied
trusted key. It does not establish settlement, accuracy of every upstream
fact, current authorization, insurance coverage, or beneficiary identity.
The passport is historical evidence; never treat it as a reusable approval.

Infrastructure reads use bounded failover and validated-ledger freshness
checks. Two distinct configured RPC origins must corroborate the same
ledger hash. This is not a validator-consensus proof; configure independently
operated endpoints on the intended network. Missing or conflicting evidence
requires retry in enforce mode. Observe mode is non-enforcing.

Release gates: verify CI, exercise actual RPC response shapes on testnet,
measure p50/p95/p99 end-to-end latency and outage recovery, review key
management and privacy, and complete a shadow-mode institutional evaluation.
No production latency guarantee or insurance claim is made.

## NOSHASHI Protect and Quantum Shield

Use Node 24 with OpenSSL support for ML-DSA and the X25519MLKEM768 TLS group.
Start with one institution per process and one audit writer. Obtain the
configuration and policy paths from your deployment operator. Keep signing
keys, checkpoints and audit data on separate mounts with distinct access.

An example configuration fragment for evaluation follows. Every referenced
path and environment variable must be provisioned by the operator.

```json
{
  "listen": { "host": "0.0.0.0", "port": 8443 },
  "tls": { "cert": "/etc/noshashi/tls.crt", "key": "/etc/noshashi/tls.key", "mode": "hybrid-required" },
  "policy": "/etc/noshashi/policy.json",
  "auditLog": "/data/protect.enc.jsonl",
  "auditEncryption": {
    "keyEnv": "PROTECT_AUDIT_KEY",
    "keyId": "audit-2026-12",
    "context": "opaque-deployment-audit-id"
  },
  "check": { "enabled": true, "tokenEnv": "PROTECT_GUARD_TOKEN", "requestsPerMinute": 120 },
  "passportMode": "hybrid-required",
  "passportPrivateKey": "/etc/noshashi/passport-ed25519.pem",
  "passportMlDsaPrivateKey": "/etc/noshashi/passport-mldsa65.pem",
  "quantumAssurance": { "tokenEnv": "PROTECT_ASSURANCE_TOKEN", "requestsPerMinute": 60 }
}
```

Generate dedicated evidence keys using a compatible OpenSSL and restrict the
files to the guard OS identity. Publish the matching SPKI public keys over
an authenticated onboarding channel. The audit key is a separate random
32-byte secret supplied in hex. The two bearer credentials must be distinct.

```sh
umask 077
openssl genpkey -algorithm ED25519 -out passport-ed25519.pem
openssl genpkey -algorithm ML-DSA-65 -out passport-mldsa65.pem
node tools/presign-guard/server.ts /etc/noshashi/guard.json
```

Hybrid-required TLS pins TLS 1.3 and X25519MLKEM768. Confirm the configured
client can negotiate that group before enabling the mode. If a reverse proxy
terminates TLS, enforce the group there and restrict the downstream listener.
Existing Fireblocks callbacks and conventional TLS remain available independently.
The certificate's authentication algorithm and XRPL account signatures are
separate from the hybrid TLS key exchange.

### Evidence API

| Endpoint | Credential | Response |
| --- | --- | --- |
| `POST /v1/check` | Guard bearer | Existing Fireblocks-compatible policy action, receipt and findings |
| `POST /v1/protect/diagnose` | Guard bearer | Advisory action, remediation and a Protection Passport when configured |
| `POST /v1/protect/reconcile` | Guard bearer | Match, exception or unresolved outcome, two-node evidence and an optional hybrid proof |
| `POST /v1/protect/quantum/assess` | Separate Assurance bearer | Signed assessment of submitted inventory and public certificates |
| `GET /healthz` and `GET /readyz` | Deployment network controls | Process state and local audit writer readiness |

Use the [OpenAPI definition](openapi.json) and [TypeScript client](client.ts) against the origin of your private guard. For reconciliation, send the transaction hash and the expected invoice reference, destination, optional tag and source, asset, and amount. Only the hash reaches the configured RPC nodes. A corroborated report requires both configured origins to agree on the validated ledger hash and payment observations. Operate or onboard independent nodes. The report does not certify that an internal credit was posted.

For single-signed XRPL mainnet payments, use the [review-to-settlement adapter](INTENT.md#from-review-to-delivery) to compare the ledger transaction with the recorded intent and passport. A separate provider observation can be verified in the sandbox. Without that evidence, off-chain credit remains unknown.

Run the separate [continuous payment monitoring worker](MONITORING.md) to retain changes to XRPL settlement observations and optionally send signed webhooks to a single operator-configured receiver.

The [shadow-mode pilot guide](PILOT.md) covers scoped access, the managed hybrid evidence broker, and export of signed checkpoints for an independent archive.

The [recovery coordination API](RECOVERY.md) uses linked monitoring watches to investigate suspected duplicate payments and missing deposits and retain a revision history.

The [Stellar settlement adapter](STELLAR.md) adds an opt-in read-only reconciliation route for supported XLM and USDC classic payments.

The assurance route accepts opaque inventory and asset IDs, the purpose,
asserted algorithm, optional data lifetime, declared TLS configuration and
one public PEM certificate per asset. It parses certificate fields offline
and never connects to supplied assets. The API rates are per single process.
Use upstream network policy and quotas for a production evaluation.

In hybrid mode, retain the entire response. Remove `hybridEvidence` and
pass the remaining report, proof, and expected purpose to
`verifyTrustedHybridEvidence()`. The evidence envelope binds its version,
purpose and trusted key pair into a SHA-512 digest of canonical JSON. Each
algorithm signs that digest as the message. It is separate from the version
2 Passport wire format, which signs its canonical payload directly. Use
`verifyTrustedHybridPassport()` for those passports. Use
`compareCryptoAssessments()` for two ordered, trusted reports from the same
inventory and policy. Revocation invalidates all signatures under that key.
Only a separately designed trusted timestamp and archival policy could
support an exception.

An enterprise adapter can implement `HybridEvidenceSigner` using HSM or
KMS operations for both algorithms. The verifier checks both outputs against
the published public keys before the API releases a report. The default
server uses local PEM keys. Qualify provider algorithms, availability,
timeouts and key isolation before replacing that provider. There is no
automatic fallback to a classical signature.

### Audit migration, checkpoints and rotation

1. Stop the single writer. Back up plaintext and policy files to a controlled
   location. Preserve logs subject to a retention hold.
2. Configure a **new** audit destination and a unique audit context. Supply
   the new key via protected secret delivery. Set restrictive directory
   permissions for the guard UID.
3. Run the offline migration. It validates the original chain, preserves
   entry hashes and refuses to overwrite an existing destination. Store the
   emitted checkpoint outside the audit writer's administrative domain.
4. Retrieve the latest verified checkpoint from your append-only control
   store. Provide its read-only path as `auditEncryption.checkpointPath`
   when starting the guard. Restart fails if the audit has fewer records or
   a different head at that checkpoint. An uncheckpointed tail remains
   outside the deletion protection window. Maintain a monotonic checkpoint
   history and protect it against deletion and rollback.
5. Rotate keys offline. Configure a new active `keyId` and key secret and
   add each retained prior key under `historicalKeys`. The guard can read old
   records only with their matching keys and context. Re-verify the chain
   before removing any key referenced by retained records.

```sh
node tools/presign-guard/audit-tool.ts migrate guard.config.json plaintext-audit.jsonl
node tools/presign-guard/audit-tool.ts inspect guard.config.json
```

Keep audit/checkpoint retention aligned with key retention and the agreed
incident evidence scope. If audit writing fails, the guard withholds approvals,
reports unready, and requires operator investigation and restart. On an
integrity failure, preserve the failed file and the highest trusted checkpoint
before restoring from an independently verified backup.

### Single-tenant container evaluation

The Protect CI job inventories the installed Debian and JavaScript packages, runs offline smoke tests, and scans each exact image ID with a checksum-pinned Grype binary. The minimal image and its Debian comparison image share a single advisory database snapshot. CI publishes both image inventories, findings, and advisory database metadata. The runtime installs the exact locked dependency closure of the Guard codec only, rather than the website dependency tree. The scan summary explicitly blocks production for High, Critical or Unknown matches. A manual Protect quantum evidence run with require_release_clearance enabled enforces that threshold against the exact candidate, after uploading findings. Passing the evaluation workflow does not imply production clearance. See [container security review](CONTAINER_SECURITY.md) and require independent review plus institution-side evidence before any production use.

The build applies Debian updates and installs locked production dependencies. The final image uses a digest-pinned Distroless Debian 13 base with the same Node executable and application dependencies from the build stage. It runs as UID and GID `1000` and ships without a shell or package manager. Use the documented Node commands and the container supervisor for operation and diagnostics. Build the comparison image with `--target debian-runtime`.

```sh
docker build -f tools/presign-guard/Dockerfile -t noshashi-protect:evaluation .
docker run --rm --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  --env-file /secure/path/protect.env -p 127.0.0.1:8443:8443 \
  --mount type=bind,src=/secure/path/config,dst=/etc/noshashi,readonly \
  --mount type=bind,src=/secure/path/state,dst=/data noshashi-protect:evaluation
```

Provision mounts so UID `1000` can read config and write audit
state. Keep the external checkpoint read-only to the writer. Use explicit
network egress policy and a single instance per audit file. Qualify image
digests, OS packages, backup and restore, secret delivery, health probes and
the institution's ingress before a pilot.

A registry behind an organization proxy can use the Docker build secret
`--secret id=registry_ca,src=/path/to/approved-ca.pem`. Registry cert
verification stays enabled, and the CA mount is limited to the build step.

On a Linux Docker runner with room to create a container, verify the built
image using Node 24 and OpenSSL. The test uses disposable credentials, a
read-only root filesystem, a temporary audit volume, and no external network.

```sh
node tools/presign-guard/docker-smoke.mjs noshashi-protect:evaluation --minimal
```

Run the following for additional local evidence.

```sh
npx tsc --project tools/presign-guard/tsconfig.json
npx vitest run --config tools/presign-guard/hybrid-vitest.config.mjs
node tools/presign-guard/benchmark.mjs
npm sbom --omit=dev --sbom-format=cyclonedx > protect-sbom.cdx.json
```

The [evaluation report](../../docs/security/PROTECT_ENGINEERING_REPORT.md)
records measured scope, acceptance criteria and outstanding controls.
