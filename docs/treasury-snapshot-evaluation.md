### Offline treasury snapshot evaluation (separate command)

The experimental CLI is evaluation-only, not a hosted API or an investment
recommendation. Run in a local checkout with Node 18+:

```sh
node packages/cli/bin/noshashi-treasury-evaluation.mjs --input tests/fixtures/treasury-evaluation-synthetic.json --output evaluation.json
```

The example deliberately uses fictional values and a real public issuer address
only to demonstrate the format; it is **not evidence about that issuer**.
Provide independently authorized, redacted or synthetic snapshots only. The
command reads a regular local file up to 2 MiB, 25 issued assets; no network,
login, external feeds, credential, ledger signing, custody or trading is used.
Output is newly created (mode 0600 where supported) and never overwritten.
The input digest identifies exact input bytes, not evidence authenticity.

Each asset is scoped by exact currency and issuer. A position, optional
reference price, book, liability, holders and reserve declaration must reference
the same timestamp and a local evidence ID. Positions and prices are bounded
nonnegative decimal strings with at most eight fractional digits. No raw
quantities of different currencies are added. The reference mark is optional,
a declared snapshot mark rather than execution evidence. The book scenario
walks only funded quantities at or above an explicit minimum price, and
abstains if shared-funding deduplication or freeze status is not asserted.
No AMM, transfer fee, replenishment, automatic strategy or future price is modelled.

Holder metrics (top 1/5/10 and HHI) require an explicitly complete, uniquely
identified, reconciled asserted distribution. Percent-like metrics use basis
points rounded down; HHI is likewise rounded down. Nominal reserve comparison
requires a linked liability record, identical cutoff and the same explicitly
attested denomination and unit basis. Nothing verifies whether reserves exist,
are owned, held in eligible custody, accessible, redeemable, or have the stated
valuation. It is neither an attestation nor a legal, accounting or risk verdict.

Backlog scope: #120 allocation inputs, not optimizer/strategy; #118 nominal
comparison only, no backing claim; #96 scoped per-asset exposure; #95
reconciled concentration; #86 an explicit price-floor book scenario, not
time-to-liquidate or default prediction. No unattended collection, paid data
feed, dynamic alert/report scheduling or real customer data. An institution
must authorize source data, establish provenance, completeness, policy and
a measurable uncovered workflow before evaluation may advance.
