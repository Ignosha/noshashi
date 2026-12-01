# Competitive positioning: the decision and assurance layer for the XRP Ledger

Prepared 2026-12-01 from public sources (listed at the end). It positions
NOSHASHI by what the code does today, and avoids claims of uniqueness the
evidence does not support.

## The four operational questions

| Moment | Question | NOSHASHI today |
|---|---|---|
| Before payment | Is the asset acceptable under our policy, and is there executable liquidity? | Issuer Risk, Funded Liquidity & Slippage, Destination Preflight, Stablecoin controls |
| After payment | Did the intended recipient receive the approved amount? | Payment Receipt, delivered amounts, Payment Review, Stablecoin Payment Check |
| Exceptions | What went wrong, and what needs investigating? | Partial-payment and short-delivery flags, rippling exposure, issuer events, lookalike tokens |
| Audits | Can we reproduce the evidence behind each decision? | A validated ledger index and SHA-256 receipt on every reading; month-end statements; receipt check in the browser |

## The landscape

**Blockchain analytics and AML (Chainalysis, Elliptic, TRM Labs).**
Elliptic has monitored XRP since 2019. TRM Labs lists XRP Ledger support
for tracing, wallet screening, transaction monitoring and attribution.
Ripple Custody integrates Chainalysis or Elliptic for counterparty
screening. These answer *who is on the other side and are they
sanctioned or illicit*. They are sold by contract. NOSHASHI does not
attribute addresses to entities or score AML risk, and should not claim
to. It is complementary: a desk would run AML screening and NOSHASHI's
asset, liquidity and delivery checks side by side.

**XRPL explorers and data APIs (Bithomp, XRPScan, XRPL.org explorer).**
These show ledger state and history, priced from free to around €30 a
month at entry. They answer *what happened*. NOSHASHI answers *what a
team should decide*, from the same public data, with a receipt.
Explorers are not competitors for institutional budget, but they set the
price anchor for developers (see `PRICING_EVALUATION.md`).

**Protocol features (Clawback, Deep Freeze, Credentials, MPT controls).**
The ledger now gives issuers more power over holders: clawback since
2024, deep freeze, credentials, and MPTs with clawback and freeze built
in. Each new power is something a holder has to check before accepting
an asset. That growth in issuer powers is the strongest argument for
the Issuer Risk API.

**Issuer self-disclosure.** Issuers publish their powers in terms of use.
Ripple's RLUSD terms describe freezing by address. A public freeze of
RLUSD drained from an exchange (reported with TRM Labs data) showed those
powers being used. A holder's question, whether this issuer can do that
to *my* balance today, is answered from the issuer's ledger account. That
is what NOSHASHI reads.

## Where NOSHASHI is differentiated (supported by the code)

- **Funded depth, not quoted depth.** Order-book depth discounted to
  offers whose owners can deliver them. NOSHASHI's own mainnet
  measurement found over 90% of visible depth on some books could not
  fill (dated, on `/research/`).
- **Delivered amount as the settlement fact.** A partial payment can
  return `tesSUCCESS` having delivered a fraction of its stated amount.
- **One reading, one ledger, one receipt.** Issuer controls and liquidity
  read at the same validated ledger, each answer carrying a SHA-256
  receipt that anyone can recompute.
- **Deterministic decisions.** The policy engine has no model in the
  decision path. NOSH-X explains; it never decides.

## Claims to avoid

- "The only platform that…" No search was exhaustive. Say what NOSHASHI
  does and let buyers compare.
- AML, sanctions screening or entity attribution. NOSHASHI does not do
  them.
- Customers, partnerships, pilots or certifications that do not exist.
  The site already states that SLAs and an independent security
  assessment are planned, not offered.

## Underserved needs worth building toward

1. **One recorded decision per payment** (the planned Policy Decision
   API): a team's written policy applied to the readings, with a receipt
   for the file. The engine exists on the desktop; the hosted API does
   not yet.
2. **Stablecoin operations for payment companies.** Preflight, delivery
   proof, lookalike detection and month-end statements for RLUSD and
   USDC.
3. **Evidence an auditor re-runs.** Receipts that verify in a browser
   without trusting NOSHASHI's servers.

## Lashon Bush's BTSAF

Two searches on 2026-12-01 ("Lashon Bush BTSAF XRPL" and "BTSAF"
blockchain framework) found no public description of BTSAF. Nothing is
assumed about it here. If the founder can share a link or the full name,
it can be assessed as a competitor or a complement.

## Sources

- Elliptic, XRP monitoring: <https://www.elliptic.co/media-center/first-xrp-transaction-monitoring-system>, <https://www.elliptic.co/corpus/gen-3568/list-of-blockchains/xrp-ledger.html>
- TRM Labs, XRP Ledger coverage: <https://www.trmlabs.com/blockchain-coverage/ripple>
- Ripple Custody transaction screening: <https://docs.ripple.com/products/custody/compliance/transaction-screening/overview>
- XRPL compliance roadmap (clawback, deep freeze, credentials): <https://ripple.com/insights/the-next-phase-of-institutional-de-fi-on-xrpl>, <https://www.fxstreet.com/cryptocurrencies/news/xrpl-roadmap-highlights-regulatory-tools-future-defi-plans-202509230903>
- RLUSD freeze terms and reporting: <https://beincrypto.com/ripple-usd-stablecoin-freeze-legal-regulations>, <https://www.thecoinrepublic.com/2025/03/13/ripple-cto-reveals-why-rlusd-stablecoin-can-be-clawed-back/>
- Bithomp API plans: <https://bithomp.com/es/learn/the-bithomp-api>
- XRPScan API pricing: <https://docs.xrpscan.com/api-documentation/pricing>
