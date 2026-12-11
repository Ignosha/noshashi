# Protect shadow-mode evaluation

Run one Guard and monitoring store per institution. Assign a service identity, encrypted volume, listener, key pair, audit context and receipt verification trust set to that installation. Use synthetic transactions and accounts for the first run. The operator owns the signer sandbox, RPC selection, HTTPS receiver and network policy.

## Limit the authority of a pilot

Set `shadowOnly: true` in the Guard configuration. `/v1/check` and authenticated transaction-signing callbacks return `RETRY` even when the policy assessment would allow the test case. Configuration-signing callbacks return `REJECT`. Use `/v1/protect/diagnose` to review the policy result and its signed passport. Configure callbacks only in the signer's authorized sandbox. A signer that interprets the callback differently or runs without a callback needs a separate acceptance test.

Opt into institutional API credentials with `check: { "enabled": true }`, `scopedAccess`, and `auditEncryption.context` equal to `scopedAccess.institution`. Keep the legacy token settings out of a scoped installation. Fireblocks-compatible callbacks retain their separate JWT key pair. Bind scoped listeners to `127.0.0.1` or `::1` on a trusted host, or configure TLS for the service. Keep health endpoints behind deployment ingress policy as appropriate.

`scopedAccess` contains `institution`, optional `requestsPerMinute` (default 60), and `keys`. Each key has an operator-assigned `id`, `role`, `digest`, and `expiresAt` in ISO 8601 UTC with milliseconds. Generate a token using a cryptographically random 32-byte value encoded as unpadded base64url with the prefix `nshp_`. Store `accessDigest(institution, token)` from [`api-access.ts`](api-access.ts) in the configuration and deliver the token to its holder through your approved secret distribution channel. Keep IDs stable for the same credential during restarts. Give replacement credentials new IDs and remove revoked digests from the config before restarting. Provision distinct keys for each integration. Limits are enforced per key and process.

| Role | Routes |
| --- | --- |
| `signer` | `POST /v1/check` |
| `analyst` | `POST /v1/protect/diagnose`, `POST /v1/protect/reconcile` |
| `assurance` | `POST /v1/protect/quantum/assess`, with hybrid signing configured |
| `monitor_reader` | Monitor history, watches, queue and dead-letter reads |
| `monitor_operator` | Monitor reads, watch creation, pause and resume |

Clients authenticate with `Authorization: Bearer …`. Institution and role come from server configuration. Separate service instances can run on isolated hostnames or ports. Shared databases, distributed quotas and a hosted identity or key-admin console require a separate deployment design and validation.

## Connect an institution-operated evidence broker

Set `passportMode: "hybrid-required"` and configure `managedEvidenceSigner` with an absolute `socketPath`, matching `institution`, `keyPairRef`, `ed25519PublicKey`, and `mlDsa65PublicKey`. The last two values are PEM file paths for independently verified public keys. The default `timeoutMs` is 3000, with an allowed range of 100–5000. Keep the evidence private keys in the broker's custody. This setting uses a different trust boundary from the signer callback and storage-encryption keys.

The connector sends `POST /v1/hybrid-sign` over a Unix-domain socket. The JSON request contains `schema` (`noshashi.protect.signer/1`), `institution`, `keyPairRef`, `purpose`, and base64url `message`. The broker returns `200` with exactly usable `ed25519` and `mlDsa65` values, each an unpadded base64url signature over the decoded message. Ed25519 signatures are 64 bytes and ML-DSA-65 signatures are 3,309 bytes. The Guard verifies both results against the configured keys before release. A timeout, rejected request or invalid signature withholds evidence.

`quantum-assurance`, `settlement-reconciliation`, and `audit-checkpoint` pass a purpose-bound, 64-byte digest as the literal message to sign. `protection-passport-v2` passes the actual canonical passport payload for backwards-compatible verification. The broker should validate that payload's version, key references, schema and `authorizationGranted: false`. Treat the payload and its receipt as sensitive. Restrict filesystem access to the socket and its parent, and pin its mount to the intended service identity. The broker must enforce institution, purpose and key-pair allowlists and apply independent quotas and audit logging. Use separate evidence keys from asset-signing keys. All broker tests use locally generated synthetic keys. A customer KMS/HSM supporting both algorithms must be validated with its real adapter and custody procedures.

## Archive a signed audit checkpoint

Run `node tools/presign-guard/audit-tool.ts attest GUARD_CONFIG` from a controlled operator process. It authenticates the current encrypted chain against the configured earlier `checkpointPath`, if present, then emits the checkpoint and a hybrid proof. Verify the proof with `verifyHybridEvidence("audit-checkpoint", checkpoint, hybridEvidence, trustedPublicKeys)`. If the signing pair has rotated, use the institution's trusted registry and revocation policy.

Publish the signed envelope to an independently administered immutable store. Scope versions to the institution and log, enforce increasing counts at the publishing boundary, and reject a different hash for the same count. Give the Guard read-only access to the latest independently verified checkpoint through `checkpointPath` and withhold startup if that reference is unavailable. The checkpoint detects deletion or truncation through its retained record. Plan the publishing frequency around the tolerated uncheckpointed tail and test restoration from the independent store. The `attest` command prepares the artifact for the operator's publisher.

## Exercise and accept the pilot

1. Replay representative payment, policy change, partial payment, malformed input, evidence outage and duplicate callback cases with the institution's synthetic accounts. Record both the assessment and the actual signer result. Require zero approvals through this shadow listener.
2. Create a monitor watch and observe a synthetic match or exception. Verify the raw webhook signature, stable receipt ID, HTTPS transport and receiver deduplication. Query the same watch through a separate institution's API and verify isolation.
3. Revoke an evaluation credential and rotate the evidence key pair in the broker. Verify expected trust for historical receipts and check the same procedure after a backup-and-restore exercise.
4. Record measured alert latency, queue behavior and audit-checkpoint retention. Obtain independent review and owner approval before enabling enforcement.
