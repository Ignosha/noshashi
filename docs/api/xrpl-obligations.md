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

### Local observation history for #88

With Node 24 run `node scripts/xrpl-obligation-history.mjs history.sqlite RLUSD`
in a private working directory containing the scripts. An optional final hash
pins a historical observation. Each invocation reads one issuer through InFTF
and Tatum. Keep historical replays in a separate database from ongoing checks.
Only corroborated amounts enter SQLite. A write transaction checks the last
issuer/currency observation before appending. The first delta is null.
Subsequent changes use exact decimal subtraction across the two observed
ledgers, without assuming continuous coverage. Replays are DUPLICATE.
Conflicts, regressions, storage errors and incomplete evidence return UNKNOWN.
Local storage is trusted, mutable and unsigned. No scheduler, alert delivery,
custodian evidence or independent retention is configured. Changes in ledger
obligations alone cannot establish issuance, fraud, reserves or solvency.

The book CLI pauses 12 seconds between symbols. An HTTP rate limit still
produces UNKNOWN. Retry unresolved symbols separately with the same hash.

Set NOSHASHI_ABSOLUTE_THRESHOLD to a positive decimal string in token units
to flag changes of that magnitude or greater in either direction. This is a
local research setting. No threshold or no prior sample yields a null flag.

### Additional historical issuer observations, 2026-12-26

GateHub public [issuer configuration](https://www.gatehub.net/main.89571d3419c664fa218f.js)
retrieved December 26 (SHA-256 4a8bc8bee24bccb6509aa0a1ab643da7f2c3961713f68cb2ba5d27167ebab681).
Additional books with funded offers corroborated at ledger 109096048 after retries.

| Symbol | Offers | Funded makers | Depth within 1% (tokens) |
| --- | ---: | ---: | ---: |
| GHDSH | 100 | 29 | 4231.21681297684 |
| GHETC | 63 | 25 | 47.55150105392637 |
| GHFLR | 91 | 49 | 92300.0 |
| GHGALA | 19 | 10 | 331190.2729330787 |
| GHLTC | 67 | 23 | 19.474202 |
| GHSGB | 59 | 26 | 86805.96302391583 |
| GHUSDC | 100 | 53 | 126.477228 |
| GHUSDT | 100 | 36 | 550.0 |
| GHWXRP | 49 | 15 | 22.7942046449604 |

Unresolved or no funded sample (excluded from additional coverage): GHBCH, GHEVR, GHGBP, GHREP, GHXAH

### Operational wallet sample, December 26, 2026

The public wallet list uses the hot_wallet field in the same GateHub
configuration identified above. Recheck the published attribution before
reuse. Symbols label GateHub services. The measured amount is the XRPL
AccountRoot Balance in XRP drops, never the balance of the named token,
spendable XRP, reserve backing, or client assets.

    node scripts/xrpl-wallet-batch.mjs 0175E77AEB2C8A0C9F0B5B70AE815FB0F2D4D1C6983472EBAE856B89E90107A6 USD BTC ETH BCH LTC FLR USDC USDT WXRP SGB ETC GALA XAH EVR DSH GBP REP

The runner deduplicates addresses and requires two validated account_info
responses at the same pin with matching account, flags, ledger height and
exact balance text. UNKNOWN rows do not count. A mixed-height batch counts
no addresses. Combine verified rows by address across runs. Count one
operator for GateHub regardless of how many addresses are observed.

InFTF and Tatum agreed at historical ledger 109096048 on all 17 distinct
wallets below. USD and EUR share an address. None overlap the issuer
registry. The December 26 issuer retry corroborated GHBCH, GHEVR and GHXAH,
bringing issuer coverage to 18. GHGBP and GHREP issuer books remain UNKNOWN
even though the separate operational wallets have observed XRP balances.
Combined coverage is 35 distinct addresses, with no additional operators.

| Service | Account | XRP drops |
| --- | --- | ---: |
| USD | rhotcWYdfn6qxhVMbPKGDF3XCKqwXar5J4 | 47080473258 |
| BTC | rhKgFxe7Mp38yeJzvwoNLm46RxMdXotTn6 | 191061590 |
| ETH | rhPGyJfM8bGjfNCiXLL7WRU8VZ5Cw4kHVe | 304564797 |
| BCH | rh7YWTfjKXi1rbToH6pV9m5f2mHpx28Rbv | 99970251 |
| LTC | rhdw8pseC8fpeVLnvZDfJVG3CPuEp426AV | 99977874 |
| FLR | rhx9UzN1z73EaW5GAUpuHGzMD1SpNH1Tpd | 99883034 |
| USDC | rh5MLV7PdpNhgAnLBEWu8AptC5NSrRAihc | 110002316 |
| USDT | rhh2jrhPBFnGZoRdM2wxww979SayUj2En6 | 99984879 |
| WXRP | rhjx4ZWEAhFkrxZLpY1hjHm7B1FwV2nkMR | 99979749 |
| SGB | rhrFfvzZAytd8UHPH87UHMgHQ18nnLbpgN | 158310361 |
| ETC | rsXAifedPJ3ESTgSHJ5XzrXw6oYD8Uha7x | 99270868 |
| GALA | rMSEtzTiszpQAMsphtkUfrQYYxVUCi1W5R | 99986893 |
| XAH | rstyeL9LzmePyVyQBAu3oFFhuVi6rkrAum | 99973225 |
| EVR | rwjNnsSByRccJ7NtLAtkFLxT9tD62udLMw | 99989017 |
| DSH | rhnjnaUMwe6BxVkszuU6sM6qbNXBAqwQGu | 99804307 |
| GBP | rcb6cGT25CcSaLk2NZ4CadU6XddQ5aLq9 | 100013238 |
| REP | rhdT3DksUegs6SDztyLRaCNP2ukfbHKy5g | 199369453 |
