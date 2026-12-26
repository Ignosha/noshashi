# Payment verification v1

Send a Stablecoin Desk key in the Authorization bearer header from your server. Anonymous calls return 401. The hosted production API uses public mainnet providers unless private RPC URLs are configured. Review disclosure of public wallet addresses before submitting requests. A missing screening source prevents GO.

Use Node 22.18+ and run `npm ci` in the repository root. The shared Vercel router serves `POST /v1/verify-payment` (see [OpenAPI](openapi.yaml)). For MCP stdio configure the command `node` with the absolute path to `mcp-server/index.mjs` as its sole argument. Pass provider settings to the server process. Both transports call the same verifier. The existing public /mcp route is unchanged.

```json
{
  "chain": "stellar",
  "asset": "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  "recipient": "GAUKFO2NIYEFO773KJZKLPSPYNQ6M7INPEAIQIJCIH7EEVP2KSVQWGH4",
  "amount": "10.25",
  "locale": "en"
}
```

Two optional routing fields exist: `destination_tag` (XRPL) and `memo` (Stellar, up to 28 UTF-8 bytes or a 64-digit hex hash). Either is rejected with 400 on any other chain. The check only confirms one was supplied. It cannot tell whether the value belongs to your payee. Both are bound into the evidence hash.

## Chain adapters

Each network implements the contract in `api/_lib/payment/ChainAdapter.ts`. `api/_lib/payment/adapters.js` is the only list of supported chains. Validation, screening, freshness limits, the verifier and the live check all read it. To add a chain, write the class, register it there and extend the OpenAPI enum. A test fails if the two lists differ or an adapter is incomplete.

Issuer-published native USDC is recognised on all seven networks without configuration (`tokens.js` covers Solana and EVM). A TOKEN_REGISTRY entry replaces the built-in one, and one without `approved: true` withholds approval. On Ethereum, Base and Arbitrum the built-in entry also pins reviewed code hashes and a Uniswap V3 USDC/WETH pool (see [the review](usdc-contract-review.md)). If Circle upgrades the contract the hash stops matching and payments return HOLD until someone reviews the new code. Polygon USDC is identity only and returns HOLD.

## Provider configuration

Use trusted HTTPS endpoints. Enable only the networks you serve.

| Variable | Expected value |
| --- | --- |
| XRPL_RPC_URL | Mainnet rippled JSON-RPC endpoint |
| STELLAR_RPC_URL | Mainnet Horizon base URL without trailing slash. Defaults to https://horizon.stellar.org |
| SOLANA_RPC_URL | Mainnet JSON-RPC endpoint with parsed token accounts |
| JUPITER_API_KEY | Optional Jupiter quote access for Solana. Without a key the default is Raydium |
| ETHEREUM_RPC_URL, BASE_RPC_URL, ARBITRUM_RPC_URL, POLYGON_RPC_URL | Corresponding mainnet JSON-RPC endpoints supporting finalized blocks and historical state reads |
| SCREENING_URL | Optional trusted screening service. Set SCREENING_TOKEN for bearer authentication. Receives POST JSON containing chain, recipient and optional sender and region. Return a fresh JSON object with status equal to clear, blocked or review. The provider must enforce jurisdiction rules and freshness. |
| TOKEN_REGISTRY | Operator-approved Solana mint and lowercase EVM contract map, JSON encoded. EVM entries also pin the trusted constant-product pool and exit token. |

Registry shape with placeholders to replace after independent review

```json
{
  "solana": {"<mint>": {"approved": true}},
  "base": {"<lowercase contract>": {"approved": true, "runtimeHash": "<0x keccak256>", "implementationHash": "<0x keccak256>", "controls": ["paused()", "isBlacklisted(address)"], "kind": "v2", "pool": "<pair>", "quote": "<exit token>"}}
}
```

The screening service and RPC providers receive public address information. Obtain consent for those disclosures and review provider retention. Deploy behind authentication, centralized rate limits and request size limits. The REST handler provides only a per-process throttle. Protect service credentials and never provide wallet secrets.

## Interpreting results

