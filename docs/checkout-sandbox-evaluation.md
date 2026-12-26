# Isolated checkout evaluation (not a live payment launch)

This change preserves the marketplace and the invoice-request links. The new Listing Review and Console checkout buttons are test-only and hidden unless an explicitly configured Vercel preview responds with `sandboxCheckout: true`. Production always returns false/refuses these new flows even if flags are set. Never set these flags or duplicate live keys into a preview to test them.

Before any real Stripe test, independently confirm a dedicated Stripe sandbox (not the business's live account or shared webhook database), the isolated receiver and data store, and owner authorization. The source does not establish those facts. Use a restricted test key when the existing product integration supports it. No key values belong in Git, logs, browser storage, or the demo. The Console's existing claim verifier currently expects the preview test-mode `sk_test_` format; it must remain isolated. The new gates require:

- `VERCEL_ENV=preview`, generated Vercel deployment hostname in `VERCEL_URL`, exact request Origin and Host;
- `STRIPE_SECRET_KEY` test-only, matching a separately configured `NOSHASHI_ISOLATED_STRIPE_TEST_KEY`;
- `EVIDENCE_LISTING_CHECKOUT=test` for Listing Review only; or `RIPPLING_CONSOLE_CHECKOUT=test` plus existing `RIPPLING_CARD_CHECKOUT=true` and a preview-only `RIPPLING_SUBSCRIPTION_SECRET` matching `NOSHASHI_ISOLATED_RIPPLING_SECRET` for the Console.

These are proposed private preview configuration requirements, not settings that have been applied. The duplicate key/secret checks prevent accidental use of mismatched settings; they cannot prove the account is an isolated sandbox. Never connect any preview to the real order database or customer email sender.

The new Listing Review and Console Checkout forms use fixed server catalog amounts, test-session-only provider responses, the owner's exact preview origin, and the latest API version; a Stripe return page is not evidence of payment or delivery. The Console only accepts test checkout IDs and attaches a subscription key after the real verifier reports the session and invoice paid, the subscription active, and plan/mode matching. No live Checkout gate changed.

The existing live billing webhook authenticates the original raw body and ignores all test events before creating the database client. The extracted evidence Checkout handler verifies event/session mode, payment state, USD amount, and scope; a completed/unpaid session waits. In the local authorized test adapter, delayed paid events create a unique session-keyed order and ordered schedule, and the durable adapter repairs partial writes on retry. A failed event records no order. The live receiver's newly supported delayed-paid case remains deliberately gated: it cannot deliver a new live report until a separate authorized revision after actual sandbox evidence. Existing valid synchronous paid report handling retains the existing database uniqueness and scheduling rules. The separate sandbox store and HTTPS receiver are **not** provisioned by this PR.

## Verified offline

Run `npx vitest run tests/sandbox-checkout-contract.test.js`. The tests exercise the actual API handler with mocked provider responses, synthetic signed Stripe events and the actual extracted evidence dispatcher with a fake unique-store adapter. They check production refusal, invalid hostname/key/mode refusal, catalog amount, provider result restrictions, test checkout and claim, marketplace route parity, signature tampering/staleness, and repair/replay. They simulate unique order/schedule storage, not actual report emails, live money or an external Stripe sandbox. SQL uniqueness and real delivery deduplication still require an isolated receiver replay.

## Remaining production gates

1. Obtain separate approval to create Stripe test sessions in a verified isolated sandbox and connect only a separate HTTPS test receiver and disposable database; no production customer data, email or entitlements.
2. Complete a test Listing Review, authenticate its actual callback, verify exactly one order and one report + JSON to a controlled test address, repeat the callback and verify no duplicate delivery. Include completed-unpaid, delayed success, failed-payment and retry-after-interruption cases.
3. Complete a test Console subscription, claim and test the preview key, verify cancelled/unpaid subscription behavior and confirm the key cannot be used in production.
4. Independently reconcile configuration, data isolation, price/terms, promotion, taxes, refunds and provider events before considering any live enabling. A separate explicit approval and a separately tested live release are required.

No Stripe requests, configuration changes, invoices, webhooks, live payments, Supabase deployment or production launch were made in preparing this code.
