# Coverage batches over listed XRPL accounts

`scripts/xrpl-coverage-batch.mjs` reads every account in
`scripts/fixtures/xrpl-commercial-accounts.json` at one pinned validated ledger.
It is read-only and needs no API key.

```sh
npm ci
node scripts/xrpl-coverage-batch.mjs run batch.json            # latest validated ledger
node scripts/xrpl-coverage-batch.mjs run batch.json LEDGER_HASH
node scripts/xrpl-coverage-batch.mjs replay batch.json         # re-read the same ledger
node scripts/xrpl-coverage-batch.mjs coverage a.json b.json    # distinct accounts
```

Behind an HTTP proxy, set `NODE_USE_ENV_PROXY=1`. `run` never overwrites a file.

## What counts

- **Identity.** An account is listed only if its operator published it. The
  registry records the URL, the date and what was kept of the page. The on-ledger
  `Domain` field is not accepted, because any account can write any domain.
- **Evidence.** Both providers must return the same account, ledger hash, ledger
  index, flags, balance and owner count, marked validated. Escrow wallets also
  need identical, complete escrow lists. Anything else is `UNKNOWN` with a reason.
- **Retries.** Connection and RPC failures retry up to three times. A disagreement
  is never retried and never sent to a different provider.
- **Coverage.** The count is a union of accounts, so repeating a batch adds
  nothing. A batch whose rows no longer match its digest is refused. The digest
  detects edits. It is not a signature.

The default pair is InFTF (`xrplcluster.com`) and Ripple (`s2.ripple.com`). Set
`NOSHASHI_COVERAGE_PROFILE=tatum` to use InFTF and Tatum instead.

## Batch of 26 December 2026

[`docs/evidence/xrpl-coverage-2026-12-26.json`](../evidence/xrpl-coverage-2026-12-26.json),
ledger 109249335,
`5FDFD2CC2102A283753EB272CFA2073B5E873B605A2A8EE2B1DA27A498873E3B`.
A replay the same day matched all 57 rows.

| Operator | Accounts | Listing |
| --- | ---: | --- |
| GateHub | 34 | Public web configuration, 26 December 2026 |
| Ripple | 21 | `ripple.com/.well-known/xrp-ledger.toml`, 28 September 2026 |
| Circle | 1 | USDC contract addresses page |
| Schuman Financial | 1 | Smart contracts page |
| **Total** | **57** | **4 operators** |

Findings from the ledger:

- GateHub's REP issuer `rckzVpTnKpP4TJ1puQe827bV3X4oYtdTP` has GlobalFreeze set.
  This is a live positive global-freeze observation from both providers. The
  GHREP order book is one of the books that stayed UNKNOWN in the earlier samples.
- The RLUSD and USDC issuers have deposit authorization enabled. The RLUSD and
  EUROP issuers allow clawback.
- Ripple's 20 listed escrow wallets hold 30,800,000,000 XRP in escrow.

## Limits

- 57 accounts is not 57 companies. It is four, and none is a NOSHASHI customer.
- Ripple runs one of the two providers and 21 of the accounts. Use the Tatum
  profile to check those rows without a Ripple server.
- The Ripple listing is three months old. The Circle and Schuman pages were cited
  but not archived. Recheck listings before relying on an attribution.
- Balances are XRP drops in the account. They are not reserves, client assets,
  solvency, or evidence of any loss.
- Matching answers from two providers are not proof of consensus, and no result
  authorizes a payment.
