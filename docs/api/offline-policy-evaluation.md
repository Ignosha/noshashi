# Offline reference-profile evaluation

This is a local evaluation interface developed from draft #244, not a hosted or customer-authorized policy decision API. It makes no outbound network calls, never signs a message, moves funds, activates billing, or authorizes settlement. The original draft's public route is not installed.

The caller retains the JSON evidence, permissions and responsibility for its authenticity. Supply `schema: "noshashi.offline-policy-snapshot.v1"`, `declared_network: "XRPL Mainnet"`, an exact native XRP request (`account`, `amount_xrp`, `profile`, optional `ledger_index`), the raw `ledger`, `account` and FeeSettings `reserve` replies, plus a list `credential_pages` of `{request_marker, result}` records. The first request marker is null; subsequent markers must match the preceding raw reply; a final reply without a marker establishes only the supplied chain's declared completeness. Three pages, 100 objects per page, 256 KiB input maximum. Unsupported, missing, duplicated and mismatched evidence abstains.

Run the actual local interface:

```sh
node scripts/policy-evaluation.mjs < authorized-snapshot.json
```

The output always has `authorization:false`, `evidence_authenticated:false`, `network_authenticated:false`. A complete internally consistent snapshot yields HOLD and a separate **conditional** result from the existing desktop reference profile. A missing or inconsistent snapshot yields INSUFFICIENT DATA with no conditional result. A matching input/report SHA-256 digest is only a fingerprint. Merely matching a credential type cannot establish trusted issuer identity or regulatory compliance. The conditional rule labels describe reference checks, not facts verified by NOSHASHI. The CLI does not report an unverified input as a live ledger observation and avoids echoing raw credentials and domain values.

The runtime is generated from the canonical desktop TypeScript rules. Regenerate with `node scripts/build-policy-evaluation-engine.mjs` and test with `npm test -- tests/offline-policy-evaluation.test.js`. Synthetic test values are test fixtures, not observations of actual balances or credentials.

Before any hosted/institutional decision endpoint: confirm unmet customer need and approved policies; authenticate users and their organizations, authorize each evidence source, validate freshness and independent ledger/credential identity, implement distributed quotas and tenant isolation, assess data handling and rollback, verify independent security review and scoped acceptance. No public route, production API entitlement, source SLA or buyer acceptance is claimed here.
