# Stellar Community Fund: Build Award proposal (draft)

Draft prepared 2026-12-27 for the owner to review and submit. Not submitted.
Everything under "Proposal" is written to be pasted. The notes before and
after it are for the owner only.

## Before you submit

- **Route:** the interest form at <https://communityfund.stellar.org/awards>
  comes first. A full proposal is by invitation to an open round. Round #46
  closed on 2026-11-08; check the page for the next date.
- **Track:** Open Track. It asks for traction or proven domain knowledge.
  NOSHASHI has working software and no recorded revenue, so this is a
  stretch. Ask about an Instaward as well.
- **Source of the rules:** the SCF pages could not be opened from the
  drafting environment. The rules here come from search summaries of the
  handbook. Check the exact form fields, limits and tranche percentages.
- **You need to supply:** a short bio, a contact address, a demo video
  (optional, but it helps), and confirmation of the rate and total below.
- **Identity check:** an individual applicant completes it personally.

---

# Proposal

## Title

NOSHASHI Reconcile: open-source payment evidence for Stellar anchors and
payment companies

## One line

Check that a Stellar payment delivered the right amount of the right asset
to the right account with the right memo, whether it was a classic payment
or a contract transfer, and keep evidence anyone can recompute.

## Problem

A successful transaction does not show that an invoice was paid. The
operations team still has to check the destination, asset issuer, amount
and memo, then match the result to its own records.

Two things make this harder on Stellar:

1. **Value moves in more than one form.** A classic payment, a path payment
   and a contract transfer appear differently in ledger data. In one sample
   of 200 consecutive records from Horizon's public payments feed on
   2026-12-27, 111 were payments, 10 were path payments and 75 were contract
   invocations. Not every invocation is a transfer, but a tool that reads only
   payment operations misses the ones that are.
2. **Anchor records and ledger records are separate.** An anchor's SEP-24 or
   SEP-31 transaction record states an amount, a memo and a Stellar
   transaction hash. Someone still has to confirm that the ledger agrees.

## Solution

An open-source library and a hosted, read-only API. The caller supplies what
it expected. The tool reads the ledger and returns `MATCHED`, `EXCEPTION` or
`UNRESOLVED`, with named findings such as `UNDERPAYMENT`, `ASSET_MISMATCH`
or `MEMO_MISMATCH`.

- It never guesses. Missing or ambiguous evidence is `UNRESOLVED`.
- It never holds keys or funds, and never signs or submits transactions.
- Each review carries a SHA-256 receipt over canonical JSON, so a reviewer
  can detect any later change. It is a hash, not a digital signature.

## What already works

The code is public under the MIT license at
<https://github.com/Ignosha/noshashi>.

| Capability | Code |
|---|---|
| Check payments and path payments for destination, memo, source, asset and amount | `api/_lib/stellar-settlement.js` |
| Review up to 20 payments and total the shortfall per asset | `scripts/historical-review.mjs` |
| Check a USDC destination before sending, and reconcile it afterwards | `api/_lib/routes/stellar-withdrawal.js` |
| Show whether an issuer can freeze, claw back or restrict an asset | `api/_lib/stellar.js` |
| Match bank statement lines (ISO 20022 camt.053) to payments | `api/_lib/statement-match.js` |

The payment check has been run against live Horizon data, and its tests use
real captured transactions. The bank statement reader has been tested only
on constructed files, not on a real bank export.

**Not covered today:** contract transfers, claimable balances, muxed account
matching, SEP transaction records and testnet. This award would fund those.

## Why this is useful to Stellar

- Anchors and payment companies get a reusable check instead of each
  writing its own.
- Contract transfers and classic payments get the same result format.
- The rules, test cases and library are open source, so other teams can use
  them without the hosted API.

It complements block explorers, which show what happened. This compares what
happened with what a business expected.

## Technical architecture

```
Caller's expectation ----+
SEP-24 / SEP-31 record --+--> Normalizer --> Rules --> Report + receipt
                         |                    ^
Transaction hash --------+--> Ledger reader --+
                              (Horizon, Stellar RPC)
```

