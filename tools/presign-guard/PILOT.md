# Protect shadow-mode evaluation

For a dedicated institution-operated shadow evaluation, see the [mutual TLS and managed broker deployment guide](MANAGED_HOST.md).

Run one Guard and monitoring store per institution. Assign a service identity, encrypted volume, listener, key pair, audit context and receipt verification trust set to that installation. Use synthetic transactions and accounts for the first run. The operator owns the signer sandbox, RPC selection, HTTPS receiver and network policy.

## Limit the authority of a pilot

Set `shadowOnly: true` in the Guard configuration. `/v1/check` and authenticated transaction-signing callbacks return `RETRY` even when the policy assessment would allow the test case. Configuration-signing callbacks return `REJECT`. Use `/v1/protect/diagnose` to review the policy result and its signed passport. Configure callbacks only in the signer's authorized sandbox. A signer that interprets the callback differently or runs without a callback needs a separate acceptance test.

Opt into institutional API credentials with `check: { "enabled": true }`, `scopedAccess`, and `auditEncryption.context` equal to `scopedAccess.institution`. Keep the legacy token settings out of a scoped installation. Fireblocks-compatible callbacks retain their separate JWT key pair. Bind scoped listeners to `127.0.0.1` or `::1` on a trusted host, or configure TLS for the service. Keep health endpoints behind deployment ingress policy as appropriate.

`scopedAccess` contains `institution`, optional `requestsPerMinute` (default 60), and `keys`. Each key has an operator-assigned `id`, `role`, `digest`, and `expiresAt` in ISO 8601 UTC with milliseconds. Generate a token using a cryptographically random 32-byte value encoded as unpadded base64url with the prefix `nshp_`. Store `accessDigest(institution, token)` from [`api-access.ts`](api-access.ts) in the configuration and deliver the token to its holder through your approved secret distribution channel. Keep IDs stable for the same credential during restarts. Give replacement credentials new IDs and remove revoked digests from the config before restarting. Provision distinct keys for each integration. Limits are enforced per key and process.

| Role | Routes |
| --- | --- |
| `signer` | `POST /v1/check` |
| `analyst` | `POST /v1/protect/diagnose`, `POST /v1/protect/reconcile`, opt-in Stellar preflight and settlement |
| `assurance` | `POST /v1/protect/quantum/assess`, with hybrid signing configured |
| `monitor_reader` | Monitor history, watches, queue and dead-letter reads |
| `monitor_operator` | Monitor reads, watch creation, pause and resume |
| `recovery_reader` | Recovery case summaries, evidence and revision history |
| `recovery_operator` | Recovery reads, opening cases, and recording review, refresh and closure actions |

Clients authenticate with `Authorization: Bearer …`. Institution and role come from server configuration. Separate service instances can run on isolated hostnames or ports. Shared databases, distributed quotas and a hosted identity or key-admin console require a separate deployment design and validation.

## Run a time-limited evaluation

The website branch preview offers three fixed, synthetic GET examples under
`/api/v1/protect/sandbox?scenario=missing-tag`, `?scenario=disagreement` and
`?scenario=inventory`. The preview build signs the examples with disposable
software keys. Anyone who can reach this preview can inspect the examples.
Verify both signatures using the sample public keys for a consistency check.
Keep those keys outside every trusted registry. The preview accepts no
transaction submissions or customer data.

For private submissions, operate a dedicated Guard per institution on Node 24.
Use a private service-owned directory on local storage. Set `shadowOnly: true`,
`check: { "enabled": true }`, `passportMode: "hybrid-required"`, and configure
the hybrid broker or a separate evaluation key pair. Set the encrypted audit
context to the same institution. Replace static `scopedAccess` with this field
on the evaluation instance.

```json
"evaluationAccess": { "institution": "trial-a", "database": "/data/trial-a/access.sqlite" }
```

Use a dedicated loopback listener or TLS. Omit callbacks and Stellar settings.
Ledger reads stay offline until both `servers` and `noshashiApi` are explicitly
configured. For network exercises set both to institution-approved sandbox
sources and enforce an egress allowlist. With sources offline a well-formed
XRPL transaction receives an advisory retry. Inventory assessment runs locally.

Run these commands as the operator. Initialize once before starting the Guard.
Issue each token to its own new file in a mode 0700 directory outside the
repository. Use your approved secret delivery channel and remove the handoff
copy afterwards. Only the digest is stored in the registry.

```sh
install -d -m 0700 /data/trial-a /data/handoff
node tools/presign-guard/evaluation-cli.ts /data/trial-a/access.sqlite trial-a init
node tools/presign-guard/evaluation-cli.ts /data/trial-a/access.sqlite trial-a issue diagnose 24 10 200 /data/handoff/diagnose.key
node tools/presign-guard/evaluation-cli.ts /data/trial-a/access.sqlite trial-a issue assess 24 10 200 /data/handoff/assess.key
node tools/presign-guard/evaluation-cli.ts /data/trial-a/access.sqlite trial-a list
node tools/presign-guard/evaluation-cli.ts /data/trial-a/access.sqlite trial-a rotate OLD_ID /data/handoff/replacement.key
node tools/presign-guard/evaluation-cli.ts /data/trial-a/access.sqlite trial-a revoke REPLACEMENT_ID
```

