# Treasury evidence integrity review (December 25, 2026)

This change repairs the existing research/desktop treasury capabilities and the public issuer-authority concentration reader. It does not introduce a new investment/allocation recommendation, fiat-reserve attestation, provider SLA, trading or payment execution.

| Backlog | Verified correction / remaining gate |
|---|---|
| #120 Treasury Allocation Optimizer | Fixed underlying market valuation and per-currency position input. The proposed volatility/liquidity ranking is neither calibrated nor a validated customer need; not implemented. |
| #118 Stablecoin Reserve Coverage Analyzer | Corrected on-ledger liability summing and evidence consistency. On-ledger holdings cannot establish backing, off-ledger reserves, ownership or redemption rights. Authenticated reserve evidence and a defined customer requirement remain prerequisites for a coverage product. |
| #113 Historical Order-Book Depth API | Current reference-book endpoint already accepts a dated pinned validated snapshot; the previous prehistory and malformed-response fixes are present in main. Arbitrary-asset continuous snapshots, coverage/retention/SLA and a distinct customer need remain unverified. No new scheduler or storage. |
| #96 Treasury Exposure Dashboard | Corrected mixed-asset quantities and freeze/market exit presentation in current desktop views and scheduled stress reader. Do not sum USD, EUR or other raw amounts as a value. Fresh institution-side workflow and valuation policy still needed before promising a new hosted dashboard. |
| #95 Issuer Counterparty Concentration Analyzer | Issuer-side balance signs, exact pinned ledger, unique holder rows, pagination markers and reconciliation now guard the ledger-derived distribution in desktop and API. Incomplete/overcounted walks cannot produce whole-distribution claims. Desktop fractional shares now render correctly as percentages in the authority certificate. XRPScan reconciliation compares aggregate totals only, not identity attribution. Proposed daily ranked report and Gini not implemented without validated demand. |
| #86 Liquidity Stress Indicator | Corrected mark/VWAP units, zero/invalid AMM fill, per-asset freeze scope, execution-price floor and frozen exit horizon; assumptions are scenario inputs, not promises. Separate underlying venues and contention do not prove liquidity replenishment, actual execution or coverage of issuer obligations. No invented issuer risk score. |

Read-only public-node compatibility check: SOLO issuer, ledger 109236080, validated account_info, bounded account_lines (10 rows, more available) and gateway_balances (one obligation currency), all returned exact ledger index. This is a response-compatibility observation, not a full holder census or market claim.

Protocol references:
- https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/account_lines
- https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/gateway_balances
- https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/path-and-order-book-methods/amm_info
- https://xrpl.org/docs/concepts/tokens/fungible-tokens/freezes

NoFreeze restricts individual freeze; irreversible GlobalFreeze remains possible. Direct redemption to the issuer is distinct from a DEX/AMM exit. The scenario haircut is for individual freeze rights, not a probability of future global freeze. Issuer transfer fees, changing prices, additional venue constraints and differences between independently read market/posture snapshots may affect actual execution.
