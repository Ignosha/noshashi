# Private managed Guard evaluation

Use this profile to test the custody and transport boundaries of **one institution** with synthetic data. The only evaluation scopes are `assess` and `diagnose`. Neither can authorize a payment. This service has no Fireblocks callbacks, signer-facing scope, public intake, monitoring or payment execution. Run a separate [monitor](MONITORING.md) if approved. XRPL and Stellar account signatures remain unchanged.

## Provision the isolated test host

1. Select a dedicated Linux host with local POSIX storage, Docker Compose v2, a maintained Node 24 build supporting ML-DSA-65 and X25519MLKEM768, and a reviewed, locally available image. Verify its digest, SBOM and CI results. This profile is evaluation-only; unresolved High, Critical or Unknown scan findings block production. Retain the latest exact-image scan and follow the [container review](CONTAINER_SECURITY.md). Keep the fixed C.UTF-8 locale and empty catalog/locale search overrides, and do not enable verification bypasses or accept user-supplied process environment variables. Never use a floating tag for an institution. Validate the actual network namespace and firewall. Only the host loopback listener should be reachable.
2. Prepare an absolute `GUARD_ROOT` outside the checkout. Create `config`, `broker`, `archive` and `data` beneath it. UID 1000 needs read access to the first three and exclusive ownership of `data` with mode 0700. Use an encrypted, quota-monitored local disk. Use no NFS or shared replicas for SQLite. The archive is an independently administered mount. The operator separately enforces retention, access control and disaster recovery.
3. Copy [managed.example.json](managed.example.json) to `config/managed.json` and [policy.example.json](policy.example.json) to `config/policy.json`. Review the policy and replace all trial identifiers consistently. The zero checkpoint is for first initialization only. For a restore, obtain the most recent independent pin before starting. Never reset the floor to work around a failure.
4. Provision a server certificate with the intended hostname, private TLS key, one dedicated client CA, and the authorized broker's two independently authenticated public key files. Put them under `config` as named in the example. Each client needs a separate short-lived client certificate and a scope-limited bearer. Enforce certificate lifecycle and revocation at the institution. This listener checks the CA chain and certificate validity, with no online revocation lookup or token-to-certificate binding.
5. Mount a unique random 32-byte AES key encoded as 64 hex characters at the configured path. Use regular, single-link files owned by the service with mode 0400 for the TLS key and AES material. Keep all configuration read-only to the process. AES keys enter process memory. External custody in this profile applies to evidence signing. For rotation, use a new key ID and file, keeping the previous ID and file in `auditEncryption.historicalKeys`. Never configure both environment and file sources for a key.
6. Mount the institution's Unix socket at `broker/agent.sock` and enforce broker ACLs and purposes per the [broker protocol](PILOT.md#connect-an-institution-operated-evidence-broker). Boot requires a successful synthetic challenge over both signing formats. Keep production keys, wallets and transactions out of this evaluation.

## Start and verify

Set `GUARD_ROOT` and `GUARD_IMAGE` in the operator shell. From the checkout, initialize the registry once under the service identity. Issue a short evaluation through a private output location and transfer the token through an approved secret channel.

```sh
node tools/presign-guard/evaluation-cli.ts "$GUARD_ROOT/data/access.sqlite" trial-a init
node tools/presign-guard/evaluation-cli.ts "$GUARD_ROOT/data/access.sqlite" trial-a issue assess 1 5 10 "$GUARD_ROOT/data/one-time-token"
docker compose -f tools/presign-guard/managed.compose.yml config --quiet
docker compose -f tools/presign-guard/managed.compose.yml up -d --pull never
```

Remove the token staging file after handoff. Follow [evaluation operations](PILOT.md) for live rotation and revocation. The equivalent Node entry point inside the prepared filesystem is `node tools/presign-guard/managed-guard.ts /etc/noshashi/managed.json`. The generic Guard refuses this profile.

Use an OpenSSL 3.5+ client with a trusted server CA, dedicated client identity and matching DNS name. Replace the example name with the server SAN. Run from the host.

