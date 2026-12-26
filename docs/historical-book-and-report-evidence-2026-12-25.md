# Historical book and report evidence follow-up — 2026-12-25

## #113: bounded historical book snapshot, not a time-series service

The established `GET /api/book?currency=USD&issuer=...` endpoint now accepts `at=YYYY-MM-DD` (end of past UTC day) or `ledger=N` (exact validated mainnet ledger index), but not both. It uses the existing period-ledger search, and verifies the anchor and both replies before publishing: exact ledger index, explicit validated status and matching hash where supplied, and correct asset-side identity. `format=levels` adds the returned price levels with observed quoted and funded quantities (asset units); `format=raw` retains both returned offer arrays. Both include ledger index, hash, close time, selected date and count. The existing default summary remains the same shape with additive provenance. No later ledger is substituted after missing history. Price-level arrays cover the offers read, not a full book, and do not interpolate between dates. The separate asset-risk link can use the observed book ledger in a future scoped change; the current asset-risk route is not changed here.

For example (after merge/deployment, which is not claimed here):

```
GET /api/book?currency=USD&issuer=rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B&at=2026-11-09&format=levels
GET /api/book?currency=USD&issuer=rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B&ledger=107312802&format=raw
```

At most 100 offers per side per query; default depth uses a 10% reference band where a mid exists. No AMM depth is added. No stored history, five-minute scheduler, retention commitment or arbitrary time-range production SLA. A caller can rerun an exact index when its node retains that ledger; history is unavailable if public nodes cannot serve it. Historical date requests are bounded by the existing ledger lookup, a 36-second whole-request read budget and a per-instance request-rate limiter; this is not a global production quota.

## #85: extend the existing Ledger Evidence Report, not a second paid SKU

The existing `/evidence-report/build/` report builder supports printing/saving PDF, the original JSON evidence bundle and a new spreadsheet-safe CSV of issuer checks, named wallet balances/control and named books, including observed zero, not measured, not applicable, not read and source provenance. CSV is a derived summary carrying the JSON source-bundle SHA-256; it is not an independent signature, legal determination, asset risk score or audit report. The builder can accept book-only scope, and named book requests honor the same period end selected for treasury. A dated reply with missing date, invalid provenance, wrong currency/issuer or inconsistent depth is treated as unread, not represented as a historical observation. Existing delivery code applies the same book-provenance gate before preparing a report, but the Edge Function is not deployed by this branch; no emails sent, checkout, pricing, billing, client data or payment flow changed. Issuer controls/MPT/history are separately read at their own ledgers (not historical issuer-state claims). No findings is not clearance. Individual NoFreeze must not be read as surrender of global freeze.

The public offer and written-scope intake already exist. The proposed new $1,200 SKU, automatic checkout/email sales pipeline, calibrated numerical score, and generic regulatory filing readiness are not demonstrated unmet needs; no changes to those until a named reviewer confirms the workflow and delivery/payment controls are separately validated.

## Why these narrow changes, not another product

- XRPL's own [`book_offers`](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/path-and-order-book-methods/book_offers) supports a requested ledger version and funded fields; [ledger close times](https://xrpl.org/docs/concepts/ledgers/ledger-close-times) are strictly increasing but approximate. The gap was reproducibility in NOSHASHI's *existing* evidence workflow, not absence of market-depth APIs elsewhere.
- [Kaiko's data dictionary](https://docs.kaiko.com/explore-our-data/data-dictionary) documents historical order-book snapshots and depth products. [Kaiko's depth comparison guide](https://docs.kaiko.com/getting-started/kaiko-examples/compare-market-depth-between-exchanges) shows existing market-depth comparison. We do not claim uniquely available historical data or that these services cover all XRPL DEX books.
- [Chainalysis Sentinel](https://www.chainalysis.com/product/sentinel/) already offers token exposure analytics and bulk exports; [VASP Risking](https://www.chainalysis.com/product/vasp-risking/) provides configurable exposure analysis. An institution's actual existing tooling and unmet need must still be confirmed before proposing a further commercial product.

## Evidence / limits

Automated route tests use synthetic ledger responses and a repository fixture of real historical Bitstamp USD offers; they verify the exact selected ledger, explicit missing history, wrong/unvalidated source rejection, raw replay and level quantities. CSV and report tests verify actual zero vs missing measurements, source identity, injection-safe text, and ambiguous clearance prevention. No real production customer evidence. Live read-only public-node attempt returned HTTP 503 (API correctly failed closed with 502); no successful live historical read was observed in this checkout. The local Chromium wrapper lacked its binary, so browser rendering/download interaction is not independently verified; generated script and exports are tested without live browser claims.
