# Protect continuous payment monitoring

For a mainnet XRPL watch, optionally include `expected_signing_hash` with `expectation.source` to bind observations to the exact reviewed payment. Testnet and Stellar watches refuse this field. See [review to delivery](INTENT.md#from-review-to-delivery).

The Node.js 24 worker polls known XRPL payment hashes or Stellar operation and transaction references and records changes in corroborated settlement observations. Run it beside the existing Protect guard with a separate service identity and storage volume. Each database has one institution, one ledger network and, optionally, one operator-selected HTTPS receiver. A separate scoped HTTP service can administer the same local store.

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

For a Stellar installation use a separate database and key. Supply the [Stellar `stellarSettlement` configuration](STELLAR.md) in place of `networkId` and `xrpl`. Use the same institution identifier in the worker and the management listener. In a private request file, put the Stellar settlement request under `stellar` and supply `invoice_id` alongside it. For XRPL, use `transaction_hash` and `expectation` as in the [reconciliation API](openapi.json). Both shapes support `interval_seconds` (15–3600, default 60), `lifetime_seconds` (at least one interval, up to 30 days, default seven days), and `notify` (`off` by default, `all`, `review`, or `high`). The worker sends only the ledger references needed for each poll. Invoice references, amounts and addresses stay out of webhook payloads.

```sh
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json add /private/watch.json
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json tick
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json list
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json history SUBSCRIPTION_ID
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json queue
node tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json dead-letters
```

Use `run` under your service supervisor for continuous polling with graceful shutdown. The Protect container can run the same worker with `--entrypoint node` and the arguments `tools/presign-guard/monitor-cli.ts /etc/noshashi/monitor.json run`. Mount a writable, local database directory owned by the image's UID 1000 and separate read-only config and key mounts. `pause ID` stops new checks and delivery claims. Requests already sent can still reach the receiver. `resume ID` re-enables unexpired watches. Expiry stops new observations, while already queued deliveries for unpaused watches continue through the retry policy.

## Scoped management API

Run `node tools/presign-guard/monitor-api.ts API_CONFIG`. The API config requires `listen` (`host`, `port`), `monitorConfig` (the path to the worker config), and `scopedAccess` as described in the [pilot guide](PILOT.md). For a non-loopback listener also set `tls` (`cert`, `key` PEM paths). Use the worker's institution in both configs. The API runs alongside the worker with access to the same private local volume. Deployment requires unique service identities and storage per institution. The [monitor OpenAPI contract](monitor-openapi.json) documents the listener.

| Method and path | Role | Result |
| --- | --- | --- |
| `GET /v1/protect/monitor/watches` | Reader or operator | Subscriptions and schedule metadata |
| `POST /v1/protect/monitor/watches` | Operator | Creates a watch from the same JSON used by the CLI and returns its `id` |
| `GET /v1/protect/monitor/watches/{id}/history` | Reader or operator | Recent encrypted-at-rest observation history and delivery outcomes |
| `POST /v1/protect/monitor/watches/{id}/pause` | Operator | Pauses an active or already paused watch |
| `POST /v1/protect/monitor/watches/{id}/resume` | Operator | Ensures an unexpired watch is active |
| `GET /v1/protect/monitor/operations` | Reader or operator | Aggregate watch drift and delivery backlog |
| `GET /v1/protect/monitor/queue` | Reader or operator | Delivery counts by state |
| `GET /v1/protect/monitor/dead-letters` | Reader or operator | Recent exhausted or uncertain deliveries |

Authenticated watch creation requires `Content-Type: application/json` and an `Idempotency-Key` of 16–128 letters, digits, periods, underscores or hyphens. Retry with the original credential and key to receive the original ID. The store commits the subscription and request record together. A changed request with the same key returns `409`. Other responses include `401` for missing or expired credentials, `403` for insufficient scope, `404` for unknown watches and `429` for exhausted quota. The worker remains responsible for polls and delivery.

Use [recovery coordination](RECOVERY.md) on the same listener to investigate linked duplicate payments or missing deposits with dedicated recovery credentials.

## Interpret observations

| Observation | Severity | Meaning |
| --- | --- | --- |
| `MATCHED` | `info` | Both nodes agree on the validated ledger and relevant payment evidence, and the payment matches the asserted expectation. |
| `EXCEPTION` | `high` | Both nodes agree on the validated evidence, which triggers a settlement finding such as a destination tag mismatch or an underpayment. |
| `UNRESOLVED` | `review` | The network or settlement evidence is unavailable, insufficient or conflicting. Investigate before relying on the payment. |

The worker records the first observation and material changes, including recovery from `UNRESOLVED`. It ignores changes limited to close-time display formatting. A missing payment hash in an RPC response may reflect retention or an outage. A match only covers the caller's assertions and the corroborated ledger observations. Beneficiary ownership, off-chain credit, execution authority and finalized payment reversal are outside these findings.

## Receiver contract

The worker POSTs an authenticated `noshashi.protect.monitor-event/1` JSON event. It includes a stable UUID `id`, `subscriptionId`, `networkId`, millisecond `observedAt`, `severity`, `status`, `findings`, and nullable `ledgerHash`, `observationHash`, and `receiptHash`. `networkId` is the numeric XRPL ID or `stellar-pubnet` or `stellar-testnet`. The last field is a digest of the reconciliation response for that observation when available. Fetch a separate Protect reconciliation receipt when an institutional workflow requires signed evidence. Webhook authentication uses HMAC-SHA-256 and has its own key.

1. Keep the raw request bytes. Reject missing or duplicate `x-noshashi-timestamp` and `x-noshashi-signature` headers, oversized requests, and timestamps more than five minutes from receiver time. The sender signs the UTF-8 prefix `noshashi.protect.webhook/1\n<unix-seconds>\n` followed by the original body. The signature header is `v1=` followed by the lowercase hex digest. [`verifyMonitorWebhook`](monitor.ts) verifies the signature in constant time.
2. After authentication, validate the schema and use `id` as a unique key scoped to the configured sender. Atomically insert that key and commit the receiver's action or enqueue it durably. Return `2xx` after the commit. On a previously committed ID, return `2xx` without repeating the action. Keep delivered IDs for at least the receiver's replay window after the last accepted attempt, extending retention to cover the sender's maximum retry horizon and expected service outages. Durable deduplication covers replays within the timestamp acceptance window.
3. Handle duplicate and out-of-order delivery. Observation and outbox insertion commit together. The worker tries each event up to five times, with backoff of 15, 30, 60 and 120 seconds after known failures. It reclaims expired 30-second leases and records a dead letter when attempts are exhausted or the last attempt's result is unknown. An acknowledgement lost after the receiver commits can cause a repeat delivery of the same ID.

The receiver is set in the operator's config and bound to the database. Delivery requires HTTPS with certificate validation and a five-second deadline. The worker rejects redirects on deliveries and ledger reads. Restrict outbound DNS, hosts and ports at the service boundary. The worker assumes trusted service configuration and an operator-controlled egress policy.

### Reference receiver

The Node 24 [receiver library](monitor-inbox.ts) can be embedded in an
institution-owned HTTPS application. Provision once with
`initializeMonitorInbox(path, settings)` (explicit operator action on a new path),
then open with `monitorInbox(path, settings)` per configured sender with a separate private SQLite file, `sender`,
`networkId`, 32-byte `webhookKey`, independent 32-byte `evidenceKey` and
`keyId`. Give each sender a distinct HMAC secret and route. Resolve the
sender from the trusted listener configuration. Check for duplicate headers
and enforce an 8 KiB request limit before buffering bytes.

Pass the raw Buffer, timestamp and signature strings to `inbox.accept`.
Return its HTTP status. A new encrypted record commits before 201. An
authenticated repeat returns 200. A conflicting payload for a stored ID
returns 409. Treat validation failures as 400 or 401 and storage errors as
503. Call `inbox.read(eventId)` to retrieve the authenticated record and
`inbox.close()` at shutdown. The library records receipt. Downstream
notification actions still need independent idempotency and reconciliation.
Back up the receiver separately from the monitoring store. A missing, blank or
damaged database cannot auto-provision on startup. Restore independently
verified deduplication state before resuming receipt; do not initialize a new
store to replace one that has been lost. A valid signature alone does not make
an inconsistent finding trustworthy: the receiver rejects cross-network,
unknown-field, future-observation and missing matched-evidence hash cases.
Existing correctly provisioned receiver files need no migration. An apparently
valid rollback cannot be detected from this local database alone; independent
retention and reconciliation remain customer responsibilities.

## Detect delays and recover a store

Poll the authenticated operations route from the institution's monitoring system.
`watches.overdue` counts active watches at least one full interval past their
scheduled check. `latestCheck` is the latest completed check among active watches.
`notifications` includes pending and dead counts and the earliest pending due
time, including paused deliveries. All timestamps are Unix milliseconds.
Investigate overdue checks, dead letters, persistent backlog or missing metrics.
The listener can answer health requests while the independent worker is stopped.

Use Node 24 under the service identity with a private local destination directory.
Supply unique filenames for each run. The backup reads a consistent SQLite
snapshot, checks database integrity and foreign keys, and authenticates encrypted
records with the configured keys. Preserve the returned SHA-256 and snapshot
time in an independently protected inventory. Retain the keys separately.

```sh
node tools/presign-guard/monitor-backup.ts backup /etc/noshashi/monitor.json /private/backups/incident-01.sqlite
node tools/presign-guard/monitor-backup.ts restore /etc/noshashi/monitor.json /private/recovery/recovered.sqlite /private/backups/incident-01.sqlite TRUSTED_SHA256
```

Restore verifies the supplied digest before opening the copy and publishes only
to a fresh path. Missing evidence, a wrong key or failed integrity check requires
investigation. A digest from the same untrusted storage as the snapshot cannot
establish authenticity or freshness. Compare counts, last observed events, case
revisions and outstanding deliveries against independent records. Check the
receiver's durable event IDs before resuming deliveries. An older snapshot can
contain alerts already accepted after backup. Keep the original isolated, stop
the previous worker and API, then point the configuration at the verified
database before restarting a single installation. Exercise this first with
synthetic data and record the actual data loss window and recovery duration.

## Operations and release gates

- The SQLite database uses WAL, full sync and private file permissions. AES-256-GCM protects payment and event contents. Subscription identifiers, timestamps and outbox state are operational metadata. Keep each tenant's database, keys, backups and service identity separate.
- Manage the SQLite volume and keys as a pair. Use a SQLite-consistent backup or stop the service before snapshotting. Set retention and disk alerts, supervise worker exit and track queue state. The CLI surfaces counts and recent dead letters. Evidence purging and dead-letter recovery require an operator procedure.
- A database is bound to its configured institution, network, receiver URL and evidence key. A webhook key can be replaced with the worker paused and the receiver updated. Changing the receiver or rotating stored evidence needs an approved data migration or a new evaluation database. Keep old evidence and the corresponding key under the institution's retention policy.
- Hosted provisioning, dashboards, validation of deployed tenant isolation, managed evidence keys, customer backup/restore drills, external integrity checkpoints for this store, live webhook latency and institution-owned receiver validation remain release gates. Remote customer-chosen destinations require a separate network security design.
