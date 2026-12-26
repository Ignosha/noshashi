# Payment review rehearsal

`scripts/payment-rehearsal.mjs` runs case review on consecutive real mainnet
payments. It is read-only.

```sh
node scripts/payment-rehearsal.mjs OUT.json START_LEDGER_INDEX [COUNT]
```

The payer's requested amount, recipient and tag stand in for a customer's
instruction. Payments are taken in ledger order, with no filtering by result.
Each one is also reviewed three more times with a wrong amount, a wrong tag and a
wrong recipient. A run fails if any payment is wrongly matched, wrongly refused or
given a result other than HOLD. Missing evidence makes the run INCOMPLETE.

## Run of 26 December 2026

[`docs/evidence/payment-rehearsal-2026-12-26.json`](../evidence/payment-rehearsal-2026-12-26.json),
400 payments from ledger 109249335 onward, read through InFTF and Ripple.

| Payment on the ledger | Count | Result |
| --- | ---: | --- |
| Delivered in full | 367 | All matched |
| Delivered a different amount or asset | 18 | None matched |
| Failed | 15 | None matched |
| Altered instructions (three per payment) | 1,200 | None matched |

No payment was UNKNOWN in this run.

## Limits

- Instructions came from the transactions themselves. A customer's own records
  may be incomplete or formatted differently.
- The run covers instruction matching. It does not cover issuer controls,
  signatures, approvals or logins.
- Ripple's server supplied both the sample and one of the two lookups. InFTF had
  to agree on every payment.
- 400 payments from a few minutes of one day do not establish an error rate.
