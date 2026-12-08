# Payment intent check

Updated 2026-12-02. This covers `POST /api/settlement-check`, response
schema `noshashi.settlement-check.v2` and rule version
`settlement-exceptions.v2`. In the Console it appears as **Payment intent
check** (`/console/#intent`).

The check answers the second of the four questions: *did the intended
destination receive the expected asset and amount?* It compares a payment
intent supplied by the caller with one validated XRP Ledger transaction. It
is read-only:
- no signing, custody, submission, routing or movement of funds;
- no account, key or storage.

## Coverage before this change

| Surface | What it does | Compares against an intent? | Receipt |
| --- | --- | --- | --- |
| `GET /api/v1/payment-receipt` (Console: Payment receipt) | Reports one transaction's result, parties, tag and delivered amount | No: facts only | Canonical, verifiable in the Console |
| `GET /api/delivered` | Delivered amounts across an account's recent payments; partial payments flagged | No | None |
| `GET /api/v1/stablecoin/payment` and `POST …/reconcile` | Delivered amount, lookalike issuer, short payment | Yes, for RLUSD and USDC only. Reconcile needs a paid key | Canonical |
| `POST /api/settlement-check` v1 (settlement desk page) | Invoice destination, tag, asset and amount against `delivered_amount`, partial-payment flag | Yes, for any XRP or issued asset | **Not canonical** |
| `POST /api/v1/policy/decide` (draft PR #244, not merged) | Account, credential and reserve policy verdict | No: pre-payment policy | Canonical |

## The gap

The intent comparison already existed, so no new endpoint was added. Four
problems kept it from serving as audit evidence:

1. **Its receipt could not be reproduced the way NOSHASHI documents
   receipts.**
   - v1 hashed `JSON.stringify` of the report in insertion order and left
     out the `limitation`.
   - The Console's Receipt check uses the platform's canonical form: sorted
     keys, with only the receipt removed.
   - So a genuine, unaltered settlement-check answer was reported as *"does
     not match … do not rely on it."*
2. **Assertions and facts were mixed.**
   - The caller's `expectation` sat beside the ledger evidence with no
     per-field statement of what was asserted, what was observed and where
     each came from.
3. **No expected sender, and no ledger time.**
   - The sender could not be checked.
   - The ledger close time was not reported.
4. **A missing record was reported as an outage.**
   - When the queried node did not hold the transaction, the API returned
     HTTP 503 "unavailable" instead of recording insufficient evidence.
   - Also, the check was not reachable from the Console.

## What changed

- **Canonical receipt over the whole response.**
  - It is computed with `api/_lib/asset-risk-receipt.js`, the same
    function used by payment-receipt, asset-risk and stablecoin.
  - It covers the `limitation`, the `expectation` and the raw ledger
    `evidence`.
  - `receipt.method` states the canonicalization. The Console Receipt check
    now verifies these answers.
- **Provenance.**
  - `provenance.asserted` is `"caller"`.
  - `provenance.observed` is `"validated_xrpl_transaction"` or
    `"unavailable"`.
  - `observed` holds ledger facts only, and is `null` unless the
    transaction identity and validation are confirmed.
  - `checks` has one row per asserted field:
    `{field, asserted, observed, result}`.
- **Optional expected sender.**
  - `expectation.source`, when supplied, is checked against the
    transaction's `Account`. A difference gives the finding
    `SOURCE_MISMATCH`.
- **Ledger context.**
  - `observed.ledger_close_time` comes from the node's `close_time_iso`
    (API v2) or `date` (seconds since 2000-01-01 UTC).
  - `observed.ledger_index` and `observed.partial_payment_flag` are also
    reported.
- **Not found becomes insufficient data.**
  - A node answer of `txnNotFound` becomes HTTP 200 with status
    `UNRESOLVED`, the finding `TRANSACTION_NOT_FOUND_ON_QUERIED_NODE` and
    a receipt.
  - Transport failures still return HTTP 503 with no conclusion.
- **Console entry.**
  - *Payment intent check*, under **After payment**.
  - It shows each field's asserted value, ledger value and result, with
    the findings, transaction result, partial-payment flag, ledger number
    and close time.
  - Its example uses a real mainnet payment (ledger 108,700,562); see the
    example below.

**Backward compatibility.** A v1 request (no `source`) gets the same
`status` and `findings` as before; tests check this. The fields `status`,
`findings`, `expectation`, `delivered`, `ledger_index` and `validated` keep
their meaning. The settlement desk page reads only those fields. Two things
are new:
- the receipt *digest format*, documented in `receipt.method`;
- the fields `schema`, `provenance`, `observed` and `checks`.

Receipts issued by v1 remain checkable by their own stated encoding.

## Request

```json
{
  "transaction_hash": "64 hex characters",
  "expectation": {
    "invoice_id": "your reference, 1–80 characters",
    "destination": "r… classic address",
    "destination_tag": 123,
    "source": "r… classic address (optional)",
    "expected_amount": "decimal string, no separators",
    "asset": { "kind": "xrp" }
  }
}
```

For an issued asset, `asset` is
`{ "kind": "issued", "currency": "USD" | "<40 hex>", "issuer": "r…" }`.
`destination_tag` omitted means *no tag expected*; a tagged payment then
fails that row. XRP allows at most six decimal places.

The existing safeguards are unchanged:
- POST with JSON only, and a 4 KB body limit;
- 10 requests a minute per caller, per warm instance (not a distributed
  quota);
- `Cache-Control: no-store`;
- only the transaction hash is sent to the ledger node. The invoice
  reference and the other expectations are never sent to it.

## Response (v2)

| Field | Source | Meaning |
| --- | --- | --- |
| `schema`, `rule_version` | NOSHASHI | `noshashi.settlement-check.v2`, `settlement-exceptions.v2` |
| `status` | Rules | `MATCHED`, `EXCEPTION` or `UNRESOLVED` (insufficient data) |
| `findings` | Rules | Codes, listed below |
| `expectation` | **Caller** | The validated, normalized assertion, echoed back |
| `observed` | **Ledger** | `transaction_type`, `transaction_result`, `source`, `destination`, `destination_tag`, `delivered`, `partial_payment_flag`, `ledger_index`, `ledger_close_time`; `null` when unconfirmed |
| `checks[]` | Both | `field` (destination, destination_tag, source, asset, amount), `asserted`, `observed`, `result` |
| `provenance` | NOSHASHI | `{asserted: "caller", observed: "validated_xrpl_transaction" \| "unavailable"}` |
| `delivered`, `ledger_index`, `validated` | Ledger | As in v1 |
| `network`, `source`, `observed_at` | NOSHASHI | Network, the public node that answered, and when it was read |
| `evidence` | Ledger | The node's raw `tx` result, for reproduction |
| `limitation` | NOSHASHI | What a match does not establish |
| `receipt` | NOSHASHI | `{algorithm: "SHA-256", method, digest}` over canonical JSON of everything above |

**`checks[].result` values:**
- `MATCH` or `MISMATCH`.
- `NOT_ASSERTED`: the caller did not assert it.
- `NOT_EVALUATED`: evaluation stopped first, because the payment failed or
  the asset differs.
- `UNAVAILABLE`: the ledger evidence for that field was not available.

**Findings:**
- `EXACT_LEDGER_MATCH`.
- Mismatches: `DESTINATION_MISMATCH`, `DESTINATION_TAG_MISMATCH`,
  `SOURCE_MISMATCH`, `ASSET_MISMATCH`, `UNDERPAYMENT`, `OVERPAYMENT`,
  `PARTIAL_PAYMENT_FLAG`.
- Exceptions that stop evaluation: `NOT_A_PAYMENT`, `PAYMENT_FAILED`.
- Insufficient data: `TRANSACTION_ID_UNCONFIRMED`,
  `VALIDATED_LEDGER_UNCONFIRMED`, `RESULT_UNAVAILABLE`,
  `DELIVERED_AMOUNT_UNAVAILABLE`, `TRANSACTION_NOT_FOUND_ON_QUERIED_NODE`.

## When the result is insufficient data

`UNRESOLVED` is returned, and no match or mismatch is concluded, when any
of the following holds:
- the node's transaction hash does not equal the requested hash;
- the transaction is not in a validated ledger, or has no ledger index;
- the result metadata is missing;
- `delivered_amount` is missing or unsupported. This includes
  MPT amounts and `"unavailable"`. The requested `Amount` is never
  substituted for it;
- the queried node does not hold the transaction (public nodes keep
  limited history).

A missing or failed read is not evidence that a payment failed, nor of
solvency or compliance.

## Deterministic rules, reused

Every comparison is in `evaluateSettlement()`
(`api/_lib/settlement-exceptions.js`):
- it is pure;
- amounts are compared as exact scaled integers (`BigInt`), with no
  floating point;
- the currency code is the raw 3-character or 40-hex code, and the issuer
  must match exactly.

The Console reads and displays the result; it computes nothing. NOSH-X can
suggest the workspace but never produces a verdict. No rule from the policy
engine (`src/lib/policy.ts`) or from PR #244 is duplicated here. That
engine decides whether an account may *send*; this check decides whether a
completed payment *matched* an intent.

## Limitations

- **One public node.** Evidence is read from one public node
  (xrplcluster.com, with fallbacks). Consensus is not independently
  verified, and node agreement is not checked for this endpoint.
- **What a match means.** A match means the ledger fields equal the
  caller's assertion. It is not business authorization, legal settlement,
  sanctions screening or compliance.
- **What the receipt means.** It shows that a saved answer has not been
  altered since it was issued. It is not a digital signature: anyone who
  rewrites the response can also rewrite the digest. Store the digest
  separately to detect that.
- **Duplicates.** One transaction is checked per call. Duplicate-payment
  detection across invoices exists only in the settlement desk's in-session
  queue.
- **MPT.** MPT payments return `UNRESOLVED` until MPT delivered-amount
  comparison is implemented and tested.

## Example

A real XRP payment on mainnet, as filled in by the Console example:
- **Transaction:** `63A0B9FB…11F3`, validated at ledger 108,700,562
  (2026-12-01T20:10:42Z).
- **Delivered:** 90.64648 XRP.
- **Recipient:** `rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh`, tag 100251420.
- **Sender:** `r97KeayHuEsDwyU1yPBVtMLLoQr79QcRFe`.

These values are a past observation, not a forecast.

## Cross-network expansion: the smallest useful interface (planned)

Today the network readers are separate modules, and nothing is shared
between networks:
- XRPL: `api/_lib/authority.js` and the routes;
- Stellar issuer authority: `api/_lib/stellar.js`, issuer controls only;
- Ethereum: RLUSD `totalSupply` in `api/_lib/rlusd.js`, supply only.

The settlement rules are XRPL-specific: drops, the 2000 epoch, `tesSUCCESS`,
`delivered_amount` and the `tfPartialPayment` flag. No payment adapter
exists for any other network, so none is claimed, and no shared code was
extracted. Nothing yet shows parity with a second network.

When a second network has a verified evaluator workflow, the payment
reader should return one normalized record. The pure comparison would then
move from XRPL fields to this record, with a parity test on the existing
XRPL fixtures:

```text
PaymentObservation {
  network:   { id: "xrpl:mainnet" | "<namespace>:<chain>", reader, endpoint }
  finality:  { state: "validated" | "final" | "pending" | "unknown",
               ledger_or_block, closed_at (ISO-8601, as reported) }
  transaction: { id, kind, result_code, succeeded: boolean }
  parties:   { source, destination, destination_ref (tag / memo / null) }
  asset:     { namespace: "native" | "issued" | "token-contract" | …, code, issuer_or_contract }
  delivered: { value: decimal string, scale (decimal places), source_field }
  flags:     { partial_or_variable_delivery: boolean }
  read:      { observed_at, method }
}
Receipt { version, algorithm: "SHA-256", canonicalization, digest }
```

Rules for adapters:
- **No floating point.** Amounts stay decimal strings with an explicit
  scale.
- **Finality.** Finality comes from the network's own rule (validated
  ledger, finalized block). A non-final read is always insufficient data.
