# NOSHASHI settlement pilot

A local command-line evaluation for XRPL Testnet and Stellar Testnet. The runner uses fresh faucet-funded accounts. It signs a direct payment of 1 test XRP or 1 test XLM, saves the signed transaction in SQLite, and submits it on request. Stellar USDC trustline checks and payment reconciliation are a separate read workflow under the site's Stellar preview.

## Run a case

Use Node 24 and run these commands in this directory. Each case ID refers to a single payment. Repeat the example with another case ID and `stellar` for the other rail.

    npm ci
    npm test
    node pilot.mjs prepare corridor-example xrpl
    node pilot.mjs expect corridor-example 2750 USD synthetic-beneficiary
    node pilot.mjs submit corridor-example
    node pilot.mjs confirm corridor-example
    node pilot.mjs payout corridor-example sent provider-ref-1 2750 USD synthetic-beneficiary
    node pilot.mjs status corridor-example

The USD example is synthetic. A debit in test tokens does not produce a fiat payout. An operator records the external provider's status, amount in integer minor units, currency and redacted beneficiary reference. Use `provider-reported-delivered` when that is the provider's status, or `returned` for a return. The output compares those fields with the saved expectation and retains discrepancies in the event history. Provider authenticity and recipient bank credit require separate verification.

The SQLite file defaults to `pilot.sqlite`; set `NOSHASHI_PILOT_DB` to choose another path. In an environment that requires an HTTP proxy, use Node 24 with `NODE_USE_ENV_PROXY=1`. A temporarily unavailable ledger result leaves the case unconfirmed. Retry confirmation with the same case ID. Submission retries reuse the saved signed envelope. After expiry, inspect the original hash before opening a new case. Only the signed envelope and public case data persist. This is a single-operator testnet runner; production custody, stablecoin execution and multi-user approval are outside its scope.