```sh
printf 'GET /readyz HTTP/1.1\r\nHost: trial.internal\r\nConnection: close\r\n\r\n' |
  openssl s_client -quiet -verify_return_error -verify_hostname trial.internal \
    -connect 127.0.0.1:8443 -servername trial.internal -tls1_3 -groups X25519MLKEM768 \
    -CAfile server-ca.pem -cert client.pem -key client.key
```

Require HTTP 200. Repeat without the client identity and with a classical-only group, expecting handshake failure. Exercise the [API contract](openapi.json) with a synthetic inventory and verify both proof signatures against the pinned registry. Reject missing credentials and wrong scopes. Confirm a second instance on the same audit volume cannot start. Retain sanitized test evidence.

The Compose network is internal. The template omits network data providers, so a valid payment diagnosis should return advisory RETRY. Do not expose a real transaction on the public sandbox. For a separately approved connected evaluation, arrange private egress filtering and supply exactly two distinct HTTPS XRPL hosts in `servers` plus an HTTPS `noshashiApi` base. Independently verify operator separation, network identity and permission to transmit unsigned transaction contents and public addresses. Hostname checks cannot prove independent ownership.

## Connect the Node SDK

Use [createManagedClient](managed-client.ts) with Node 24 on the trusted client host. Load secrets from the client secret manager and obtain public pins and the exact policy file independently from the operator. Keep the client TLS identity separate from the server key and both evidence keys. Pass only the scope needed by this process.

```ts
import { createManagedClient } from "./managed-client.ts";
import { randomUUID } from "node:crypto";

const sdk = createManagedClient({
  baseUrl: "https://trial.internal:8443", ca: serverCaPem, cert: clientPem, key: clientKeyPem,
  policyHash: approvedPolicyFileSha256, pairs: trustedEvidencePairs, revoked: revokedFingerprints,
  assuranceToken: evaluationToken,
});
const result = await sdk.assess({
  inventoryId: randomUUID(),
  assets: [{ assetId: "trial", purpose: "transport", algorithm: "rsa" }],
});
```

PEM values are Buffers. Supply a `TrustedHybridPair[]` and a set of revoked SHA-256 key fingerprints. For payment advice, supply a separate `guardToken` and call `sdk.diagnose({ tx_json })`. The client generates its own fresh request ID, verifies the exact signing hash and policy, and returns only the signed passport. It recomputes the inventory assessment against the submitted input at the reported time. Generate a new inventory ID for each independent observation to distinguish identical requests. Synchronize clocks within five seconds. Only active trusted pairs are accepted. Missing proofs, wrong responses, untrusted keys or non-200 responses throw. Hold and investigate any such error. Neither response conveys execution authority.

## Operate and restore

- Probe `/readyz` over mutual TLS and alert on 503, quota pressure, evidence errors, disk usage, signer failures and checkpoint lag. Liveness alone is insufficient. Socket presence cannot prove the broker is responsive. Run authorized signed canaries as well.
- The managed writer holds an exclusive SQLite transaction on a private sidecar. Never delete that file to reclaim a lease. Terminate and investigate a stuck writer. A changed or missing local audit file latches the writer unavailable until an operator verifies the encrypted chain and restarts.
- Follow the [archive protocol](CHECKPOINT_ARCHIVE.md). Publish, verify and independently pin the new floor regularly. Live archive checks reverify after directory metadata changes and retain the highest observed floor in memory. In-place generation edits can escape this signal until replay. Require immutable generation files, independent retention and a scheduled full verification. A restart can only rely on the independently persisted floor. Unpublished history remains at risk. Replay reads the log into memory, so measure startup, refresh latency and peak memory at the approved retention volume before admission.
- Stop admissions, drain requests and stop the writer before restoring. Preserve suspect media, recover keys, log and archive from independent backups, then verify the restored head against the externally retained checkpoint. Reissue access from a fresh registry to avoid resurrecting revoked tokens. Repeat all transport, scope, revocation, backup and failure drills. Roll back to a reviewed compatible image and retained policy without lowering key or checkpoint policy.
- A successful fixture run cannot establish managed hardware custody, operator independence, webhooks, incident response or production availability. Require actual host evidence and independent review before expanding access.
