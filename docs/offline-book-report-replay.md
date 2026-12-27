# Local historical depth and evidence-report replay

This is a bounded offline operator tool, not a new hosted historical-data product, a regulated report, or a commercial feed. The existing public `/api/book?format=raw` endpoint returns two bounded arrays selected at one ledger; retain legally obtained raw responses under the institution's own policy. Public Ripple servers are not intended for sustained business workloads ([official XRPL public servers guidance](https://xrpl.org/docs/tutorials/public-servers)). An institution-owned node or a licensed source is required for production retention. Other products already offer order-book historical depth and evidence export; do not assume an operator has an uncovered collection or reconciliation problem. This tool addresses reproducibility of retained NOSHASHI records and explicit coverage gaps, not a claim about competitors.

## #113: coverage of a supplied archive

Create an input JSON file using an exact market (three-character or uppercase 40-hex currency and its classic issuer), UTC `from` inclusive, `to` exclusive and integer cadence 5–1440 minutes. Maximum 288 whole cadence buckets and 288 raw snapshots, file at most 8 MiB. Each snapshot is an object with an operator-supplied `source` label and a `reply` containing the entire retained raw book response (including the arrays, ledger index/hash/time, declared counts and market).

```json
{"currency":"USD","issuer":"rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B","from":"2026-01-02T00:00:00Z","to":"2026-01-02T00:15:00Z","cadence_minutes":5,"snapshots":[]}
```

```sh
node scripts/replay-book-report.mjs archive input.json result.json
```

The empty example intentionally produces three NOT_OBSERVED buckets, not zero market depth. The tool checks market identity, counts, ledger metadata, distinct ledger observations and ordering. It reuses existing funded vs quoted depth calculations, retains per-price levels and fingerprints each supplied reply. Exact duplicate replies count once; conflicts, malformed rows and out-of-window ledger observations stop the replay. Coverage describes only buckets with one or more supplied records; no interpolation, continuous availability, source authentication, AML/compliance rating or valuation is established. The tool makes no requests, runs no collector and does not authorize source usage; retain and authenticate evidence separately. Output files are new, owner-only and not overwritten.

## #85: reproduce the existing report CSV and match evidence fingerprints

The report builder downloaded JSON has a `sources_sha256` calculated from **JSON.stringify(sources)**, not the complete wrapper file. The delivered report attachment is a compact JSON array with SHA-256 calculated from the exact bytes. Hashing the pretty-printed builder wrapper therefore does not reproduce the displayed fingerprint. The exact delivered file must not be reformatted. A fingerprint obtained independently from the expected report is required.

```sh
node scripts/replay-book-report.mjs report evidence.json EXPECTED_64_HEX_SHA256 report.csv
```

The result explicitly identifies the hash scope and missing-source count. It regenerates the same spreadsheet-safe CSV from the evidence using the existing report exporter. A digest match is not issuer authentication or proof of PDF integrity, because the builder digest does not bind outer scope, prepared-for organization or timestamp. Use independent trusted channels for reference verification and review the PDF independently. No new checkout, customer data, delivery automation, independent audit or regulatory certification.

## Remaining gates

The gap addressed is a local deterministic replay/check, verified with supplied synthetic test records and the existing retained book fixture. A licensed/authorized live history source, actual continuous retention/capture design, independently verified operational records, customer workflow and pricing acceptance remain unverified. These issues should remain open for the full requested production scope.
