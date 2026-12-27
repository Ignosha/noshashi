# Local XRPL policy review

Use Node 24 with the repository dependencies installed. Run this from the repository root with a public address approved for lookup.

    node scripts/policy-live.mjs rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh 1 d-retail

Public RPC operators see the account, ledger and connection metadata. The XRP amount and reference profile stay local. No keys or private records are required. The command reads a validated ledger, AccountRoot, FeeSettings and up to three credential pages. Continuations must stay on one provider. This is not independent provider corroboration.

The local evaluator fingerprints the collected snapshot and returns HOLD (exit 0) with conditional rules or INSUFFICIENT DATA (exit 1). Invalid input exits 2. On collection failure the fingerprint may cover just the request envelope. No raw evidence is archived. Neither a complete read nor a matching profile authenticates credentials or authorizes a payment.

For supplied snapshots and the private HTTP interface see [offline evaluation](offline-policy-evaluation.md) and [HTTP preview](policy-evaluation-http-preview.md). No public route is enabled.
