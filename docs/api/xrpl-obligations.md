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
