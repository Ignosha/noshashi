# Stellar Community Fund: Build Award proposal (draft)

Draft prepared 2026-12-27 for the owner to review and submit. Not submitted.
Everything under "Proposal" is written to be pasted. The notes before and
after it are for the owner only.

## Before you submit

Checked against the official SCF site and handbook on 2026-12-27.

- **Applications are closed for now.** The interest form button on
  <https://communityfund.stellar.org/> is disabled and reads "2027 updates
  coming soon". Rules may change when it reopens, so check them again.
- **Route:** interest form first. A full proposal is by invitation.
- **Referral:** optional, but the handbook says SCF "relies heavily" on
  referrals. Only approved referrers count.
- **Track:** Open Track. It asks for traction or proven domain knowledge, so
  this is a stretch. The Integration Track needs a listed building block and
  an onchain volume target, and the RFP Track needs a matching open RFP. The
  RFP seen on this date, for web analytics, does not match.
- **Instawards** go through a local Ambassador Chapter. The program lists
  none in the United States, so ask SCF which one could take a US builder.
- **You need to supply:** a bio showing relevant past work, a contact address,
  a team video, and evidence of demand.
- **If you win:** you complete an identity check. Each tranche must be
  submitted within 90 days of the last payment, or the rest is forfeited
  unless SCF confirms a delay.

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
| Reconcile one classic payment only when two independent Horizon servers agree (evaluation software) | `tools/presign-guard/STELLAR.md` |

The payment check has been run against live Horizon data, and its tests use
real captured transactions. The bank statement reader has been tested only
on constructed files, not on a real bank export.

**Not covered today:** contract transfers, claimable balances, muxed account
matching and SEP transaction records. Testnet support is limited to native
XLM in the evaluation software. This award would fund the rest.

## Why this is useful to Stellar

- Anchors and payment companies get a reusable check instead of each
  writing its own.
- Contract transfers and classic payments get the same result format.
- The rules, test cases and library are open source, so other teams can use
  them without the hosted API.

## How it differs from existing tools

Matching a classic payment by memo, amount and destination is not new. Public
open-source projects already do it, including LedgerParity,
stellar-reconcile, nostro, Stellar Merchant Reconcile, PayMemo and OrbitTab.
This award would not pay for that part, which NOSHASHI already has.

| | Block explorers | Existing matching tools | This proposal |
|---|---|---|---|
| Shows what happened | Yes | Yes | Yes |
| Compares it with what was expected | No | Yes, for classic payments | Yes |
| Contract transfers, with the token's origin verified | Shown, not compared | Not found in their descriptions | Yes |
| Reads an anchor's SEP-24/31 records | No | Not found in their descriptions | Yes |
| Published test set of real transactions with expected results | No | Not found in their descriptions | Yes |

The test set is useful to those projects too: any of them can run it.

## Demand

There is no verified demand yet: no customers, no committed testers and no
revenue. [Owner: replace this with named teams and what they said. Do not
submit without it. This is the weakest part of the application.]

## Measuring growth on Stellar

Reported publicly each month, without collecting payment details: mainnet
transactions checked, share that were contract transfers, and number of teams
using the package or API.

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

Sixteen weeks of full-time work by the founder at $3,000 a week. **Total:
$48,000**, paid in XLM under the program's terms.

### Tranche 1: MVP (weeks 1 to 4)

| Deliverable | Cost | How to check it |
|---|---|---|
| 1.1 Extractor for payments, path payments, muxed accounts and claimable balances | $6,000 | Run the public command on a mainnet hash of each type |
| 1.2 Contract transfers of classic assets through the Stellar Asset Contract | $3,000 | A real transfer is matched; a token with a copied name is rejected |
| 1.3 Public test set of at least 30 real mainnet transactions with expected results | $3,000 | Every case passes in public CI |

### Tranche 2: Testnet (weeks 5 to 9)

| Deliverable | Cost | How to check it |
|---|---|---|
| 2.1 Stellar RPC reader and network selection | $4,500 | The same payment gives the same result from RPC and Horizon |
| 2.2 SEP-24 and SEP-31 transaction record importer | $4,500 | Sample records import and match testnet payments |
| 2.3 Beta npm package and testnet API | $3,000 | A public script sends short, wrong-memo and wrong-asset testnet payments, and all are classified correctly |
| 2.4 Threat model and monitoring plan, using Stellar's templates | $3,000 | Both documents are published in the repository |

### Tranche 3: Mainnet (weeks 10 to 16)

| Deliverable | Cost | How to check it |
|---|---|---|
| 3.1 Mainnet API with the monitoring from 2.4 running | $7,500 | It answers for hashes the reviewer picks; the status page is public |
| 3.2 Stable npm release, API reference and anchor integration guide | $6,000 | A developer can follow the guide from install to first result |
| 3.3 Batch reviews of up to 100 payments with per-asset totals | $4,500 | A 100-payment mainnet batch completes and its totals reconcile |
| 3.4 Trials by at least two outside teams, and a published error rate | $3,000 | Written feedback and the report are public, with the teams' permission |

No outside team has committed yet.

### Payment schedule

The deliverables cost $12,000, $15,000 and $21,000. SCF pays on its own
schedule:

| Payment | When | Share | Amount |
|---|---|---|---|
| 0 | Award accepted | 10% | $4,800 |
| 1 | Tranche 1 approved | 20% | $9,600 |
| 2 | Tranche 2 approved | 30% | $14,400 |
| 3 | Tranche 3 approved | 40% | $19,200 |

Hosting and ledger access use free public tiers at $0. No audit, marketing,
token incentive, business development or legal costs are included, and none of
the budget covers past work.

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
2. **The $3,000 weekly rate** is the $12,000 founder salary assumption in the
   same file spread over four weeks, not a market quote.
3. **Sixteen weeks** is an estimate. Lower the scope before you lower the time.
4. **The two outside teams** are the hardest deliverable. Contact anchors
   before you submit; a named, willing tester would strengthen the
   application more than any other change.
5. **The comparison table** comes from search summaries of those projects, not
   from testing them. Open each repository before you submit, because a
   reviewer may know them.
6. **Existing Stellar work in `tools/presign-guard`** overlaps with deliverable
   2.1. Keep the application to new work only.
