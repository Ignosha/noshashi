# Cloudflare Workers migration candidate

This is a staged replacement for the Vercel site, not authorization to change
production DNS. The existing API implementations and static site build are
reused. The adapter translates a Workers Request to the Node-style handlers,
preserves the Vercel rewrites and content-security policies, and rejects
direct /api/tools access. Contact requests are bounded, checked for cross-site
origin, rate limited, and the private inbox is not included in the response.

## Reproduce the candidate

At the repository root, using Node 22+:

    npm ci
    npm run site:build
    node_modules/.bin/esbuild cloudflare/worker.mjs --bundle --format=esm --platform=node --target=es2022 --outfile=cloudflare/worker.bundle.mjs --minify
    npm install --prefix /tmp/noshashi-miniflare --no-package-lock --no-audit --no-fund miniflare@5.20261207.1
    MINIFLARE_PACKAGE_JSON=/tmp/noshashi-miniflare/package.json node cloudflare/test-worker.mjs
    node cloudflare/static-routing.mjs --candidate
    MINIFLARE_PACKAGE_JSON=/tmp/noshashi-miniflare/package.json node cloudflare/test-worker.mjs --asset-first
    MINIFLARE_PACKAGE_JSON=/tmp/noshashi-miniflare/package.json node cloudflare/test-checkout-gate.mjs
    python cloudflare/make-manifest.py

A Workers deployment uses the full generated site directory and the bundled
module; the direct-upload manifest is deterministically derived from the
built files. Do not commit the bundle, asset manifest, install cache, upload
tokens, or environment secrets. Upload a new private version with no public
subdomain or previews enabled. Protect only the candidate with Cloudflare
Access and use a short-lived service token for hosted checks. Never turn off
Access for a candidate holding production credentials.

Candidate bindings:
- ASSETS: Workers Static Assets binding.
- CONTACT_RATE_LIMIT: Workers rate-limit binding (5 requests / 60 sec, use
  an account-unique namespace). The original contact handler's in-instance
  sliding window remains an additional control.
- RESEND_API_KEY: existing email-sending credential, secret binding.
- CONTACT_TO: existing recipient, configured privately.
- PUBLIC_SITE_URL: canonical site URL.
- PRODUCTION_READY: false while testing. Candidate responses are noindex.
- NOSHASHI_OFAC and NOSHASHI_OFAC_ACCEPT_NO_MATCH: match existing production
  configuration; screening must fail closed on unreadable evidence.

Do not put Stripe, payment keys, subscription signing secrets, or customer
credentials in a public preview. The candidate intentionally gates the checkout creation endpoint: the
canonical production host, PRODUCTION_READY=true, CHECKOUT_ENABLED=true,
VERCEL_ENV=production and a restricted live Stripe key are all required.
The candidate remains closed even when a key is installed. It preserves the newsletter unsubscribe route;
new opt-in remains disabled unless separately provisioned and tested.

## Evidence and release gates

A clean build from main successfully passed 93 runtime checks with one
mock-only email and 80 existing focused tests. The private hosted candidate
returned HTTP 200 for twelve pages, contact status (ready), Replay Check,
XRPL and Stellar issuer certificates and MCP tools. An anonymous request
was rejected by Access, a malformed contact returned 400 and checkout
returned 503. A separate owner-only test of the same email sender
credential confirmed delivery; the public site wasn't changed.

Checkout preservation: existing production card/pilot flags and price
references are copied as config, while both Cloudflare activation flags
remain false. The adapter supports restricted Stripe keys without changing
the original billing mode or existing subscription-signature algorithm.
A 22-check local mock suite confirmed candidate denial, production gate,
price status, stablecoin Checkout and pilot invoice flows; zero Stripe
network calls or real invoices were made. The Stripe webhook remains on
Supabase. Existing production secrets are not exportable from Vercel.

Credential setup (never commit these values):
- STRIPE_SECRET_KEY: a newly issued restricted key, first validate matching
  permissions in the existing isolated Stripe sandbox. The website uses
  Checkout Sessions write/read, Prices read, Subscriptions read, Customers
  write, Invoices write/read, and Invoice Items write (verify actual Stripe
  permission names and any nested resource requirements against logs).
  No access to transfers, payouts, disputes, or refunds is needed by these
  website handlers.
