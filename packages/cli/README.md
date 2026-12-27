# NOSHASHI Payment Review CLI

Read-only XRPL mainnet payment reviews. Node 18 or newer; no runtime dependencies.
The CLI is in source and is not published to npm.

1. Sign in at `/developers/portal/` and create a **Payment Review** API key.
2. Put that key in `NOSHASHI_REVIEW_KEY` through your shell's secure environment
   or secret manager. Never place it in arguments, source, screenshots or a URL.
3. Prepare `payments.json` containing a `rows` array:

```json
{
  "rows": [{
    "hash": "REPLACE_WITH_A_REAL_64_CHARACTER_HASH",
    "invoice": {
      "invoice_id": "invoice-001",
      "destination": "REPLACE_WITH_THE_EXPECTED_CLASSIC_ADDRESS",
      "expected_amount": "100.00",
      "asset": {"kind": "xrp"}
    }
  }]
}
```

These placeholders are not a ledger example. For issued tokens, use
`{"kind":"issued","currency":"USD","issuer":"THE_ACTUAL_ISSUER"}`.
Amounts stay decimal strings. Destination tags are optional whole numbers.

```sh
node packages/cli/bin/noshashi-review.mjs review --input payments.json --request-id invoice-batch-001 --output review.json
node packages/cli/bin/noshashi-review.mjs verify-receipt --input review.json
node packages/cli/bin/noshashi-review.mjs usage
node packages/cli/bin/noshashi-review.mjs runs
node packages/cli/bin/noshashi-review.mjs run --run-id RUN_UUID
```

CSV is also accepted. Columns:
`hash,invoice_id,destination,expected_amount,currency,issuer,destination_tag`.
Use XRP for native XRP; otherwise supply the exact currency and issuer.

Retries must reuse **both identical input and the same request ID**. A changed
payload receives 409. A processing run is not restarted. A saved replay is a
historical result. A submission or same-ID retry recovers that account’s processing
reservations aged ten minutes or more. Retrieving an individual expired run
also recovers that reservation. An expired run returns `failed` with
`result.code: reservation_expired` and its reserved quota is refunded. After a
definitively failed run, use a new ID to explicitly request another read. Output files are created with mode 0600 and never overwrite
an existing file. JSON is printed to stdout unless `--output` is set.

`NOSHASHI_REVIEW_API` can point to a development endpoint. HTTPS is required
except for localhost. The CLI refuses redirects before sending credentials.

Free: 25 records per UTC calendar month, up to 5 rows per request. Pro: 5,000,
up to 25 rows. Institutional and higher: 100,000, up to 25 rows, with a contract.
Browser, API and CLI share this new processing allowance; it is separate from
the existing Compliance API's verification credits. No automatic overage billing.
All completed results include full findings and evidence. Public single-payment
checks at `/delivered/` remain available without signing in.

Receipt verification only compares the hash of the identical canonical payload.
It does not identify the producer or independently verify XRPL consensus. A match
does not establish invoice-list completeness, allocate transactions, make an
accounting entry, prove compliance, or guarantee a payment's legal finality.
No keys are requested for wallets; the API key is only for NOSHASHI processing.

### Offline memo-reference candidate discovery

When the original transaction hash is unknown, you may search a saved bounded
`account_tx` export locally, e.g. a `format=raw` response from `/api/delivered`.
Prepare a file with 1–25 known invoice references; use the recipient account
in the export, and specify the destination tag explicitly (use `null` for an
untagged invoice, not zero):

```json
{"invoices":[{"invoice_id":"INV-123","destination":"REPLACE_WITH_RECIPIENT_ADDRESS","destination_tag":0}]}
```

```sh
node packages/cli/bin/noshashi-review.mjs find-candidates --input invoices.json --ledger account-tx.json --output candidates.json
```

This command performs no network request and requires no API key. Only exact,
ASCII memo references are considered. The results are **unverified candidate
hashes**, not matched or posted payments; a missing candidate is not proof of
non-payment. Review a candidate's exact issuer, delivered amount, network,
recipient, tag, duplicate history and internal records independently before
using it. No raw memo text is included in the output.

The local result now includes exact SHA-256 input-file hashes and byte
counts to help a reviewer identify the same imported artifacts. Reported
ledger range and pagination are caller-supplied claims, not authentication;
even a page claiming validation is not proof of settlement or complete
history. Explicitly unvalidated pages are rejected. If a range appears
in the export, a candidate must fall within it. The public raw endpoint
returns one validated page with source and range, not a date-filtered
archive. Use a customer-authorized archive/export for longer review periods.
