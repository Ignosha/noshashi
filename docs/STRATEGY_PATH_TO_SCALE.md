# Path to scale: the four strategic moves checked against the codebase

Prepared 2026-12-27 for the owner. This is a planning document. It changes
no price, plan, Stripe object, deployment or database, and it sends nothing.
It does not claim any customer, pilot, revenue, partner or prevented loss
exists. Where a figure appears, its source is named; where none exists, the
document says so.

## The arithmetic first

At a 10–12× ARR multiple, a $1B valuation needs roughly $85M–$100M ARR.

| Average contract value | Contracts needed for ~$90M ARR |
|---|---|
| $40,000 (Institutional) | ~2,250 |
| $120,000 (Enterprise) | ~750 |
| $250,000 (Strategic Infrastructure) | ~360 |
| $360,000 (owner's $30k/month hypothesis, unvalidated) | ~250 |

The fundraising model (`docs/fundraising/model.md`) puts the **upside**
scenario at $6M ARR by month 24. The gap from there to $90M is the whole
problem, and no single move below closes it. They compound only in order:
proof → breadth → pricing → standard → network data.

Today's commercial facts: live tiers run $40,000–$250,000 a year
(`docs/PRICING_EVALUATION.md` §1); the design-partner page offers a $1,250
historical payment review and a $25,000 XRPL deposit pilot. No paid pilot
has been recorded in this repository.

---

## 1. Close pilots and prove ROI

**Where the code stands.** The pilot path exists: `api/_lib/pilot-order.js`
($1,250), `docs/COMMERCIAL_PILOT_STRUCTURE.md` (scope, baseline, success
measures, go/no-go). The structure already requires a *buyer-measured
baseline* before success targets are set. That is the right foundation for
an ROI case.

**What has to change in the plan.** "Document exact dollar amounts saved"
cannot be done yet, because there are no pilot customers to measure. Two
honest substitutes exist now:

- **Measured mainnet incidence**, already in `PRODUCT.md`: 3 of 223
  consecutive payments carried the partial-payment flag, one delivering
  0.4% of the stated amount; over 90% of visible order-book depth on measured
  books could not fill. These are rates, not losses avoided. Present them
  as rates.
- **The $1,250 historical review as the loss-measurement instrument.** Run
  it over a prospect's own past deposits. Any underpayment, wrong tag or
  unfunded-liquidity finding it returns is a dollar figure the *buyer* can
  confirm against their books. That is the only way to get a "prevented
  loss" number that survives a procurement review.

**Built (2026-12-27).** `scripts/historical-review.mjs` runs the review
over up to 20 buyer-supplied payments against live mainnet and returns an
exposure summary (`api/_lib/exposure-summary.js`): expected vs delivered,
shortfall, excess and misdirected totals per asset, each exception tied to
its ledger hash, with a canonical receipt. See
[HISTORICAL_REVIEW.md](HISTORICAL_REVIEW.md). Each review is now a
case-study draft the buyer can confirm.

**Conversion target.** $1,250 review → $25,000 pilot → $120,000 annual. The
step that matters is the first: the review must surface a number the buyer
did not already know.

## 2. Go beyond XRPL

**Further along than the plan assumes.** `api/_lib/payment/adapters.js`
already registers seven networks behind one adapter contract
(`ChainAdapter.ts`): XRPL, Stellar, Solana, Ethereum, Base, Arbitrum,
Polygon. Native USDC is recognised on all seven. On Ethereum, Base and
Arbitrum the reviewed Circle contract code hashes are pinned, and an
upgrade returns HOLD (`docs/verify-payment.md`). Local OFAC address checks
are opt-in (`api/_lib/payment/ofac.js`).

So the stablecoin-issuer and EVM side of "chain-agnostic" exists as payment
verification. It does not yet exist for the deeper XRPL products (issuer
freeze rights, book integrity, provenance), which stay XRPL-only.

**SWIFT, FedNow and ACH are a different product.** They have no public
ledger to read. NOSHASHI's method (read validated public state, issue a
receipt) does not transfer directly. The free, realistic bridge:

