# Pricing evaluation: proposed commercial tiers against live billing

Prepared 2026-12-01 for the owner's decision. **Nothing in this document is
live.** No price, plan, Stripe product or checkout path was changed. Live
prices stay as listed below until the owner approves a change, and each
change is listed under "If approved" with the exact files and Stripe
objects it touches.

## 1. What is sold today

Read from the code that charges for it, not from marketing copy.

| Product | Live price | Source |
|---|---|---|
| Free web tools and free API tier | $0 | `api/_lib/rippling-keys.js`, `stablecoin-keys.js` (12 requests/min) |
| Rippling Exposure API: Starter / Desk / Institution | $299 / $1,250 / $3,500 per month | `RIPPLING_PLANS` |
| Stablecoin Desk API: Builder / Team / Institution | $299 / $1,250 / $3,500 per month | `STABLECOIN_PLANS` |
| Pro (desktop and web workspace) | $749 per seat per month, $7,490 per seat per year | Stripe price `STRIPE_PRO_PRICE_ID`, pricing page |
| Institutional | $4,000 per month ($40,000 per year), unlimited seats | pricing page, contract |
| Enterprise | $10,000 per month ($120,000 per year) | pricing page, contract |
| Strategic Infrastructure | $20,833 per month ($250,000 per year) | pricing page, contract |
| Private Compliance Node | $75,000 per year, labelled *proposed* | pricing page |
| Ledger Evidence Reports | $250 to $15,000 per report | `api/_lib/evidence-tiers.js` |
| Verified Issuer / Issuer Watch | $49 / $19 per month | `evidence-tiers.js`, `create-checkout-session.js` |
| Reconciliation pilot | $1,250 one-time | `api/_lib/pilot-order.js` |

## 2. The proposal, tier by tier

| Proposed | Closest live equivalent | Change | Assessment |
|---|---|---|---|
| Developer API, $199/month | $299/month per API (Starter, Builder) | −33% per API | **Adopt, as one key across all public APIs** (see 3.1) |
| Professional dashboard, $299/month | Pro, $749 per seat per month | −60% | **Adopt as a single-seat tier**; keep Pro for teams (see 3.2) |
| Business dashboard, $999/month | none: a gap between $749/seat and $4,000/month | new | **Adopt**: this is the clearest gap in the ladder (see 3.3) |
| Institutional APIs, $5,000–$15,000/month | API Institution $3,500; Institutional $4,000; Enterprise $10,000 | +25–43% at the bottom | **Adopt as a range bound to scope**, not a list price (see 3.4) |
| Enterprise agreements, $100,000+/year | Enterprise $120,000/yr; Strategic $250,000/yr | consistent | **Keep the live figures**; "$100,000+" reads as a floor (see 3.5) |

## 3. Reasoning

### 3.1 Developer API at $199

Public XRPL data APIs set a low anchor for a developer buying with a
card. Bithomp's paid plans start at €30 a month; XRPScan prices by
usage or contract; general blockchain data APIs such as Whale Alert list
up to $699 a month. NOSHASHI is not a data API: every answer is a
decision-ready reading with a receipt. But a developer still compares a
first invoice with those numbers.

$299 *per API* means a team that wants payment checks and stablecoin
checks pays $598 before it has shipped anything. One $199 key covering
every public endpoint, at a higher rate limit than the free tier, is the
cleaner entry. The paid volume tiers ($1,250 and $3,500) stay as they
are; they are bought for fleet scans, reconciliation and reports, not
for access.

Risk: lower revenue per existing Starter or Builder subscriber. Grandfather
current subscribers at their price, and move them only if they ask.

### 3.2 Professional at $299, Pro unchanged

$749 per seat is a desk price. A single analyst, a small issuer or a
consultant will not start there. A $299 single-seat Professional tier
(workspace, alerts and exports for one person) sits below Pro without
undercutting it: Pro keeps multi-seat portfolios, policies and the audit
trail.

### 3.3 Business at $999

Today a team of three pays $2,247 a month for Pro seats, and the next
step is $4,000 for Institutional. A $999 tier for a small team (up to
three seats, the Developer API key, scheduled checks, evidence exports)
is where most of the illustrative target in section 4 comes from. It is
also the tier smaller payment companies and XRPL builders can buy
without procurement.

### 3.4 Institutional APIs, $5,000 to $15,000

These buyers procure; they do not check out. A published range is
useful because it qualifies the conversation, but the price should be
set by scope: endpoints, volume, support hours and contract terms. The
live $3,500 API Institution and $4,000 Institutional plans can continue
for existing scopes. New institutional quotes would start at $5,000.

Prerequisites before quoting $15,000: an SLA NOSHASHI can meet, a
security questionnaire answered, and references. The pricing page
already says SLAs with service credits are planned, not offered, and
that no independent security assessment is claimed. Those statements
stay true until they are not.

### 3.5 Enterprise

$120,000 and $250,000 a year are already above $100,000. Keep them.
"From $100,000 a year" can be stated as the floor for a customized
agreement.

## 4. The illustrative revenue target

Three institutional customers at $10,000 a month and ten business
customers at $999 a month:

    3 × $10,000  = $30,000
    10 × $999    =  $9,990
    MRR          = $39,990 a month, before expenses and taxes

This is arithmetic, not a forecast. NOSHASHI has no institutional
customers, partnerships or pilots to cite today, and nothing on the site
says otherwise. Reaching it means thirteen paying organizations, three of
them through procurement.

## 5. Costs that the prices must cover

- Hosting: static site and serverless functions; XRPL reads go to public
  nodes. Marginal cost per API call is close to zero today. It would
  rise with dedicated nodes, which an institutional SLA would require.
- Model calls: NOSH-X answers from the knowledge base with no key, and
  only calls a model when one is configured.
- The real costs are people: support, security review, procurement
  questionnaires, and the SLA. Those are what the institutional range
  pays for.

## 6. Pricing page changes made in this branch

None to prices. The page keeps every live price. The site now links
pricing from every page, and the API catalogue states each product's
price from the same plan constants that checkout uses.

## 7. If approved: what changes

| Change | Files | Stripe |
|---|---|---|
| Developer API $199, one key | new plan in `api/_lib/*-keys.js` or a shared key module; `create-checkout-session.js`; pricing and marketplace copy | new recurring price |
| Professional $299 | `create-checkout-session.js` (a new price id, as Pro has); pricing page | new product and price |
| Business $999 | pricing page tier; checkout or invoice path | new product and price, or invoice-only |
| Institutional range | pricing page copy | none (contract) |

Each needs the owner's approval, and Stripe objects are created by the
owner or with the owner's explicit go-ahead.

## Sources

- Bithomp API plans: <https://bithomp.com/es/learn/the-bithomp-api>, <https://docs.bithomp.com/#price-and-limits>
- XRPScan API pricing: <https://docs.xrpscan.com/api-documentation/pricing>
- Whale Alert API pricing: <https://developer.whale-alert.io/pricing.html>
- Chainalysis, Elliptic and TRM do not publish prices; they sell by contract.
