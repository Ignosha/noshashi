# Read-only issuer obligations

Run `node scripts/xrpl-obligations.mjs RLUSD` or substitute USDC. Pass the
returned uppercase ledger hash as the second argument to replay the snapshot
or use the same ledger for the other asset. Run the offline suite with
`node --test scripts/xrpl-obligations.test.mjs`.

The [Ripple](https://docs.ripple.com/products/stablecoin/overview/token-addresses)
and [Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses)
mainnet identifiers are fixed. The first provider selects a validated ledger.
Both must report matching account, index, hash and exact unsigned decimal
text for that currency via [gateway_balances](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/gateway_balances).
Missing obligations, unsupported formats, inaccessible methods and disagreement
return UNKNOWN with exit code 1. Never replace missing data with zero.

Amounts are gross reported obligations in token units with no configured
hot-wallet exclusions. Observation time is local retrieval time. Circulating
supply, ledger close time, liquidity, concentration, reserves and payment
approval cannot be inferred. Provider agreement alone does not prove consensus.

The research CLI allows 30 seconds per request and waits for both balance
responses. UNKNOWN reports identify the failing provider and method without
including partial amounts or raw provider errors. VALIDATED_RESPONSE refers
only to the individual response. Only CORROBORATED reports expose an amount.
An absent validation flag remains UNVALIDATED even if both balances match.

### Alternative research pair

To replay a specific ledger with InFTF and Tatum, run
`node scripts/xrpl-obligations.mjs RLUSD LEDGER_HASH tatum` with the
uppercase hash substituted. Repeat with USDC. The optional profile
selects a fixed [public mainnet endpoint](https://xrpl.org/docs/tutorials/public-servers)
before requests begin. It never retries disagreement against a different pair.
Omitting the profile keeps InFTF and Honeycluster. Record the provider
pair alongside each observation. Both balance responses must explicitly
confirm validation. Provider agreement alone does not establish independent
infrastructure. Respect public request limits and use no API key.

### Historical direct book
EUROP identifies [Schuman Financial's XRPL issuer](https://schuman.io/smart-contracts/).
Run `node scripts/xrpl-funded-book.mjs EUROP LEDGER_HASH` with the uppercase
hash. RLUSD and USDC are also supported. Test with
`node --test scripts/xrpl-funded-book.test.mjs`.

InFTF and Tatum must explicitly validate identical ordered book_offers samples
(up to 100) at one hash and index. Use paired funded fields when present.
Subtract XRP drops from each maker's first owner_funds without replenishment.
Duplicate offers, incomplete funding, conflicting responses and unsupported
numbers yield UNKNOWN. Token arithmetic uses 24 decimal places. The scenario
sells 10,000 tokens into XRP in returned order, rounding proceeds down to
whole drops. Insufficient sampled depth gives null proceeds.

Depth counts requested token units across funded offers, including extreme
prices. HHI sums squared maker percentage shares across that full sample.
The descriptive 1% band counts only bids offering at least 99% of the best
sampled funded drops per token. It does not constrain the fill scenario or
set policy. No fees, routes, AMMs, eligibility or freshness checks are modeled.
These historical calculations cannot authorize trades or establish execution.

## Continuity Exposure Watch

The general workspace displays a fixed 19 December 2026 sample from ledger
109096048. Run `node scripts/check-exposure-snapshot.mjs` to compare every
stored row against both public providers at that hash. Archive unavailability
or a mismatch fails the check. The panel rounds near-best depth to two decimal
places and never supplies live evidence to preflight.

After `npm run continuity:build`, serve the build locally with
`python3 -m http.server 1430 --bind 127.0.0.1 -d dist-continuity`.
Run `node scripts/test-exposure-ui.mjs` with Playwright Chromium installed
or CHROME_PATH set. The test switches offline after loading the workspace.

## Batched historical books

Run `node scripts/xrpl-book-batch.mjs HASH RLUSD USDC EUROP` with a validated
ledger hash. Symbols are deduplicated and queried sequentially using the fixed
issuer list. Empty requests, unsupported assets, missing corroboration or
different ledger indices return UNKNOWN and exit 1. Partial rows are diagnostic
only. A corroborated empty book provides no fill. Count verified unique issuer
addresses separately from symbols. No result grants signing authority.

The batch returns sorted uniqueIssuers and uniqueIssuerCount for corroborated
rows at a single ledger. A split ledger produces no coverage. Partial coverage
never upgrades UNKNOWN. Use the union of issuer addresses across runs, never
the sum of counts. These are issuer addresses, not verified customer relationships.

2026-12-26 replay of historical ledger 109096048
(0175E77AEB2C8A0C9F0B5B70AE815FB0F2D4D1C6983472EBAE856B89E90107A6)
returned three previously sampled issuers for RLUSD, USDC and EUROP.
The 100-offer samples include distant prices. Total requested token depth
is not a market valuation or a guarantee of executable liquidity.

### 2026-12-26 additional historical sample

Use the same hash above with symbols GHUSD GHBTC GHETH. These are three
[GateHub cold wallets](https://www.gatehub.net/legal/gatehub-crypto/xrpl-addresses)
from one operator. InFTF and Tatum agreed on 100 offers per book at 109096048.

| Symbol | Funded makers | Depth within 1% of best (token units) | Largest share of sampled funded depth |
| --- | ---: | ---: | ---: |
| GHUSD | 27 | 9.5866 | 71.58% |
| GHBTC | 20 | 2.22191843681421561996 | 86.41% |
| GHETH | 5 | 79.032514568307 | 99.35% |

The 10,000 token scenario exceeded sampled BTC and ETH depth. Both estimates
remain null. Combining these with the previous three addresses gives six
distinct issuer accounts. No inference about backing, losses or current
market conditions follows from these historical offers.