- STABLECOIN_SUBSCRIPTION_SECRET: preserve the original 64-hex secret to
  validate existing subscription-derived API credentials. Never generate
  a replacement without checking impact on existing/recoverable keys.
- STABLECOIN_API_KEYS: preserve the original manual-key hash list.
- STRIPE_PRO_PRICE_ID and STRIPE_PRO_ANNUAL_PRICE_ID: copy existing config
  and validate Stripe account/mode/price IDs read-only.
- VERCEL_ENV=production: compatibility with the existing billing mode
  checks; this does not itself activate checkout on Cloudflare.
- CHECKOUT_ENABLED=false and PRODUCTION_READY=false until final approval.

Remaining release gates:
1. Match production customer API authentication and existing subscription
   continuity. Sensitive Vercel credentials require securely provisioning
   them on Cloudflare; no raw keys in code or logs. Decide how existing
   card checkout and pilot invoice routes should behave before cutover.
2. Exercise live integrations and failure responses, and confirm upstream
   data-provider commercial terms, runtime CPU/subrequest limits and
   plan/usage costs. Workers free dynamic quotas are not an SLA.
3. The static routing generator has passed the same 93 local checks with
   asset-first routing. Upload the generated _headers as an asset configuration
   module (rather than a normal asset) and use asset-routing.json for the
   production configuration; use --candidate for a protected noindex test.
   Revalidate headers and forwarding on the exact hosted version. Configure
   the canonical www redirect and ensure the production Worker has no enabled
   workers.dev or preview URL. Validate real browser authentication/checkout flows
   without a live charge; verify the contact form with the final version.
4. Compare DNS records with the authoritative registrar, preserve email/MX,
   DKIM, SPF/DMARC, TLS and validation records; retain the Vercel origin as
   rollback. Verify Cloudflare zone activation and certificates before
   directing live traffic at the new Worker. Run post-cutover checks.
5. Wire a reproducible deployment pipeline to the repository after
   production readiness and rollback are approved.

The candidate is not a production release. No existing Stripe, Supabase,
customer records, or registrar settings were modified by these code changes.

## Commercial ledger boundary (Dec 30, staged only)

The XRPL documentation lists the community XRPL cluster and Ripple public
servers under **non-commercial** use. Do not route a commercial release
through them. See https://xrpl.org/docs/tutorials/public-servers.

Ankr Freemium is a candidate, not a guaranteed production data source.
Its current terms section 5.3 allows its free key in an application's own
end-user service, not a raw RPC relay. It also forbids automated account
registration and key acquisition. The owner must personally provision one
free key, without adding funds or enabling upgrades. Use only the official
https://www.ankr.com/rpc/ portal and an encrypted Worker secret
`NOSHASHI_ANKR_RPC_KEY`; never expose it to a browser client, source report,
or Git. Authenticated REST uses Ankr's documented `premium-http` route.
XRP mainnet history is approximately two weeks, not full archive history.
Treat older or unreturned data as unavailable, not proof of non-settlement.
Sources:
- https://www.ankr.com/terms/
- https://www.ankr.com/docs/rpc-service/chains/chains-api/xrp/
- https://www.ankr.com/docs/rpc-service/chains/chains-api/stellar/
- https://www.ankr.com/docs/changelog/premium-http-keyed-urls-2026-10-07/

New production gates:
- `NOSHASHI_COMMERCIAL_LEDGER_REQUIRED=true` forbids the old demo-provider
  fallbacks. Server-side XRPL and Stellar access require the owner-provided
  key. Do not enable `NOSHASHI_COMMERCIAL_LEDGER_VERIFIED=true` until real
  private endpoint and provider coverage, rate limits and application use
  have been verified. The checkout gate now requires both flags and a
  configured credential, in addition to all old gates.
