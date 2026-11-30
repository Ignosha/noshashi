# Private Compliance Node evaluation
Build with a repository-root context. The image includes the verification Edge Function and the repository's Postgres migrations in /opt/noshashi/migrations. Bring a dedicated self-hosted Supabase stack (Auth, PostgREST and Postgres) and a private validated rippled endpoint on the same network. Apply the project's ordered migrations via the tenant's normal Supabase migration process. Expose the noshashi schema in PostgREST and provision an entitled test API key. This package does not provision those dependencies or a mainnet validator.

Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and NOSHASHI_TESTNET_RPC in the tenant secret manager. For mainnet also set NOSHASHI_MAINNET_RPC. Restrict outbound traffic to approved tenant infrastructure; verify DNS, TLS, backups and restore before handling business data. The private mode rejects an unconfigured RPC. Single-node dual-source payment verification cannot satisfy operator independence.

Run `docker compose -f enterprise/private-node/compose.yaml up --build` from the repo root. For Kubernetes push the built image to your registry and run `helm upgrade --install verify enterprise/private-node/chart --set-string image=REGISTRY/verify@sha256:DIGEST --set-string secretName=verify-config`. Use your private ingress and tenant authentication. Inspect GET /noshashi-verify for discovery.

## Engineer walkthrough
Send Authorization: Bearer YOUR_TEST_KEY and Content-Type: application/json. X-XRPL-Network accepts mainnet or testnet and overrides NOSHASHI_XRPL_NETWORK. Mainnet is the hosted default. Payment verification retains its existing network body field; conflicting explicit values return HTTP 400.

1. POST /noshashi-verify/sandbox/simulate with X-XRPL-Network: testnet and {"scenario":"freeze_review"} for hold. Use global_freeze or missing_credential for no-go. These fixed synthetic fixtures exercise the caller's response handling without billing or a ledger read.
2. POST an ordinary subject, domain and amount_xrp to /noshashi-verify on Testnet. Compare evaluation_only and synthetic flags. Testnet pre-trade evaluation does not create a production receipt or spend a verification credit. The payment/verify endpoint retains its existing credit and replay rules.
3. Repeat analysis on an address known only on Testnet. Remove the private RPC and confirm the request fails; use network flow logs to verify no public fallback. Exercise concurrent opposite-network requests. Verify the same idempotency key never replays a mainnet verdict on the Testnet pre-trade path.
4. Before commercial delivery, run the clean installation, backup restore, tenant isolation, outage and signed-release checks against an actual tenant. A deployment template does not establish an uptime SLA.