* GO means the selected evidence passed this policy at observation time. It cannot establish future execution, available sender funds, legal settlement or compliance. Treat network errors, invalid responses and HOLD as requiring review. Stop on NO-GO.
* V1 uses the highest severity. No findings score 0, observed capabilities 10, review 50 and a confirmed blocker 100. These are policy weights, not probabilities. Missing screening, unverified identity, incomplete reads, insufficient observed depth or slippage over 100 basis points require review. Blocking findings take precedence. Finality timestamps may lag by up to 120 seconds or 30 minutes on EVM, with 5 seconds of clock skew. Each request has a 15-second provider deadline. A provider that answers HTTP 429 is retried up to three times inside that deadline.
* English is the default. All current reason codes include Spanish and French messages. Other locales fall back to English. Integrate using codes, never translated text. Region is forwarded for screening. Webhook delivery is opt-in for REST only.
* The evidence hash is uppercase SHA-256 of UTF-8 canonical JSON containing schema_version, the parsed intent including default locale, and snapshot. The snapshot contains the context, freshness decision, reports, screening status and provider readings keyed by read name. The existing asset-risk receipt helper recursively sorts object keys and preserves array order. Verification needs the same input and snapshot. The endpoint returns only the digest and does not persist readings. Provider metadata changes can change the hash. This is neither a signature nor independent consensus verification.

## Coverage and assumptions

* XRPL uses the existing stablecoin registry, ticker classifier, validated ledger pin, issuer flags, trust-line capacity, tag and deposit authorization policies. Exit estimates use the first 200 funded XRP bids and legacy floating-point book conversion. Existing separate AMM and authority-certificate analyses remain available. Pass `destination_tag` (integer, 0 to 4294967295) when the recipient requires one. An account proven absent from the validated ledger returns ACCOUNT_NOT_FOUND, NO-GO.
* Stellar uses the existing USDC identity and trust-line authorization, balance, buying liabilities and int64 capacity checks. Other assets stay unverified. Horizon account and XLM book reads are observations around the latest closed ledger. Horizon cannot atomically pin all of them. Memo-required accounts need review unless `memo` is supplied.
* Solana checks SPL and Token-2022 mint and ATA state at finalized slots at or just after the reference slot. Set SOLANA_QUOTE_SOURCE to raydium for direct Raydium or supply JUPITER_API_KEY for Jupiter. Both quote exact input to wrapped SOL. Raydium quotes have no slot binding. Quotes are indicative. Unhandled extensions require review.
* EVM checks known ABI selectors and implementation storage in the EIP-1967 slot, then the older zeppelinos slot that Circle's USDC proxy uses, reads supported pause and address flags, and checks recipient activity. Custom controls can evade selector detection. Independently review token code, proxies and upgrades before approval. Contract recipients and inactive addresses require review. Use standard Uniswap V2-compatible pools with a 30 basis point fee or Uniswap V3 pools with QuoterV2, and ordinary non-taxed tokens. Estimates include fees and integer rounding. V3 quotes compare output across ticks against the pool spot price. No quote guarantees an executable price.

Run `npm test` for the full suite or `npx vitest run tests/verify-payment.test.js` for isolated provider fixtures. Validate against authorized mainnet providers before production rollout.

## EVM registry review

Existing EVM listings require a migration. Record the Keccak-256 hash of reviewed deployed runtime bytecode as runtimeHash. For proxies also record implementationHash for the implementation bytecode. Use lowercase 0x-prefixed hashes. Pin the complete list of supported read methods in controls. Supported signatures are `paused()`, `isBlacklisted(address)`, `isBlackListed(address)` and `isFrozen(address)`. An empty array means review confirmed no such methods. Do not approve unsupported custom controls, nested proxies or tokens that require extra transfer logic. A changed hash, missing manifest or unknown control signature requires review. Never auto-approve new code from a live RPC read.

For concentrated liquidity set kind to v3 and supply pool, quote, factory and quoter addresses for the trusted deployment. The adapter verifies pair identity, fee, factory pool lookup and QuoterV2 factory before comparing a simulated exact-input quote to slot0. All contract calls are read-only.

## Local screening

If SCREENING_URL is absent, set SCREENING_FILE to the path of a trusted JSON file and SCREENING_SHA256 to its lowercase SHA-256 digest from a trusted release channel. Provision both atomically. The server reads the file on each request. Example shape with synthetic values

```json
[{"chain":"base","regions":["US","EU"],"version":"example","asOf":"2026-01-01T00:00:00Z","expiresAt":"2026-01-02T00:00:00Z","blocked":["0x1111111111111111111111111111111111111111"]}]
```

The validity window cannot exceed 24 hours. Use "*" only for feeds covering every region, including unspecified regions. Every applicable list must be valid. Matches on the recipient or supplied sender block the payment. Stale, missing, empty or untrusted data requires review. External screening takes precedence and an outage never switches to a local clearance. Exact address matching cannot detect indirect exposure or establish regulatory compliance. Operators must source, validate and refresh their own sanctions data.

## REST notifications