- Commercial server-side supply scans abstain or truncate instead of relying
  on an unverified XRPScan entitlement or exceeding the free Workers
  subrequest budget. Unverified CoinGecko market pricing is disabled in
  commercial mode. Cross-chain reads without an authorized provider must
  abstain; Ankr's Ethereum RPC is an unverified candidate as well.
- Production CSP removes the old non-commercial mainnet client endpoints.
  Some existing browser demo/console/academy visualizations use direct
  WebSockets; they require a separate feature-level refactor or an explicit
  limited offline-first release. Do not claim full UI parity yet. Keep the
  existing private candidate and public website unchanged until the owner
  decides and feature behavior is verified.
- The user approved generating a fresh Stablecoin Desk subscription signing
  secret for the private Cloudflare candidate, with the Vercel secret left
  untouched and any legacy manual keys reissued if found. The live restricted
  Stripe key and fresh 256-bit signing secret are encrypted in Cloudflare.
  No real charges, DNS change or checkout activation occurred.

Run `npx vitest run tests/commercial-ledger-provider.test.js` and after
bundling run `node cloudflare/test-commercial-provider.mjs` with the same
Miniflare package setting above. These are network-isolated mock tests,
not a proof of live Ankr access or commercial release readiness.

The private live Stripe price retry at 11:15 UTC on Dec 30 returned the
active recurring $749 USD price, homepage/pricing/contact status HTTP 200,
checkout HTTP 503, and anonymous paid endpoint HTTP 402. Only GET was
performed; the temporary scheduled check was removed. This is credential
connectivity evidence, not proof of paid fulfillment.

The Cloudflare runtime at compatibility date 2026-12-17 rejects
`redirect:"error"` without its newer compatibility flag; the provider
integration uses manual redirects and rejects non-success responses instead
of following them. Ensure other existing Worker code that uses this mode
is tested with the documented `fetch_redirect_error` flag before release.

### Bounded commercial browser telemetry (draft)

The homepage garden and mast, dormant Desk visualization and console indicator
now use `GET /api/ledger-summary`, a fixed derived XRPL display endpoint.
It accepts no caller RPC parameters, returns only a validated ledger index,
transaction count, close/sample timestamps and a constant source label, and
does not return hashes, API keys or raw errors. Unexpected, stale, unvalidated
or regressed readings fail closed. The browser pauses when hidden, polls at
most once per 30 seconds, and does not draw a new ripple for a repeated index.
The cached interval is 20 seconds per Worker isolate/Cloudflare location, and
provider requests are singleflight within an isolate. This is **sampled**
telemetry, not a complete stream, historical feed, SLA or evidence of
independent node agreement. The old two-node browser reader is compile-time
disabled for this candidate and explicitly labelled unavailable where shown.

Per [Ankr service plans](https://www.ankr.com/docs/rpc-service/service-plans/)
and [charging policy](https://www.ankr.com/docs/rpc-service/charging-policy/),
Freemium describes 200M monthly credits and about 1,800 Node API requests/minute
across the endpoints under public limits; WebSockets are Premium. Cache
coalescing at a single edge location is **not** a global account-wide quota
or guarantee; validate actual usage, terms, request limits and fail-closed
behavior before launch. No provider upgrade or live checkout activation.
The `ledger` read uses HTTPS and only obtains a hash list to count transactions
on the server, with a bounded response and no hash list exposed in the API.

Remaining direct-browser modes require distinct work: the ledger globe
(`ledger-globe*.mjs`), browser workspace, institutional/demo, terminal,
Continuity and deposit-review browser flows, compiled portal/desktop/Academy
views, and other private/public historical reads. The two-source receipt
comparison cannot use the same Ankr response twice as independent evidence.
Neither this increment nor offline tests establish those modes' parity.
Do not flip production/checkout/commercial verification flags or DNS on the
basis of these tests alone.

Offline checks:
```sh
npx vitest run tests/ledger-summary-migration.test.js src/lib/garden/__tests__/ledgerSamples.test.ts
node scripts/build-garden-field.mjs --check
node scripts/build-intelligence.mjs --check
# after bundling worker and providing the local Miniflare installation:
node cloudflare/test-ledger-summary.mjs
```
