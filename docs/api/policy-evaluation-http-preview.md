# Unregistered policy evaluation HTTP preview

The original #244 hosted decision API remains a gated proposal. #321 provided a bounded local evaluator. This isolated transport adds an actual HTTP contract for that same evaluator without activating or advertising a hosted service, registering a route in Vercel, or allowing a Stablecoin Desk subscription key to use it.

`createPolicyPreviewHandler({env})` in `scripts/policy-evaluation/preview-http.mjs` accepts only the raw Node HTTP request/response interface. Tests run it on an ephemeral loopback server. An approved institution may later run its own isolated evaluation container using the exported handler behind an independently reviewed private access boundary; do not bind it publicly or deploy it as a production route. The module itself starts no server. It returns 404 unless explicitly enabled in an isolated evaluation environment; Vercel production is unconditionally denied.

Operator configuration for that future **authorized isolated evaluation** (none configured by this change):

- `NOSHASHI_POLICY_EVALUATION_ENABLED=true`
- `NOSHASHI_POLICY_EVALUATION_ENVIRONMENT=isolated-evaluation`
- `NOSHASHI_POLICY_EVALUATION_GRANTS`: JSON array of 1–32 entries with `institution_id`, `token_sha256` (lowercase hex SHA-256 of the entire token), exact ISO UTC millisecond `issued_at`, `expires_at` (maximum 30 days), allowed classic XRPL `accounts` (1–16), and reference `profiles` (1–6). No raw tokens should enter configuration or logs. A private issuer supplies a dedicated token `nsh_policy_eval_` + 43-character canonical base64url encoding of 32 random bytes, communicated out of band and separately approved. No actual token, institution, account grant, or environment was provisioned.

Contract: POST /api/v1/policy/decide, exact Content-Length ≤256 KiB, Content-Type application/json, identity encoding, no framework-parsed request body, no chunked transfer, one Authorization bearer. Input is the [same offline snapshot](offline-policy-evaluation.md); its exact byte fingerprint is retained in the response. Duplicate sensitive headers, bad credentials, expired/revoked grants and account/profile scope mismatches fail closed. Incomplete evidence still abstains; coherent input still returns HOLD plus hypothetical reference-rule results, never payment authority. No URI lookup, RPC fallback, external webhooks, customer records, logging of raw evidence or billing. The transport scope is administrative metadata, not verified legal tenant identity; the nested receipt fingerprints the evaluation only.

Per-process controls: 10 calls in a minute per institution across its keys, two in-flight per institution, eight in-flight total, five-second raw-body deadline, no shared quota or durable tenant store. These controls do not establish production readiness. Do not substitute them for distributed controls, independent review or customer-approved data handling.

Run `npm test -- tests/policy-preview-http.test.js` for real loopback synthetic-grant exercises; no external data or production credentials. The public router/Vercel rewrites are regression-checked to ensure this preview is absent.

Before a real customer endpoint: verified unmet need and approved acceptance scope, customer/user identity and credential issuer trust, actual private authenticated ingress, peer-reviewed role/expiry grants, data minimization and retention, centralized quotas and replay/audit controls as appropriate, provider/source authorization, staging security tests with dedicated accounts, and independent review. A new release approval is required before registering or enabling any real external endpoint. No hosted customer access is represented by this implementation.