Set VERIFICATION_WEBHOOK_URL to an approved HTTPS receiver and VERIFICATION_WEBHOOK_SECRET to a high-entropy shared secret of at least 32 bytes. Leave the URL unset to disable delivery. Each successful REST verification sends the result, event UUID and type, omitting the request and raw readings. Validate X-Noshashi-Signature using constant-time comparison with `v1=` followed by lowercase HMAC-SHA256 hex over `X-Noshashi-Timestamp + "." + rawBody`. Reject timestamps more than five minutes from the receiver clock. Check the body ID against X-Noshashi-Id and deduplicate retries by ID.

Delivery is synchronous and best effort. Up to three attempts use a two-second timeout each for network errors, HTTP 408, 429 and 5xx. The X-Noshashi-Webhook response header reports delivery status independently of the verdict. There is no persistent queue. MCP does not send notifications.

## Live checks

Run `node scripts/payment-smoke.mjs` explicitly to contact public mainnet endpoints. Name chains to check only those, such as `node scripts/payment-smoke.mjs xrpl`. It reads ledger heads and USDC controls on every network and estimates depth for one USDC on every network except Polygon. It fails if deployed USDC code no longer matches the reviewed hashes. The offline suite does not invoke this script. The checks do not exercise private screening or send webhooks.

## Autonomous OFAC address checks

Set `NOSHASHI_OFAC=1` for REST or MCP to enable direct screening against the [US Treasury SDN XML export](https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/sdn.xml). The setting applies when SCREENING_URL, SCREENING_FILE and SCREENING_SHA256 are all unset. Existing configured providers take precedence. A failed provider never falls back to a weaker policy. Disable by unsetting NOSHASHI_OFAC and restarting or redeploying.

Run `node scripts/ofac-check.mjs` for a separate live download and aggregate coverage report. Run `npx vitest run tests/ofac.test.js tests/verify-payment.test.js` offline.

Each process downloads the full public XML file on first use and refreshes it on the first request after one hour. Concurrent requests share the download. There is no background job or durable shared cache. Allow for a roughly 30 MB download per cold start, a 12-second network timeout and XML parsing time. Only the public list URL is requested. No payment fields are sent to Treasury. Normal ledger queries still reach configured RPC providers.

The parser checks the published record count, unique entry IDs, minimum data volumes, publication date, response time and download size. It rejects DTDs, unsupported redirects, incomplete XML and earlier publication dates within a running process. Data expires after one hour or 14 days from the publication date, whichever comes first. Unavailable data requires review. The SHA-256 digest identifies the downloaded XML bytes and does not independently authenticate the publisher. The evidence input includes that digest, source URL, list date, matched roles, network labels and SDN record IDs. The public response exposes the overall evidence hash and reason codes only.

| Result | Policy |
| --- | --- |
| Exact address and matching asset-network label | OFAC_ADDRESS_MATCH, NO-GO |
| Same address under another or ambiguous network label | OFAC_NETWORK_REVIEW, HOLD |
| No exact address match | OFAC_LIMITED_COVERAGE, HOLD |
| No exact match, with NOSHASHI_OFAC_ACCEPT_NO_MATCH=1 | OFAC_LIST_ONLY, informational |
| Download or validation failure | SCREENING_UNAVAILABLE, HOLD |

An independent blocking condition always takes precedence. The checks compare the recipient, optional sender, and token contract, mint or issuer. EVM hex addresses are case insensitive. Other addresses require exact case. A matching label means ETH for Ethereum, ARB for Arbitrum, MATIC for Polygon, BASE for Base, XRP for XRPL, XLM for Stellar or SOL for Solana. A ticker without a matching network label cannot establish a direct network match. Treasury may have no published addresses for a given network.

This list cannot establish beneficial ownership, indirect exposure, jurisdictional coverage or legal clearance. By default the feature never grants GO on its own.

### Accepting a no-match result

Set `NOSHASHI_OFAC_ACCEPT_NO_MATCH=1` together with `NOSHASHI_OFAC=1` to let "no exact match" pass screening. It is off by default. A payment that passes every other check can then return GO, always with the OFAC_LIST_ONLY reason so the caller sees how narrow the screening was. Matches, ambiguous networks and download failures behave as before. The setting has no effect when SCREENING_URL, SCREENING_FILE or SCREENING_SHA256 is set.

It applies only where the list holds at least one address the check could match: any EVM address for EVM networks, or an address labelled for that network elsewhere. Otherwise the result stays OFAC_LIMITED_COVERAGE, HOLD.

This is a policy choice by the operator, not sanctions clearance. It covers no indirect exposure, no ownership and no UN, EU or UK list. Take legal advice before relying on it for compliance.

 Before enabling production traffic, verify list availability from the deployment region, measure cold-start latency and agree on an escalation procedure for potential matches.
