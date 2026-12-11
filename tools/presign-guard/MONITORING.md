# Protect continuous payment monitoring

The Node.js 24 worker polls known XRPL payment hashes and records changes in corroborated settlement observations. Run it beside the existing Protect guard with a separate service identity and storage volume. Each database has one institution, one XRPL network and, optionally, one operator-selected HTTPS receiver. The worker has no HTTP listener or signer access.

## Set up an isolated evaluation

Create a local directory with mode `0700`, owned by the service user. Put the config in a trusted directory and make it writable only by root or the service user. Provision an independent 32-byte evidence key as 64 hex characters in a file with mode `0600`. If using a receiver, provision a second random 32-byte HMAC key and share it through a secure channel. Keep both key files outside the database backup location. Use two RPC operators that report the configured `server_info.info.network_id` on every poll. XRPL Mainnet reports `0` and Testnet reports `1`.

Example `/etc/noshashi/monitor.json` with placeholder endpoints. Remove the `webhook` member for a history-only evaluation.

```json
{
  "tenant": "institution-test",
  "database": "/var/lib/noshashi/monitor/monitor.sqlite",
  "networkId": 1,
  "xrpl": ["https://first-node.example/", "https://second-node.example/"],
  "evidenceKeyId": "monitor-01",
  "evidenceKeyFile": "/etc/noshashi/monitor-key.hex",
  "webhook": {
    "endpoint": "https://receiver.example/protect-events",
    "secretFile": "/etc/noshashi/webhook-key.hex"
  }
}
```

In a private request file, supply `transaction_hash` and `expectation` as for the [reconciliation API](openapi.json). Optional fields are `interval_seconds` (15–3600, default 60), `lifetime_seconds` (at least one interval, up to 30 days, default seven days) and `notify` (`off` by default, `all`, `review` for review and high severity, or `high`). Only the hash goes to the RPC nodes for transaction lookups. Invoice references, amounts and addresses stay out of webhook payloads.

```sh
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json add /private/watch.json
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json tick
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json list
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json history SUBSCRIPTION_ID
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json queue
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json dead-letters
```

Use `run` under your service supervisor for continuous polling with graceful shutdown. The Protect container can run the same worker with `--entrypoint node` and the arguments `tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json run`. Mount a writable, local database directory owned by the image's UID 1000 and separate read-only config and key mounts. `pause ID` stops new checks and delivery claims. Requests already sent can still reach the receiver. `resume ID` re-enables unexpired watches. Expiry stops new observations, while already queued deliveries for unpaused watches continue through the retry policy.

## Interpret observations

| Observation | Severity | Meaning |
| --- | --- | --- |
| `MATCHED` | `info` | Both nodes agree on the validated ledger and relevant payment evidence, and the payment matches the asserted expectation. |
| `EXCEPTION` | `high` | Both nodes agree on the validated evidence, which triggers a settlement finding such as a destination tag mismatch or an underpayment. |
| `UNRESOLVED` | `review` | The network or settlement evidence is unavailable, insufficient or conflicting. Investigate before relying on the payment. |

The worker records the first observation and material changes, including recovery from `UNRESOLVED`. It ignores changes limited to close-time display formatting. A missing payment hash in an RPC response may reflect retention or an outage. A match only covers the caller's assertions and the corroborated ledger observations. Beneficiary ownership, off-chain credit, execution authority and finalized payment reversal are outside these findings.

## Receiver contract

The worker POSTs an authenticated `noshashi.protect.monitor-event/1` JSON event. It includes a stable UUID `id`, `subscriptionId`, `networkId`, millisecond `observedAt`, `severity`, `status`, `findings`, and nullable `ledgerHash`, `observationHash`, and `receiptHash`. The last field is a digest of the reconciliation response for that observation when available. Fetch a separate Protect reconciliation receipt when an institutional workflow requires signed evidence. Webhook authentication uses HMAC-SHA-256 and has its own key.

1. Keep the raw request bytes. Reject missing or duplicate `x-noshashi-timestamp` and `x-noshashi-signature` headers, oversized requests, and timestamps more than five minutes from receiver time. The sender signs the UTF-8 prefix `noshashi.protect.webhook/1\n<unix-seconds>\n` followed by the original body. The signature header is `v1=` followed by the lowercase hex digest. [`verifyMonitorWebhook`](monitor.ts) verifies the signature in constant time.
2. After authentication, validate the schema and use `id` as a unique key scoped to the configured sender. Atomically insert that key and commit the receiver's action or enqueue it durably. Return `2xx` after the commit. On a previously committed ID, return `2xx` without repeating the action. Keep delivered IDs for at least the receiver's replay window after the last accepted attempt, extending retention to cover the sender's maximum retry horizon and expected service outages. Durable deduplication covers replays within the timestamp acceptance window.
3. Handle duplicate and out-of-order delivery. Observation and outbox insertion commit together. The worker tries each event up to five times, with backoff of 15, 30, 60 and 120 seconds after known failures. It reclaims expired 30-second leases and records a dead letter when attempts are exhausted or the last attempt's result is unknown. An acknowledgement lost after the receiver commits can cause a repeat delivery of the same ID.

The receiver is set in the operator's config and bound to the database. Delivery requires HTTPS with certificate validation and a five-second deadline. The worker rejects redirects on both delivery and XRPL reads. Restrict outbound DNS, hosts and ports at the service boundary. The worker assumes trusted service configuration and an operator-controlled egress policy.

## Operations and release gates

- The SQLite database uses WAL, full sync and private file permissions. AES-256-GCM protects payment and event contents. Subscription identifiers, timestamps and outbox state are operational metadata. Keep each tenant's database, keys, backups and service identity separate.
- Manage the SQLite volume and keys as a pair. Use a SQLite-consistent backup or stop the service before snapshotting. Set retention and disk alerts, supervise worker exit and track queue state. The CLI surfaces counts and recent dead letters. Evidence purging and dead-letter recovery require an operator procedure.
- A database is bound to its configured institution, network, receiver URL and evidence key. A webhook key can be replaced with the worker paused and the receiver updated. Changing the receiver or rotating stored evidence needs an approved data migration or a new evaluation database. Keep old evidence and the corresponding key under the institution's retention policy.
- Hosted API management and dashboards, tenant RBAC, managed evidence keys, backup/restore drills, external integrity checkpoints for this store, live webhook latency and institution-owned receiver validation remain release gates. Remote customer-chosen destinations require a separate network security design.
