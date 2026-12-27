# Pilot terms: draft clauses for counsel

*Draft for review by qualified counsel. Not legal advice. Not in use.*
Prepared 2026-12-27. Nothing here changes the live pilot order. The live
terms are `PILOT.terms` in `api/_lib/pilot-order.js` (version
`pilot-2026-11-28.1`), and they stay as they are until the owner approves
counsel's final wording. See "Putting it live" at the end.

## Why

The live $1,250 pilot terms describe the scope, fee and timing only. They
have no liability cap, no non-custodial or not-advice statement, no
statement on who owns what, and no governing law. NOSHASHI's other terms
already cover all of these:

- the report terms (`/legal/report-terms/`, §§3, 7 and 10) cap liability at
  the amount paid and name Florida law;
- the MSA (`docs/legal/MSA.md`, §§2.2, 2.3 and 10) states what the service
  does not do and caps liability;
- the trial agreement (`docs/legal/TRIAL_NDA_IP.md`, §3) keeps NOSHASHI's
  IP.

As a sole proprietor, the seller is the owner personally, so these clauses
matter more than they would for a company. A contract cap binds only the
buyer. It does not protect against claims from people outside the contract
(see `docs/BUSINESS_SETUP.md` §2).

## Proposed clauses

Square brackets mark choices for counsel. The wording follows the existing
report terms and MSA where it can, so the documents agree.

**1. Parties.** These terms are between [owner's legal name], doing
business as NOSHASHI Labs (**NOSHASHI**), and the buyer named on the order
(**Buyer**).

**2. What NOSHASHI does and does not do.** NOSHASHI reads public ledger
records and documents the Buyer supplies, and compares them with the
payment details the Buyer states. NOSHASHI does not hold, take custody of,
transmit, sign, submit or move any money or digital asset. It does not ask
for or store private keys, seeds or account credentials, and it does not
execute transactions. NOSHASHI is not a money transmitter, payment
processor, bank, custodian, exchange or broker.

**3. Not advice.** The review is information about records. It is not
legal, regulatory, compliance, tax, accounting or investment advice. It is
not an audit opinion, attestation or assurance engagement, and it does not
determine that any person, payment or asset is or is not lawful or
compliant. The Buyer remains responsible for its own decisions, including
whether to credit, refund, resubmit or report any payment.

**4. Inputs and accuracy.** The Buyer's expected payment details and any
bank statements it supplies are the Buyer's own assertions and records.
NOSHASHI does not independently verify them with any bank or counterparty.
Ledger records are read from public servers at the ledger numbers the
review states. A record that cannot be read is reported as unresolved,
never as a match or a loss.

**5. Confidentiality.** NOSHASHI uses the Buyer's inputs only to perform
the review, keeps them confidential, and deletes them [within 30 days]
after delivery, unless the Buyer asks otherwise in writing or the law
requires them to be kept. [Counsel: align with the DPA if personal data may
be included.]

**6. Ownership.**
- NOSHASHI keeps all rights in its software, methods, rules, templates and
  know-how, including anything it develops or improves while performing the
  review. Nothing in these terms is a work made for hire or an assignment
  of any NOSHASHI intellectual property.
- The Buyer owns its inputs and the delivered review document, and may
  share the review with its auditors, advisers, board and regulators.
  NOSHASHI accepts no duty of care to anyone other than the Buyer because
  of that sharing.
- [Optional] NOSHASHI may describe the engagement publicly only with the
  Buyer's prior written consent, including any figures from the review.

**7. Limitation of liability.** To the extent the law allows:
- NOSHASHI's total liability arising from or relating to the pilot is
  limited to the fees the Buyer actually paid for it;
- NOSHASHI is not liable for indirect, incidental, special, consequential
  or punitive damages, or for lost profits, revenue, data or funds, even if
  advised of the possibility.

Nothing in these terms limits liability for fraud, or liability that cannot
be limited by law.

**8. No warranty beyond the description.** The review is provided as
described in these terms. [If the review materially fails to match this
description, the Buyer's remedy is correction, or a refund of the fee if
correction is not possible, notified within 14 days of delivery.]

**9. Law.** These terms are governed by the laws of the State of Florida,
USA. [Counsel: venue, or arbitration as in the online terms.]

## Variant for the $25,000 deposit pilot

The design-partner page describes this as one workflow, up to 100
historical cases and 30–45 days from kickoff, "subject to scope and written
agreement". It is not sold through checkout, so these clauses go into the
written agreement for each pilot:

- use clauses 1–9 above, with the cap in clause 7 at the fees paid for that
  pilot;
- add the measurements agreed under `docs/COMMERCIAL_PILOT_STRUCTURE.md`
  (baseline, success measures, reviewers), and state that results are
  measured with the Buyer and are not a guarantee of any outcome;
- if any custom work is done, add: "Custom configuration or code produced
  during the pilot is NOSHASHI intellectual property, licensed to the Buyer
  for the pilot term [and any subscription that follows]."

## Putting it live (needs owner approval)

Built 2026-12-27 and switched off. The pieces:

- `api/_lib/pilot-terms.js` holds the full terms (clauses 1–9 above, with
  the bracketed choices filled as proposed defaults: deletion within 30
  days, and correction or refund notified within 14 days). It also holds
  `approved: false`, a draft version, and `checkoutText()`: 540
  characters, which fit the two Stripe metadata fields. The text names the
  version and URL and carries the SHA-256 of the full terms.
- `scripts/build-pilot-terms.mjs` builds `/legal/pilot-terms/` only when
  `approved` is true. For counsel, run
  `node scripts/build-pilot-terms.mjs --preview preview.html`, which writes
  a local file and publishes nothing.
- `api/_lib/pilot-order.js` uses the full terms only when `approved` is
  true. Until then it uses the existing short terms and version
  `pilot-2026-11-28.1`, unchanged (kept as `LEGACY_TERMS`).
- `tests/pilot-terms.test.js` checks four things: the live order is
  unchanged while off; a draft version cannot ship as approved; the
  checkout text fits Stripe's limit; and the page's fingerprint can be
  recomputed from what it shows.

To switch on, after counsel approves:

1. Put counsel's final wording into `PILOT_TERMS.sections`. Section 1
   reuses the seller line from the published report terms. Update it once
   the DBA or corporation exists.
2. Set `version` to a dated version (for example `pilot-2027-01-15.1`) and
   `approved: true`.
3. Run the tests and the site build, merge, and check that
   `/legal/pilot-terms/` shows the same SHA-256 that checkout records.
4. Orders already accepted under `pilot-2026-11-28.1` stay under those
   terms. Their Stripe records carry that version.
