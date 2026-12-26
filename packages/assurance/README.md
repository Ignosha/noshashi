# Optional payment review worker

This standalone Node 24 worker runs outside Vercel. It leaves REST and MCP decisions intact and never authorizes or executes a transfer. The first observation and subsequent verdict or reason-code changes enqueue a review notification. Absence of a notification cannot establish safety.

## Deployment

Use a dedicated, non-root service account per tenant, encrypted persistent storage and private directories with permissions 0700. The SQLite file contains plaintext public addresses and payment details. Never share a path, log stream or delivery secret between tenants. Use a single scheduler per database. The worker accepts no inbound requests. Configure explicit RPC URLs per [verification guide](../../docs/verify-payment.md), NOSHASHI_OFAC=1, ASSURANCE_LIST_DIR and WATCH_DATABASE. Permit egress to trusted RPC endpoints, Treasury and its publication host, configured quote providers, the list URLs in lists.mjs and the approved receiver only. Check licensing and privacy requirements before activation. No live watches are installed by this repository.

Run these from the repository root after npm ci. The input JSON uses the POST /v1/verify-payment request schema. No keys belong in that file.

```sh
umask 077
node scripts/refresh-lists.mjs
node scripts/assurance-watch.mjs add < private-intent.json
node scripts/assurance-watch.mjs run
node scripts/assurance-watch.mjs status
node scripts/assurance-watch.mjs requeue WATCH_ID
node scripts/assurance-watch.mjs remove WATCH_ID
node --test packages/assurance/watch.test.mjs
```

Use an hourly list refresh and a five-minute non-overlapping run, for example with cron in the tenant account and paths to its private configuration. The shell environment must be populated by the operator's secret store.

```cron
17 * * * * cd /srv/noshashi && flock -n /srv/private/lists.lock node scripts/refresh-lists.mjs
*/5 * * * * cd /srv/noshashi && flock -n /srv/private/watch.lock node scripts/assurance-watch.mjs run
```

Set WATCH_WEBHOOK_URL and WATCH_WEBHOOK_SECRET only for an approved destination. Delivery uses the verification webhook HMAC, an independent secret and event type watch.changed. Data includes watch UUID, original verdict, reviewRequired, codes and digest. Require idempotency by event ID and validate timestamp and MAC. Queue leases last one minute. Each of eight exponentially delayed rounds allows three HTTPS attempts. The run command reports assessment errors and dead letters with nonzero exit status. Inspect status before requeueing. Without a receiver, events stay queued. Run prunes watches after 30 days and queued events after seven days, including failures. Removing a watch cascades to its queue. Stop the scheduler before deleting storage or rotating a tenant destination. Protect backups separately.

## Interpretation

UK, EU and UN XML files are processed independently. The importer stores content-addressed snapshots with source record references and candidate addresses, verifies local checksums and replaces the active pointer atomically. Retain prior snapshots according to your storage policy. Checksums detect corruption and do not protect against a hostile local writer. A failed refresh leaves the previous pointer in place. Snapshots expire 24 hours after retrieval or 30 days from publication. Public lists can lack address fields. Text matches are review leads only. UN availability must be verified locally.

History covers the recipient and up to three counterparties, using the latest 1,000 finalized units per lookup. XRPL direct delivered payments and Stellar payment operations use up to three 50-record pages. EVM reads up to 50 ERC-20 logs per direction and checks the finalized block hash again. Solana uses up to eight finalized associated token account signatures with parsed owner data and always reports partial history. Unsupported transfers, page limits, missing sources and incomplete data warrant review. RPCs may silently omit records. Different lookups can have different finalized tips.

Analysis flags direct and strictly ordered two-hop interactions in the same asset and high outbound fan-out. The review function accepts rules.minAmount as a decimal string and rules.fanOut as an integer, defaulting to zero and ten. No counterparty attribution or beneficial ownership is inferred. A shared exchange, bridge or unsolicited transfer can produce a false positive. Inspect evidence before acting. The separate review digest binds normalized events, reading hashes, list metadata, rules and findings. It does not alter the REST evidence hash.