- **Statement-to-ledger reconciliation.** Accept a customer-supplied
  ISO 20022 statement (`camt.053`) or payment message (`pacs.008`), parse it
  locally, and match each entry against the on-chain leg it claims to
  settle. Same verdict and receipt format. No bank connection, no
  credentials, no paid data feed.
- This is the "single source of truth across rails" in a form that can be
  built now. Direct FedNow or SWIFT gpi connectivity requires bank
  partnerships and paid access, and should not be promised.

**Built (2026-12-27).** The historical review reads `camt.053`
statements (`api/_lib/camt053.js`) and matches each payment's asserted bank
leg by reference (`api/_lib/statement-match.js`), behind the same receipt.
It has not yet been run on a real bank's export. `pacs.008` and NACHA ACH
files are not covered.

## 3. Move to volume-based pricing

**Agree with the direction, disagree with basis points.**

- NOSHASHI is not in the flow of funds. A basis-point fee on settlement
  volume asks a bank to pay a share of money NOSHASHI never touches.
  Treasury and procurement teams resist that, and it invites comparison
  with payment processors on terms NOSHASHI cannot match.
- The natural metered unit is the **verified payment** (one
  `verify-payment` or `settlement-check` call that returns a verdict and
  receipt). It scales with the client's volume, is auditable on both sides,
  and maps to what the software actually does.

**Proposed shape** (for owner review, not live): annual platform fee as
today, an included allowance of verified payments, then a per-verification
overage with a monthly cap that needs the buyer's approval to exceed.
`docs/COMMERCIAL_PILOT_STRUCTURE.md` already lists this as "base
subscription plus usage".

**What is missing.** There is no metering or usage-based billing in the
code. API keys enforce per-minute rate limits only
(`api/_lib/rippling-keys.js`, `stablecoin-keys.js`). Metering needs a usage
counter per key, a monthly rollup and a Stripe metered price. All three
touch live billing and need explicit approval before any change.

**Embedding.** `site/embed/v1.js`, the MCP server (`mcp-server/`) and the
OpenAPI spec already exist. These are the integration surfaces for cores,
custodians and exchanges. The plan is right that embedded placement is what
drives churn down; no such placement exists yet.

## 4. Build a regulatory and data moat

### Auditor and regulator seats

Cheap to offer, and the right move. One correction must come first.

**Exports today are hashed, not signed.** The receipt is a canonical SHA-256
digest (`api/_lib/asset-risk-receipt.js`). The pilot doc already says a
receipt "demonstrates record integrity, not an independent consensus
verification or digital signature". An examiner can check that a file was
not altered after a hash was published. They cannot check *who* issued it.
For an auditor standard, that is the gap.

**Next step (code).** Sign receipts with a NOSHASHI Ed25519 key, publish the
public key at a stable URL, and ship a free offline verifier (a single HTML
page or CLI) that needs no account. That is free to build and run, and it
is what makes a free auditor seat meaningful.

The "Asset Passport" today is built for **issuer authority only**
(`docs/AUDIT.md` §11). It should not be pitched to regulators as a full
asset assessment until it covers liquidity and holder concentration too.

"Regulators expect it during bank exams" is an outcome, not a step. It
follows years of adoption by examined institutions. Do not put it in
outreach.

### Network risk intelligence

**Conflict to resolve first.** The current product is built around
on-device adjudication and minimal disclosure (`PRODUCT.md`;
`docs/verify-payment.md` asks for consent before addresses go to
providers). Aggregating client checks into a shared feed reverses that
promise. It needs opt-in contract terms, a stated retention policy, and
anonymisation reviewed by counsel before any data is pooled.

**What can start now without client data.** The issuer drift monitor and
the book-integrity reads already work on public ledger state. Running them
across every XRPL issuer and publishing flag transitions and unfunded-depth
changes is a public-data intelligence feed that needs no customer and no
consent. It builds the brand the network effect would later sit on.

---

## Sequenced plan

