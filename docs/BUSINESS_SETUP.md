# Selling as a sole proprietor, then converting to a C-Corp

Owner plan, 2026-12-27, checked against this repository. Not legal or tax
advice. Fees and rules below are as commonly published and must be
confirmed on the official site before filing. Nothing here has been filed,
opened or signed.

## 1. Start selling now

| Step | Where | Cost | Status |
|---|---|---|---|
| EIN | IRS EIN Assistant on irs.gov (only the IRS site; third-party "EIN services" charge for the same free form) | $0 | not done |
| DBA for "NOSHASHI Labs" | Your home state. Florida: Fictitious Name registration on Sunbiz.org | Florida: $50 | not done |
| Business checking | Opened with the EIN and DBA | usually $0 | not done |

- **The DBA name must match the paperwork.** The live pilot order reads
  "Seller: NOSHASHI LABS" (`api/_lib/pilot-order.js`), and so do the site
  footer and the legal templates. Until a DBA is registered, sign as your
  legal name "doing business as NOSHASHI Labs", once it exists.
- **Florida only:** check the current Sunbiz instructions. Florida has
  required the fictitious name to be advertised once in a newspaper in the
  county of the principal place of business before registering.
- **Stripe:** the account receiving pilot payments should carry the
  business details and the EIN, and pay out to the business account. Do not
  change live Stripe settings from code; do it in the dashboard.

## 2. Contract guardrails: already in the templates

| Guardrail in the plan | Where it already is | Gap |
|---|---|---|
| Read-only, non-custodial | MSA §2.2 ("does not hold, custody, sign, submit or move any asset … ask for or store any private key"); site footer | Add an explicit "not a money transmitter, legal adviser or custodian" line to the pilot terms in `pilot-order.js` |
| Not advice | MSA §2.3 | none |
| Liability capped at fees paid | MSA §10.2 (12 months' fees); report terms §7 (amount paid for the order) | The $1,250 pilot terms in `pilot-order.js` state no cap. Add one, worded by counsel |
| IP stays with NOSHASHI | `docs/legal/TRIAL_NDA_IP.md` §3.1 (pre-existing IP stays with NOSHASHI) | Check each design-partner draft for work-for-hire or assignment language before signing |
| Entity details | MSA preamble: "a [●] [entity type]" | Fill in "[legal name], a sole proprietor doing business as NOSHASHI Labs" until the C-Corp exists |

**A contract cap is not a liability shield.** As a sole proprietor, a
claim outside the contract (negligence, or someone who never signed it)
can reach personal assets. A single-member LLC is the low-cost middle step
(Florida's filing fee is about $125). Many founders who expect to raise
skip it and form the Delaware C-Corp directly once the first payment
lands. Ask counsel which fits.

Changing `pilot-order.js` changes live checkout terms. That needs your
approval and counsel's wording, so it has not been done. Draft clauses for
counsel are in [legal/PILOT_TERMS_DRAFT.md](legal/PILOT_TERMS_DRAFT.md).

## 3. Path to a C-Corp and investors

| Milestone | Action | Cost (published, verify) |
|---|---|---|
| Launch | EIN, DBA, business checking | $0–$50 |
| First revenue | 1–2 historical reviews ($1,250) or a design-partner pilot | client-funded |
| Incorporate | Delaware C-Corp through Stripe Atlas or Clerky | about $500–$800, plus Delaware franchise tax and a registered agent each year |
| Raise | Assign NOSHASHI IP to the corporation; issue post-money SAFEs (YC's templates are free) | template $0; legal review extra |

**IP assignment checklist for the conversion:**
- Code: in the commit history of this checkout, every commit is by the
  owner account or by Claude sessions the owner ran. Any outside
  contributor or tester (for example, anyone given temporary Institution
  access) needs a signed assignment, or confirmation that they wrote no
  code.
- Domains (noshashi.app), the GitHub organization, Apple and Windows
  signing identities, Stripe, Vercel and Supabase accounts: list each and
  transfer it to the corporation.
- Trademark: no filing is recorded. A USPTO search before spending on the
  name is cheap insurance.
- File an 83(b) election within 30 days of receiving founder stock.

## Grants (non-dilutive)

The XRPL Grants program and the Stellar Community Fund both fund builders.
Amounts and rounds change; check each program's current page before
applying. Rules from the owner's instructions still apply: application
text is drafted here, and the owner submits it. Do not claim customers,
pilots or partners that do not exist.

The historical review is a natural grant deliverable: open-source,
read-only reconciliation across XRPL, Stellar and bank statements. It's
already in this repository and was checked against live mainnet payments.
The Stellar application is drafted in
[grants/STELLAR_SCF_PROPOSAL.md](grants/STELLAR_SCF_PROPOSAL.md).
