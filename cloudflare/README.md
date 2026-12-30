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
credentials in a public preview. The candidate intentionally disables the
checkout creation endpoint. It preserves the newsletter unsubscribe route;
new opt-in remains disabled unless separately provisioned and tested.

## Evidence and release gates

A clean build from main successfully passed 93 runtime checks with one
mock-only email and 80 existing focused tests. The private hosted candidate
returned HTTP 200 for twelve pages, contact status (ready), Replay Check,
XRPL and Stellar issuer certificates and MCP tools. An anonymous request
was rejected by Access, a malformed contact returned 400 and checkout
returned 503. A separate owner-only test of the same email sender
credential confirmed delivery; the public site wasn't changed.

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