| Order | Move | Builds on | Free to build | Needs owner approval |
|---|---|---|---|---|
| 1 | Dollar-exposure summary in the historical review (**built**) | settlement-exceptions.js | yes | no (code only) |
| 2 | Ed25519-signed receipts and an offline verifier | asset-risk-receipt.js | yes | public key publication |
| 3 | Public issuer-drift and book-integrity feed | issuer drift, book.js | yes | publishing |
| 4 | `camt.053` statement-to-ledger matching (**built**, not yet run on a real bank export) | historical review | yes | a real statement to verify with |
| 5 | Per-verification metering | rate-limit keys | yes (code) | live Stripe change |
| 6 | Free auditor seats | items 2 and 3 | yes | offer terms |
| 7 | Opt-in pooled risk data | items 3 and 6 | yes | legal review, contract terms |

Items 1–3 are code-only and can start on a branch now. Items 5–7 change
billing, terms or data handling and wait for an explicit decision.

## Target segment: cross-border processors and stablecoin settlement networks

Owner direction, 2026-12-27: lead with cross-border payment processors,
Stellar anchors and B2B stablecoin gateways rather than banks or
exchanges. This is the right segment for the product as built, for three
reasons the code supports:

- **They sit on the rails NOSHASHI reads.** XRPL and Stellar settlement
  checks and seven-network USDC verification exist today. Banks need
  SOC 2 and procurement first; exchanges already buy Chainalysis or TRM.
- **Their pain is the one the review measures.** Partial payments, wrong
  tags, frozen or lookalike assets and unfunded exit liquidity show up as
  shortfall and misdirected totals in the historical review.
- **Their volume suits a metered unit.** The per-verified-payment unit in
  section 3 grows with their throughput.

### Three corrections before this goes in a pitch

1. **ACH recovery is a demonstration, not a product.** Replay Check
   (`api/_lib/routes/replay-check.js`) uses fictional cases. Its own page
   says bank-sandbox testing is still pending. Do not claim
   "XRPL + Stellar + ACH from day one" until it runs on a real processor's
   exported records. The `camt.053` statement matcher (section 2) now
   exists, but it covers bank statements, not NACHA ACH files or returns,
   and it has not yet been run on a real bank's export.
2. **Sales-cycle and multiple figures are hypotheses.** "2–4 months" and
   "15–20× ARR" have no source in this repository. State them as
   assumptions or cite them.
3. **Basis points.** Section 3 still applies: price per verified payment.
   It scales with volume exactly as basis points would, without asking for
   a share of money NOSHASHI never touches.

### Nine-month plan, mapped to what exists

| Months | Goal | Tool already in the repo | Still to build | Owner action |
|---|---|---|---|---|
| 1–3 | 3–5 paid reviews or pilots with processors | `historical-review.mjs` (XRPL, Stellar, camt.053 bank legs), $1,250 pilot order, $25,000 pilot terms | Test on a real exported bank statement | Outreach sends; pilot scope and price per buyer |
| 1–3 | Measure hard results | Exposure summary per review; pilot baseline in `COMMERCIAL_PILOT_STRUCTURE.md` | Analyst-time comparison, recorded with the buyer | Agree the measures with each buyer |
| 4–6 | Convert to $60k–$120k annual terms | Live Institutional and Enterprise tiers | Per-verification metering | Contract terms; Stripe change approval |
| 4–6 | Pitch as multi-rail assurance | Seven-network `verify-payment`; review over XRPL, Stellar and camt.053 statements | ACH return/NACHA file matching; a real-record test | Approve the pitch wording |
| 7–9 | Raise an institutional seed | `docs/fundraising/` model and seed package | Signed receipts and an offline verifier (auditor portal) | Choose and contact funds |

The named funds (Ribbit, QED, Haun, Castle Island, Pantera) are a target
list, not relationships. The seed model already budgets SOC 2 Type I and
Type II ($60,000 and $84,000) and a penetration test, which matches
spending the round on becoming mandatory infrastructure.

The milestone that matters to investors is **committed ARR from processors
with measured results**. $180k–$360k from three contracts is the plan's own
figure: a goal, not a forecast.

## What this document does not establish

No buyer has agreed to any price here. No regulator or auditor has asked
for NOSHASHI exports. No prevented-loss figure exists yet. The valuation
arithmetic is a target, not a forecast.