- **Each field says where it came from.** Never fill a field from
  another field (no `Amount` substituted for a delivered amount).
- **Version receipts.** Bump the receipt version whenever the
  canonicalization or a decision would change for the same input.

### Next network: recommendation

**Stellar is the better technical fit, but this is conditional.** It
should be built only once a named evaluator confirms a Stellar payment
workflow. Today there is no verified customer workflow on any network, so
nothing is selected or built yet.

| | Stellar | Ethereum (RLUSD ERC-20) |
| --- | --- | --- |
| Existing code | Horizon reader for issuer authority (`stellar.js`) | `eth_call totalSupply` only |
| Asset model | Code + issuer account, close to XRPL issued assets | Token contract + 18-decimal integer units |
| Recipient reference | Memo, comparable to the destination tag | None native; needs off-chain mapping |
| Finality | Ledger close (SCP), deterministic | Needs a finalized-block rule; reorgs before finality |
| Delivered-amount risk | Path payments can deliver a variable amount, the same class of problem XRPL partial payments create | Transfer events must be decoded from logs; fee-on-transfer tokens deliver less |
| Free public access | Horizon (SDF), already used | Public RPC (publicnode), already used |

Choose Ethereum instead if evaluators' verified workflows are RLUSD
treasury movements across chains. Do not add a network to enlarge a market
claim. Mark both as **planned**.
