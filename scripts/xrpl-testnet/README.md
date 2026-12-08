# XRPL Testnet rehearsal

This local Node 22.18+ tool separates live, read-only Testnet observation from
synthetic policy examples. It does not call the hosted NOSHASHI API, accept
credentials or secret keys, debit credits, save receipts, or submit transactions.

```sh
node --test scripts/xrpl-testnet/check-selftest.mjs
node scripts/xrpl-testnet/check.mjs simulate freeze_review
node scripts/xrpl-testnet/check.mjs observe <public-testnet-transaction-hash>
```

Use `simulate` to exercise a consumer's response to the three documented
fixtures. Their outputs are scripted examples, not a policy decision or ledger
evidence. `observe` sends a transaction-hash lookup to the two fixed public
Testnet providers in the existing verifier. If one source responds and the
other has a transport failure, the tool tries Honeycluster, a separate
operator on the [official Testnet server list](https://xrpl.org/docs/tutorials/public-servers).
It never replaces a conflicting observation. Missing provider evidence returns
`UNVERIFIED`; there is no Mainnet fallback. A validated Testnet payment does not
approve an invoice. Do not treat Testnet results as production receipts.

This extracts a testable piece of PR #226 without changing hosted behavior,
credentials, deployments, private RPC setup, pricing, or release signing.