1. **Ledger reader.** One interface over two sources: Horizon for history,
   and Stellar RPC for recent transactions and contract events. Every fact
   records its source and ledger number.
2. **Transfer extractor.** Turns each supported operation or event into one
   record: from, to, asset, amount, memo and position in the transaction.
   For contract transfers it accepts a token as a classic asset only when
   the contract address matches the one derived from that asset's code and
   issuer. A token's self-reported name is never trusted.
3. **SEP importer.** Reads transaction records the anchor supplies and turns
   them into expectations. It needs no access to customer identity data.
4. **Rules.** Deterministic and versioned, using integer amounts with no
   floating point. AI is not used to decide a result.
5. **Delivery.** A JavaScript/TypeScript package and a stateless HTTP API.

**Main risks**

| Risk | Response |
|---|---|
| RPC keeps limited history | Use Horizon for older data; return `UNRESOLVED` when neither has it |
| A transaction makes several transfers to one account | Require the caller to name one; never pick automatically |
| Lookalike tokens | Match on issuer or derived contract address, not on name |
| Public endpoints limit requests | Configurable endpoints, bounded retries and caching of closed-ledger data |

## Deliverables and budget

Four months of full-time work by the founder. **Total: $48,000**, paid in XLM
under the program's terms.

| Tranche | Timing | Share | Amount |
|---|---|---|---|
| 0: Award accepted | Start | 10% | $4,800 |
| 1: MVP | End of month 1 | 20% | $9,600 |
| 2: Testnet | End of month 2 | 30% | $14,400 |
| 3: Mainnet | End of month 4 | 40% | $19,200 |

### Tranche 1: MVP

- Transfer extractor for payments, path payments, muxed accounts and
  claimable balances.
- Contract transfers of classic assets through the Stellar Asset Contract.
- **Check it:** a public test suite containing at least 30 real mainnet
  transactions, each listed by hash with its expected result, passing in
  public CI.

### Tranche 2: Testnet

- Stellar RPC reader and network selection (testnet or mainnet).
- SEP-24 and SEP-31 transaction record importer.
- Beta package on npm and a testnet API.
- **Check it:** a public script creates testnet payments, including short,
  wrong-memo and wrong-asset cases, and the API classifies every one
  correctly.

### Tranche 3: Mainnet

- Mainnet API, stable npm release, API reference and an anchor integration
  guide.
- Batch reviews of up to 100 payments with per-asset totals.
- Public security notes and a report of the measured error rate on the test
  suite.
- **Check it:** the API answers for mainnet hashes the reviewer chooses, and
  at least two outside teams have run it on their own transactions and given
  written feedback. No outside team has committed yet.

### Cost basis

| Item | Cost |
|---|---|
| Founder engineering: 4 months at $12,000 | $48,000 |
| Hosting and ledger access on free public tiers | $0 |
| **Total** | **$48,000** |

No marketing, token incentives, business development or legal costs are
included.

## After the award

The library stays MIT licensed. The hosted API keeps a free tier. Paid plans
for higher volume and support are intended to cover running costs. There is
no revenue to date.

## Team

Joshua Edmond, founder and sole developer of NOSHASHI. [Owner: add two or
three sentences of relevant experience, and links.]

## AI disclosure

The code, tests, documentation and this proposal were written with the help
of AI coding tools under the founder's direction. Results returned by the
product come from fixed rules, not from an AI model.

---

## Owner checks

1. **"No revenue to date"** is from the production database reading of
   2026-10-26 recorded in `docs/fundraising/model.py`. Update it if that has
   changed.
2. **The $12,000 monthly rate** is the founder salary assumption in the same
   file, not a market quote. The total must also fit your remaining SCF
   limit, reported as $150,000 across all awards.
3. **Four months full time** is an estimate. Lower the scope before you lower
   the time.
4. **The two outside teams** are the hardest deliverable. Contact anchors
   before you submit; a named, willing tester would strengthen the
   application more than any other change.
