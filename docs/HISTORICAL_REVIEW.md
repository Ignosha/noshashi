# Historical payment review

The deliverable behind the $1,250 reconciliation pilot (`api/_lib/pilot-order.js`).
It runs on your machine against free public XRPL mainnet nodes. Nothing is
stored, billed or sent anywhere except the transaction hashes, which go to
the public nodes.

Run `npm ci` once first. To try it on Stellar payments, start with
[STELLAR_TRY_IT.md](STELLAR_TRY_IT.md).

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

### Stellar entries

Add `"network": "stellar"` to read the payment from Horizon
(horizon.stellar.org) instead. The rules are in
`api/_lib/stellar-settlement.js` (`stellar-settlement.v2`).

```json
{
  "network": "stellar",
  "transaction_hash": "dcc3481d8328342677c1fd3f0770370b95f7cc1cd0c2631242c57e9811efc5e9",
  "operation_id": "284405806559121410",
  "expectation": {
    "invoice_id": "STELLAR-USDC",
    "destination": "GCAQSQVXUJZPDND4EUWQYRCJ64IGQ3REQK2CVSXHUQQ26GCTEMIGJDSC",
    "expected_amount": "1.44",
    "asset": { "kind": "issued", "code": "USDC", "issuer": "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" }
  }
}
```

- `asset` is `{"kind": "native"}` for XLM or `{"kind": "issued", "code", "issuer"}`.
- `memo` is optional, for example `{"type": "id", "value": "42"}`. Leaving it
  out asserts the payment carries none,
  the same way an absent XRPL destination tag does. Types are `id`, `text`
  (up to 28 bytes), `hash` and `return` (64 hex characters).
- `operation_id` is optional. Without it the review picks the one payment
  to the destination. If the transaction has several, it returns
  `MULTIPLE_PAYMENTS_TO_DESTINATION` (unresolved) rather than guess.
- `payment`, `path_payment_strict_receive` and `path_payment_strict_send`
  are read. For path payments the delivered amount is what the destination
  received.
- If the operation list Horizon returns is shorter than the transaction's
  `operation_count`, the result is `OPERATIONS_INCOMPLETE` (unresolved).

Stellar findings: `MEMO_MISMATCH` in place of the XRPL tag finding, plus the
same `DESTINATION_MISMATCH`, `SOURCE_MISMATCH`, `ASSET_MISMATCH`,
`UNDERPAYMENT`, `OVERPAYMENT`, `PAYMENT_FAILED` and `NOT_A_PAYMENT`.
Stellar has no partial-payment flag.
`TRANSFER_TYPE_NOT_READ` (unresolved) means the money may have moved through a
contract call, claimable balance, account creation or account merge, which
the review doesn't read yet.

### Bank statement legs (camt.053)

A cross-border payment has two legs: the bank leg and the on-chain leg.
Give the buyer's own ISO 20022 `camt.053` statement files with
`--statement`, and add a `statement` leg to each entry it applies to:

```bash
node scripts/historical-review.mjs review-input.json --statement december.xml --statement january.xml > review.json
```

```json
"statement": { "reference": "E2E-2026-1042", "currency": "USD", "amount": "1.44", "direction": "CRDT" }
```

The leg is the buyer's assertion of what the statement should show. The
reader (`api/_lib/camt053.js`) handles `camt.053.001.02` and later, and
`api/_lib/statement-match.js` finds the line:

- `reference` must equal `EndToEndId`, `TxId`, `InstrId`, `MsgId`,
  `AcctSvcrRef`, `PmtInfId`, `UETR` or a structured creditor reference, or
  be a whole word of the unstructured remittance text;
- one line found: compare direction, booked status, reversal, currency and
  amount (`STATEMENT_UNDERPAYMENT`, `STATEMENT_OVERPAYMENT`,
  `STATEMENT_NOT_BOOKED`, `STATEMENT_REVERSAL`,
  `STATEMENT_DIRECTION_MISMATCH`, `STATEMENT_CURRENCY_MISMATCH`);
- several lines: `STATEMENT_REFERENCE_AMBIGUOUS` (unresolved);
- none: `STATEMENT_ENTRY_NOT_FOUND`, counted apart, since the line may sit
  outside the statement period;
- a batch entry whose details carry no individual amounts gives
  `STATEMENT_AMOUNT_UNAVAILABLE`, not a share of the total.

`statement_match.summary` gives, per currency, asserted, booked, shortfall
and excess totals; references used by two payments; and statement lines no
payment in the review accounts for. Fiat and on-chain amounts are never
compared with each other, since that would need an exchange rate.

The files stay on the machine running the review. A DOCTYPE is refused, so
a statement cannot pull in external entities. The limit is 5 MB and 10,000
lines per file.

**Not yet verified against a real bank's export.** The tests use a test
statement built to the camt.053 structure, labeled TEST throughout. Run one
real exported statement through the reader before using it in a pilot.

## Output (`noshashi.historical-review.v1`)

- `payments`: one settlement-check v2 report per entry, with the node it was
  read from and a SHA-256 of the ledger response.
- `summary` (`noshashi.exposure-summary.v1`), per network and asset:
  - `expected_total`, `expected_total_evaluated` and `delivered_total`;
  - `shortfall_total` and `excess_total` (delivered minus expected, for the
    right payee and asset);
  - `unaccounted_total`, the whole expected amount where funds went to
    another destination, in another asset, failed, or the transaction was
    not a payment;
  - `by_finding`, a count and amount for each finding code;
  - `exception_lines`, each tied to its hash, invoice and ledger index.
- `reused_transactions`: one hash attached to more than one invoice.
- `statement_match` (`noshashi.statement-match.v1`), when statements are given.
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

- Stellar `dcc3481d…c5e9` (ledger 66,218,387), second operation: MATCHED,
  1.44 USDC.

The XRPL payments were read from xrplcluster.com, the Stellar one from
horizon.stellar.org, in one review. Tests: `tests/exposure-summary.test.js`
and `tests/stellar-settlement.test.js`. The Stellar fixture is a set of live
Horizon records captured 2026-12-27.
