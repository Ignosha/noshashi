# Issuer evidence follow-through

This candidate extends existing scoped issuer history, stablecoin evidence and hosted alert workers rather than launching separate speculative products. No deployment, new subscription, external message or paid data request is included. The exact customer workflow and delivery requirements still need a qualified design partner.

| Issue | Concrete update | Remaining acceptance gate |
| --- | --- | --- |
| #87 | Reject out-of-order/nonprogressing history pages. Filter successful TrustSet action history by the exact holder and raw currency, with JSON or coverage-bearing CSV. Obtain a separate current bilateral state check from a ledger hash pinned to a validated ledger. Compare ordinary freeze flags across ledger_entry and account_lines and report raw RippleState deep-freeze bits separately. | Scheduled customer watch, independent source or signer evidence, broad current-state UI and end-to-end customer alert validation are not established. |
| #88 | Local CLI compares successive saved stablecoin obligation reports, checks SHA-256 receipt content integrity, exact asset identity, increasing ledger index/time, and exact decimal threshold. Outputs points and threshold evidence as JSON/CSV. | Continuous capture, persisted customer thresholds and delivery acknowledgments require validated workflows, an authorized data source and customer infrastructure. |
| #93 | The existing legacy issuer alert account read rejects unvalidated, malformed or mismatched AccountRoot/signing evidence. Baseline comparison refuses stale or backwards ledger indices. Existing wallet alert worker reuses validated bounded pagination and refuses incomplete-ledger cursor advancement. | This remains a source/fixture-tested code candidate; actual scheduler, authorized webhook and independently acknowledged delivery/outbox are not verified. Published OFAC XRPL address matches only; no clearance. |
| #94 | Exact-line scoped CSV and local observation comparison preserve searched scope and ledger/hash/receipt references. | Jurisdiction-specific forms, off-chain corroboration, authenticated source and regulator acceptance remain unknown. |
| #92 | Current-state evidence reports exact line flags rather than a numerical risk rating. Issuer/holder names here are caller-selected scope, not established beneficial identity. | Do not invent risk score, risk-free verdict, identity or regulatory clearance absent independent validation. |

## Entry points

- Existing `GET /api/issuer-history?issuer=ACCOUNT&holder=HOLDER&currency=RAW_CODE` for bounded TrustSet action events. Add `format=csv` for a coverage-bearing export, including a scope-only row when no matching events occur; the event tally is restricted to the selected line, but coverage and rows-read remain the entire issuer scan. The selected issuer and holder must be distinct valid classic addresses.
- `GET /api/issuer-history?issuer=ACCOUNT&holder=HOLDER&currency=RAW_CODE&view=state` asks for the **current validated bilateral line**, separately from history. It is deliberately not cached. Unknown/missing/unavailable/conflicting evidence fails with 502 and no freeze verdict. Ordinary freeze fields are matched across two ledger methods, deep-freeze fields read from the pinned RippleState; optional account_lines deep fields are cross-checked if returned. A negative flag does not prove global freeze absence, payment eligibility, identity, sanctions status or ownership. Two methods may use the same provider; neither authenticates consensus independently.
- Collect 2–50 authorized chronological JSON responses from the existing supply-log API for a single stablecoin into an array. Then, offline:

  ```sh
  node scripts/issuer-obligation-review.mjs reports.json 1000 json
  node scripts/issuer-obligation-review.mjs reports.json 1000 csv
  ```

  No network or credentials. CSV includes the two snapshot ledger hashes and receipt digests for each delta. The digest is unkeyed; it does **not authenticate producer, ledger consensus, or source**. A recomputed digest can accompany fabricated input. This is local review only. Gaps are not silently interpolated; obligations are not all circulating supply or backing.
- Hosted alert worker changes are not a live deployment. Cursor advancement describes ledger evidence, not delivery to every recipient; retry/outbox semantics and independent receipt acknowledgement remain separate gates.

Primary documentation: [ledger_entry](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/ledger-methods/ledger_entry), [RippleState](https://xrpl.org/docs/references/protocol/ledger-data/ledger-entry-types/ripplestate), [account_lines](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/account_lines), [account_tx](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/account_tx), [gateway_balances](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/gateway_balances). Existing alternatives already cover risk and sanctions monitoring: [Chainalysis XRPL support](https://www.chainalysis.com/blog/xrp-ledger-automatic-token-support-september-2025-2/) and [TRM wallet screening](https://www.trmlabs.com/crypto-compliance/wallet-screening). Confirm an uncovered independent evidence problem before commercial expansion.
