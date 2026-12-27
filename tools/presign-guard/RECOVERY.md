# Protect recovery coordination

Open an investigation when two payments may have settled against one invoice or a recipient reports a missing deposit. The recovery API ties the case to explicitly linked watches on the installation's configured XRPL or Stellar network, preserves the evidence available at each review, and records who took each case action. Financial decisions and recovery remain with the institution. All case responses carry `authorizationGranted: false`.

## Collect evidence and open a case

1. Create [monitoring watches](MONITORING.md) for the known transactions and verify the expected invoice, destination, tag or memo, asset, amount and optional source. Stellar watches also specify the exact payment operation. Invoice references are caller assertions. Only amounts with equal exact decimal values are treated as equivalent.
2. Wait for the monitor to poll, or open the case before evidence arrives. A missing-deposit case takes one watch. A suspected-duplicate case takes two to eight distinct watch IDs sharing the same asserted expectation. Every watch must belong to the local installation.
3. Use `POST /v1/protect/recovery/cases` on the monitoring API listener. Supply an operator credential, `Content-Type: application/json` and an `Idempotency-Key` with 16–128 letters, digits, periods, underscores or hyphens.

```json
{
  "kind": "suspected_duplicate",
  "watchIds": ["e976a71a-c6f2-4d43-9550-7c0eceec68c4", "ed0b572a-0ecd-45da-9be6-189714aaf7ac"]
}
```

## Interpret the assessment

| Outcome | Evidence and next step |
| --- | --- |
| `POSSIBLE_DUPLICATE` | At least two distinct XRPL transactions or Stellar payment operations each have a current, corroborated exact ledger match. Compare them with internal credit postings and confirm whether they were separately authorized. |
| `LEDGER_MATCH_CREDIT_UNCONFIRMED` | A single missing-deposit watch corroborates a payment matching the caller's assertion. Trace the recipient credit through the institution's books and confirm the destination and tag. |
| `LEDGER_EXCEPTION` | The missing-deposit watch has a current corroborated exception, such as a payment failure or underpayment. Investigate its settlement findings. |
| `HOLD` | Available evidence cannot support the case outcome. Freshness, incomplete polls, contradictory observations, and history limits can affect the result. |

A watch is current while active and within the smaller of two poll intervals and 30 minutes since its last finished check. The case includes each linked observation's event ID, timestamps, findings and evidence digests. A repeated payment reference counts once. XRPL uses the transaction hash. Stellar uses the operation ID, and `matchingOperations` lists each corroborated operation with its transaction hash. Contradictory observations for the same reference exclude it from the matching count. The assessment covers only the linked watches. A missing record can reflect a provider outage or historical retention. Credit posting and beneficiary control require evidence from the institution.

## Review, refresh and close

| Method and path | Result |
| --- | --- |
| `GET /v1/protect/recovery/cases` | Recent case summaries |
| `POST /v1/protect/recovery/cases` | Open a case and save its first assessment |
| `GET /v1/protect/recovery/cases/{id}` | Current case and assessment |
| `GET /v1/protect/recovery/cases/{id}/history` | Up to 100 latest revisions in descending order |
| `POST /v1/protect/recovery/cases/{id}/actions` | Apply an action to the expected revision |

Use a `recovery_reader` credential for reads and a `recovery_operator` credential for reads and writes. Monitor, signer, analyst and assurance roles have separate access. Keep all keys scoped to their installation. See the [pilot guide](PILOT.md) and [OpenAPI contract](monitor-openapi.json).

An action includes the current `revision` and one of `review`, `refresh` or `close`. `review` moves an open case to `UNDER_REVIEW`. `refresh` captures the latest eligible observations while the case is open or under review. `close` is available from `UNDER_REVIEW` and requires `disposition` of `internal_credit_confirmed`, `separate_legitimate_payments`, `resolved_externally` or `invalid_request`. The disposition records an operator assertion. Preserve separate supporting evidence in your internal case system.

Retry a write with the same credential ID, body and idempotency key to retrieve the originally committed revision. Use a new key for a new action. A stale revision or changed request under an existing key returns `409`. Case changes and idempotency records commit together. The store binds encrypted snapshots to each case and revision. The assessment hash identifies the exported observations and conclusions. Use a signed Protect reconciliation receipt when independent signature verification of transaction evidence is required.

The operator conducts outreach in the institution's authorized channels. Protect's recovery endpoints perform case management and evidence review. They have no access to transaction-signing, custody, refunds, insurance or payouts. Finalized blockchain transactions remain subject to their ledger rules.
