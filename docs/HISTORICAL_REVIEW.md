# Historical payment review

The deliverable behind the $1,250 reconciliation pilot (`api/_lib/pilot-order.js`).
It runs on your machine against free public XRPL mainnet nodes. Nothing is
stored, billed or sent anywhere except the transaction hashes, which go to
the public nodes.

```bash
node scripts/historical-review.mjs review-input.json > review.json
```

## Input

A JSON array of at most 20 entries, the number the pilot terms cover. Each
entry uses the same expectation as `POST /api/settlement-check`:

```json
[{
  "transaction_hash": "63A0B9FB55A8B6BA808CC208F4E69EB7389F03F6FA07BE90318748B2C37111F3",
  "expectation": {
    "invoice_id": "CONSOLE-SAMPLE",
    "destination": "rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh",
    "destination_tag": 100251420,
    "expected_amount": "90.64648",
    "asset": { "kind": "xrp" }
  }
}]
```

The buyer supplies the expectations. They are the buyer's assertions, not
ledger facts.

## Output (`noshashi.historical-review.v1`)

- `payments`: one settlement-check v2 report per entry, with the node it was
  read from and a SHA-256 of the ledger response.
- `summary` (`noshashi.exposure-summary.v1`), per asset:
  - `expected_total`, `expected_total_evaluated` and `delivered_total`;
  - `shortfall_total` and `excess_total` (delivered minus expected, for the
    right payee and asset);
  - `unaccounted_total`, the whole expected amount where funds went to
    another destination, in another asset, failed, or the transaction was
    not a payment;
  - `by_finding`, a count and amount for each finding code;
  - `exception_lines`, each tied to its hash, invoice and ledger index.
- `reused_transactions`: one hash attached to more than one invoice.
- `receipt`: SHA-256 over the canonical JSON. The Console's Receipt check
  recomputes it.

## What the figures mean

Amounts in different assets are never added together, and nothing is
converted to USD. Unresolved payments (node lacks the transaction, or the
read failed) are counted, but they add nothing to shortfall: missing
evidence is not a loss. A shortfall is a difference between an assertion and
the ledger, not a finding of fault, fraud or recoverability.

## Verified 2026-12-27 on live mainnet

- `F3B8B18E…7A70` (ledger 107,587,014), checked against its own stated
  `Amount`: EXCEPTION, `UNDERPAYMENT` and `PARTIAL_PAYMENT_FLAG`, with a
  shortfall of 1.538957443523 CSC (162.6994990013102 stated, 161.1605415577872
  delivered).
- `63A0B9FB…11F3` (ledger 108,700,562): MATCHED, 90.64648 XRP.

Both were read from xrplcluster.com. Tests: `tests/exposure-summary.test.js`.
