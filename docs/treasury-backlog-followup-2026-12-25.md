# Treasury backlog follow-up (2026-12-25)

Scope: existing XRP treasury report and issuer supply reader. No investment allocations, asset custody, guaranteed liquidity, fiat reserve certification, paid data license, billing, or external customer integration are introduced.

## Verified defect repairs

- The period-end treasury route used a pinned ledger index/hash, but accepted successful `account_info` evidence whose `Account` was different from the requested wallet. Missing balances, owner counts or flags could be treated as zero and missing/malformed signer lists could affect the control headline. It also summed missing reserve values or absent wallets into apparently complete totals. Both normal and raw routes now validate these inputs and fail without caching or a misleading aggregate. The digest rules version changes from 1 to 2 to include available balance and signing-control details.
- The public authority reader and desktop issuance walk verify the returned issuer account and the ledger index. When provided, ledger hashes must be valid and consistent across pages. A wrong-account or conflicting-hash result cannot count toward a complete concentration finding. The indexer path remains distinct and is not independent proof of account attribution.
- The treasury sell scenario uses gross holdings including reserve-locked XRP; its disclosure now makes that limitation explicit. It is not a liquidatable balance or a guarantee of execution.

## Decision record

| Issue | Existing evidence and repair | Remaining gate |
|---|---|---|
| #120 | Existing Treasury and Stress views already measure market depth, valuation inputs and liquidity stress. Correctly bound wallet evidence strengthens the input. | No verified need for a separate autonomous allocation optimizer, or calibrated volatility scoring. Do not invent trading recommendations or price history. |
| #118 | Existing issuer obligations and treasury balances now bind to the requested account. | XRPL balances are not evidence that reserves belong to an issuer or are redeemable; off-ledger liabilities, reserve custody, authorized issuer records and independently verifiable backing remain unavailable. |
| #96 | Existing treasury report exposes wallet holdings/control, available XRP and per-book depth; no partial report or false zero from unproven wallet/reserve evidence. | Continuous multi-asset hosted exposure with institution-defined valuation/mark policy and verified demand is not established. |
| #95 | Existing ledger-derived concentration reader refuses wrong-subject or inconsistent holder evidence; incomplete surveys still abstain. | Full-census coverage is bounded; indexer totals do not prove holder attribution. Additional metrics/reporting need qualified demand and licensed data. |
| #86 | Existing stress and market exit logic models depth/venue/freeze limits; gross vs available XRP is now expressly disclosed in treasury evidence. | No ledger-only ratio can establish issuer solvency. Scenario assumptions, actual venue access and obligations must be qualified with an operator. |

## External overlap and licensing

XRPL provides native account and order-book reads, so these are substrate tools rather than a unique market. XRPScan documents token supply, holder, price and market-cap metrics and a token scoring/ranking system. An existing competitor already covers generic token/holder scoring. XRPScan documents its API as CC BY-NC-SA 4.0 and says commercial permission requires contacting XRPScan; the existing code's unversioned `/trustlines` path is not the currently documented `/trustlines2` endpoint. Before a commercial offering depends on the indexer, resolve permission and supported scope; do not assume it is free for paid products. No new use, access or contract was added. The XRPL public-server list also explicitly identifies public clusters as non-commercial, with Ripple public servers unsuitable for sustained or business use. A commercial API requires an independently approved, supported provider or customer-operated node.

- https://xrpl.org/docs/tutorials/public-servers
- https://docs.xrpscan.com/api-documentation/introduction
- https://docs.xrpscan.com/api-documentation/token/token-info
- https://docs.xrpscan.com/api-documentation/token/token-ranking
- https://docs.xrpscan.com/api-documentation/account/trustlines
- https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/account_lines
- https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/gateway_balances
- https://xrpl.org/docs/concepts/accounts/account-types
- https://xrpl.org/docs/concepts/payment-types/robustly-monitoring-for-payments

Direct public-node compatibility attempts for this revision returned an upstream HTTP 503 and, using the alternate documented Honeycluster endpoint, timed out. No successful current live response or full holder census is claimed.

No customer-side validation, production deployment, new product pricing or issue closure is asserted.
