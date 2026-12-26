# Account-scoped payment evidence extensions — evaluation PR

No new hosted service, billing, accounting integration or claim of a complete
ledger index. Extend the existing bounded read-only `/api/delivered` account
scan and local Payment Review CLI, keeping their existing guardrails.

- `GET /api/delivered?account=CLASSIC_ADDRESS&from=YYYY-MM-DD&to=YYYY-MM-DD&format=profile`: profile of **observed direct successful payments only** (not all transaction types). Returns counts, top five external counterparties by payment count, and exact known delivery totals by asset identity/direction; never combines XRP with issued tokens, or different issuers. Self conversions are listed separately. Unknown delivered amounts count as unknown, not zero.
- `GET /api/delivered?account=CLASSIC_ADDRESS&from=YYYY-MM-DD&to=YYYY-MM-DD&format=flow`: account-incident directed payment edges, one per distinct observed transaction. Each includes endpoint addresses, hash, ledger index, timestamp, delivered asset and amount (null when unknown), and destination tag. Source fee is only reported for payments whose source is the queried account, as in the existing export. This is **not** a ledger-wide asset graph or a reconstruction of payment path hops.
- Both views reuse date checks, single-source range pinning, validated-row checks, pagination limits and completeness fields. End-of-history means available account history on the selected node, not full archive coverage or independent consensus proof. Recipient delivery is not the sender's debit or evidence of bookkeeping.
- Existing CSV/JSON delivery exports remain available without a new fee. Their scope is successful payments, not a tax statement or an arbitrary historical fiat quote.
- CLI `find-candidates` is local-only. It discovers actual hash candidates by exact memo-reference / destination / tag in a supplied export. It abstains on ambiguous records. It does not authenticate the export, check invoice amount, resolve unmatched records, credit an invoice, send records to NOSHASHI or authorize money movement. Existing Payment Review / Continuity is the next independent review step, and internal posting still remains to confirm.

## Issue status and remaining gates

| Issue | Verified contribution in this PR | What remains |
| --- | --- | --- |
| #115 | Account-incident graph JSON using existing export; unknown amounts explicitly null | Full issued-asset graph across the network, actual path hops, GraphML and archive coverage are not established. |
| #105 | Exact observed direct payment counts, counterparty counts, separated raw asset identities | All transaction types, 30/90-day completeness and trend series need a qualified operator requirement and suitable archive. |
| #104 | Offline memo candidate discovery as an optional first step for existing hash-based review | Hosted monitoring, authenticated invoice data, accounting integration, consent and an uncovered customer workflow remain unverified. |
| #91 | Existing CSV/JSON export and new scoped evidence views, explicit limits and no invented fiat valuation | Historical fiat prices require an authorized source and currency/time/coverage methodology; all transaction-type reporting needs full data coverage. |

## Existing solutions and protocol constraints

- [XRPL account_tx documentation](https://xrpl.org/docs/references/http-websocket-apis/public-api-methods/account-methods/account_tx): account-scoped results may cover a different ledger range from the request and use paginated markers.
- [Tatum XRP account transactions](https://docs.tatum.io/reference/xrpgetaccounttx) already offers account history; generic history alone is not a proven gap.
- [Cryptio reconciliation](https://www.cryptio.co/solutions/reconciliation/) describes broad accounting ingestion, reconciliation and downstream exports. Do not assume an institution lacks those services.
- Use the new views as supporting evidence for a specific operator's discrepancy, not a duplicate indexer/accounting suite or a marketed compliance rating. Ask whether an existing report already answers the decision before expanding scope.

These tests use fixtures and an offline CLI; passing them does not establish a
customer integration or production readiness.

## Second bounded implementation increment

- The raw payment export now uses the same validated account/range/hash/order
  checks as the derived JSON responses, carries the source and declared
  ledger range, and explicitly never claims complete history or applies
  requested date filters to the raw first page. Original rows remain intact.
  This closes an evidence-handoff gap affecting #115, #104 and #91.
- Profile responses add observed all-type account_tx counts and daily record
  counts in the scanned interval (including unsuccessful/non-payment
  records). No missing day is invented as zero. This advances #105 without
  a global index or commercial archive.
- Offline candidate output adds byte-level SHA-256 provenance for both input
  files and caller-supplied coverage claims. Explicit false validation or
  malformed range is rejected; records outside a supplied range are ignored,
  and a page-validation claim cannot override explicitly unvalidated rows.
  A candidate still requires independent Payment Review and accounting checks.

Existing account-history tools include the [XRPL transaction exporter](https://github.com/WietseWind/xrpl-tx-exporter-csv)
and [XRPSCAN](https://github.com/xrpscan/platform); we do not claim an uncovered
generic export market. [XRPL public server guidance](https://xrpl.org/docs/tutorials/public-servers)
limits public infrastructure capacity; commercial continuous monitoring needs
a suitable customer-controlled archive or contractual data provider.
Historical fiat valuation is not inferred from present-day market prices or
the existence of a historical price-oracle dataset. No global graph,
production monitoring, billing, or hosted accounting service is enabled.