Each token permits exactly one route, diagnosis or inventory assessment.
Arguments after scope specify hours (1–168), requests per minute (1–60),
and lifetime requests (1–10,000). An admitted request consumes quota before
body validation. Rotation carries forward expiry and consumption. The list
reports timestamps in Unix milliseconds and cumulative consumption per
credential lineage. Avoid summing replaced records. Revocation takes effect
at the next authorization check. Requests already admitted can finish.

Registry loss makes readiness and authenticated requests return 503.
Restore service with a new empty registry and reissue authorized evaluations
after checking the incident. Restoring an older registry could resurrect a
revoked token. Keep the operator CLI off the public network. Protect the
database and audit directory with service identity and volume controls.

## Connect an institution-operated evidence broker

Set `passportMode: "hybrid-required"` and configure `managedEvidenceSigner` with an absolute `socketPath`, matching `institution`, `keyPairRef`, `ed25519PublicKey`, and `mlDsa65PublicKey`. The last two values are PEM file paths for independently verified public keys. The default `timeoutMs` is 3000, with an allowed range of 100–5000. Keep the evidence private keys in the broker's custody. This setting uses a different trust boundary from the signer callback and storage-encryption keys.

The connector sends `POST /v1/hybrid-sign` over a Unix-domain socket. The JSON request contains `schema` (`noshashi.protect.signer/1`), `institution`, `keyPairRef`, `purpose`, and base64url `message`. The broker returns `200` with exactly usable `ed25519` and `mlDsa65` values, each an unpadded base64url signature over the decoded message. Ed25519 signatures are 64 bytes and ML-DSA-65 signatures are 3,309 bytes. The Guard verifies both results against the configured keys before release. A timeout, rejected request or invalid signature withholds evidence.

`quantum-assurance`, `settlement-reconciliation`, `stellar-settlement-reconciliation`, `stellar-preflight`, `audit-checkpoint`, and `audit-checkpoint-extension` pass a purpose-bound, 64-byte digest as the literal message to sign. `protection-passport-v2` passes the actual canonical passport payload for backwards-compatible verification. The broker should validate that payload's version, key references, schema and `authorizationGranted: false`. Treat the payload and its receipt as sensitive. Restrict filesystem access to the socket and its parent, and pin its mount to the intended service identity. The broker must enforce institution, purpose and key-pair allowlists and apply independent quotas and audit logging. Use separate evidence keys from asset-signing keys. All broker tests use locally generated synthetic keys. A customer KMS/HSM supporting both algorithms must be validated with its real adapter and custody procedures.

### Test the broker before admitting a pilot

Run `node tools/presign-guard/broker-check.ts /etc/noshashi/shadow.json`
with the institution's authorized test broker and independent public key pins.
The command checks the shadow profile and requests signatures on a synthetic
inventory and a refusal passport sharing a fresh identifier. It exercises
digest signing and canonical payload signing. It verifies both algorithms
before printing the report, proof, passport and local round-trip timings.
A transport error, missing signature or key mismatch fails the command.

Retain the output in the evaluation evidence store. Compare both key IDs
with the approved test registry, confirm the broker audit entries, then
repeat after rotation and after disabling the old pair. The command cannot
establish hardware custody, the provider's operating controls or institutional
approval. Exercise checkpoint and settlement purposes separately.

## Archive a signed audit checkpoint

Run `node tools/presign-guard/audit-tool.ts attest GUARD_CONFIG` from a controlled operator process. It authenticates the current encrypted chain against the configured earlier `checkpointPath`, if present, then emits the checkpoint and a hybrid proof. Verify the proof with `verifyHybridEvidence("audit-checkpoint", checkpoint, hybridEvidence, trustedPublicKeys)`. If the signing pair has rotated, use the institution's trusted registry and revocation policy.

Use the [checkpoint archive runbook](CHECKPOINT_ARCHIVE.md) for a separate publisher, hybrid-signed predecessor links, and Guard startup from a read-only archive mount. The legacy `attest` and `checkpointPath` flow remains available for installations with an external publisher.

## Exercise and accept the pilot

1. Replay representative payment, policy change, partial payment, malformed input, evidence outage and duplicate callback cases with the institution's synthetic accounts. Record both the assessment and the actual signer result. Require zero approvals through this shadow listener.
2. Create a monitor watch and observe a synthetic match or exception. Verify the raw webhook signature, stable receipt ID, HTTPS transport and receiver deduplication. Query the same watch through a separate institution's API and verify isolation.
3. Revoke an evaluation credential and rotate the evidence key pair in the broker. Verify expected trust for historical receipts and check the same procedure after a backup-and-restore exercise.
4. Record measured alert latency, queue behavior and audit-checkpoint retention. Obtain independent review and owner approval before enabling enforcement.
