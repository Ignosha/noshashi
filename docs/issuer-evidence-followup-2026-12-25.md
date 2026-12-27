# Issuer and watch evidence follow-up

Scope: harden the existing APIs and avoid duplicating generic blockchain analytics. This change does not enable subscriptions, send alerts externally, deploy the Edge Function, or establish customer demand.

| Issue | Delivered in this candidate | What remains |
| --- | --- | --- |
| #87 | Existing `/api/issuer-history` binds returned account/range, rejects contradictory repeated transaction evidence, retains original currency code and structured TrustSet action flags, and supports `format=csv` with searched-range/coverage evidence even when no events were observed. | Continuous customer watch configuration and verified current-state filter at a particular ledger are not delivered by the bounded history; this export is about successful issuer-signed actions, not a reconstruction of current freeze state. |
| #88 | Existing stablecoin supply log accepts `min_change` (positive decimal token units) and compares exact absolute obligation deltas over its 1/7/30-day snapshots, including the threshold result in the existing SHA-256 receipt. | Scheduled monitoring and customer-selected threshold delivery remain gated on a specific workflow; obligations are neither circulating supply, nor reserve backing, nor actual issuance/redemption attribution. |
| #93 | Existing XRPL watch validates account, requested range, row validity/order, transaction hashes and pagination markers before cursor advancement. A partially read final ledger is not recorded; if the page cap is reached inside the first ledger the cursor stays put and the watcher records an error. Deposit/withdrawal screening rejects unavailable, empty or stale cached sanctions snapshots; the public address lookup refuses stale snapshots and does not cache the result. | Review the provider range behavior, authorized recipient and webhook acknowledgments in an institution's sandbox before representing continuous monitoring as production-ready. The 36-hour freshness bound is a local fail-closed rule for the daily refresh, not an OFAC legal standard. |
| #94 | The coverage-aware CSV is a narrow, auditable authority-event export alongside the existing signed/hashed report workflows. | Regulatory jurisdiction, reporting schema, required off-ledger evidence, retention and independent review are unknown. No regulator-ready filing claim is made. |
| #92 | Existing issuer/counterparty evidence becomes more reliable through the account and stale-evidence checks. | No unvalidated generalized 0–100 risk score. A customer must establish the missing decision, which inputs are material, and how the scoring should be independently calibrated. |

## Use the existing entry points

- `GET /api/issuer-history?issuer=<classic-address>&format=csv` returns CSV; the default remains JSON. Each CSV row contains the ledger range, coverage status and caveat; an empty history produces a coverage-only row. Export readers must not interpret absent events as proof of all-time absence. A ledger transaction hash is a reference, not a signature by NOSHASHI.
- `GET /api/v1/stablecoin/supply-log?asset=rlusd&min_change=1000` requests a point-in-time absolute delta threshold. It does not initiate a watch or external notification. A malformed threshold returns 400 before attempting XRPL reads.
- Existing `noshashi-xrpl-watch` account-history and screening paths retain their authentication and rate/scope rules. Public OFAC lookup refuses invalid/stale snapshots; no absence-of-risk claim.

## Primary source boundaries

- [XRPL account_tx](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/account_tx): returned ranges can differ from requested; explicit validation, account binding and pagination coverage matter.
- [XRPL Freezing Tokens](https://xrpl.org/docs/concepts/tokens/fungible-tokens/freezes): freeze powers and actual trust-line status are distinct from a history of submitted successful actions.
- [XRPL gateway_balances](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/gateway_balances): reported issuer obligations exclude certain categories and do not establish off-chain reserves.
- [OFAC FAQ 562](https://ofac.treasury.gov/faqs/562): digital currency addresses listed by OFAC are not exhaustive. This only compares published XRPL addresses, not ownership, indirect exposure, or compliance clearance.
- [Chainalysis XRPL support](https://www.chainalysis.com/blog/xrp-ledger-automatic-token-support-september-2025-2/): XRPL transaction-monitoring alerts already exist commercially.
- [TRM wallet screening](https://www.trmlabs.com/crypto-compliance/wallet-screening): established configurable counterparty risk screening and sanctions exposure checks. NOSHASHI should qualify an independent, measurable ledger-evidence gap rather than duplicate broad risk scoring.

Verification: automated tests use injected ledger responses including malformed, mismatched, unvalidated, overlapping and empty pages. Watch helper tests cover cursor retention and stale snapshots. Tests do not establish actual institution-side alerts, payment approval, or regulatory compliance.
