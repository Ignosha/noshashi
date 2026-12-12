# Stellar payment protection evaluation

Protect can review a classic Stellar payment intent, reconcile a known payment, and retain monitoring and recovery evidence. On Public Network it supports native XLM and Circle USDC at the issuer pinned by the existing NOSHASHI withdrawal tooling. Testnet supports native XLM. All assessments are advisory and carry `authorizationGranted: false`.

## Configure the Guard

Set `check.enabled` and configure a credential. For scoped installations use the `analyst` role for preflight and settlement. Add a `stellarSettlement` block with the intended network and two HTTPS Horizon endpoints from independent operators. The example uses placeholder endpoints. Choose sources that retain the needed transaction and ledger history and verify who operates them before relying on agreement.

```json
{
  "network": "stellar-pubnet",
  "horizonUrls": ["https://horizon-one.example/", "https://horizon-two.example/"]
}
```

The Guard verifies each origin's Horizon network passphrase before sending operation identifiers. Provider requests use read-only GETs, reject redirects, and have a shared deadline and a response size limit. Keep endpoint configuration and outbound network policy under operator control.

## Review a payment intent

Send `POST /v1/protect/stellar/preflight` with `destination`, `asset`, and `amount`. `source` and `memoId` are optional assertions. The Guard checks that both Horizon origins report the same fresh ledger across their account reads. For USDC, it checks the recipient's authorization and available trustline capacity. If supplied, the source is checked for visible spendable balance before fees and reserves. A missing or inconsistent snapshot returns `UNRESOLVED`. Retrying after the next ledger closes may resolve provider drift.

`READY_FOR_REVIEW` means the corroborated account and asset checks permit further review. Verify recipient memo policy, network fees, minimum reserves, the full transaction envelope, and signer policy separately. `EXCEPTION` identifies corroborated account or asset findings such as insufficient USDC trustline capacity. Issuer mint and burn flows, muxed routing, and Soroban and path payments require separate review. In hybrid mode verify the evidence with the distinct `stellar-preflight` purpose.

## Reconcile a payment

Send `POST /v1/protect/stellar/reconcile` with the Horizon `operationId`, enclosing `transactionHash`, expected `destination`, `asset` and exact decimal `amount`. Include `source` when the source account was part of the payment expectation. Use checksum-valid `G` addresses for the source and destination. Set `memoId` to the expected unsigned decimal ID as a string. Omitting it or sending `null` asserts the transaction has no memo. Operation IDs, memo IDs and amounts use strings to preserve precision.

```json
{
  "operationId": "26632327698337793",
  "transactionHash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "destination": "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  "asset": "XLM",
  "amount": "1.5000000",
  "memoId": null
}
```

These identifiers are illustrative. Supply the trusted references from your institution's own payment records. Each origin must bind the operation to its transaction paging token, the operation's position and the historical ledger sequence and hash. Both origins must agree on the material observation. The service compares the observed source, destination, asset and issuer, exact delivered amount, and memo against the assertion. The [OpenAPI contract](openapi.json) and [TypeScript client](client.ts) describe the route.

| Result | Operator interpretation |
| --- | --- |
| `MATCHED` | Two Horizon origins returned matching ledger and classic payment evidence. Compare with your internal credit records separately. |
| `EXCEPTION` | The corroborated payment differs from the assertion, or the observed transaction failed. Review the findings before taking action. |
| `UNRESOLVED` | Evidence is missing, incomplete, unsupported, or conflicting. Hold the case for review and check provider history and network identity. |

The supported settlement operation is a classic `payment` selected by its exact ID. Muxed accounts, path payments, and Soroban transfers remain unresolved. Keep network identifiers distinct when integrating evidence.

If hybrid evidence is enabled, verify `hybridEvidence` with `verifyHybridEvidence("stellar-settlement-reconciliation", report, proof, trustedKeys)` after removing the proof from `report`. An institution-operated broker needs to allow that purpose for the Guard's evidence key pair. Ledger account signing remains native to Stellar. The Guard can attest to what the configured Horizon sources returned, and the institution remains responsible for validating recipient ownership, credit posting, and production provider independence.

## Monitor and investigate

Create a separate [monitor installation](MONITORING.md) with the chosen `stellarSettlement` configuration and its own private database and key. Supply the settlement intent under `stellar` and a private `invoice_id` beside it. The worker keeps the invoice inside local encrypted storage. Webhook events include the Stellar network name as `networkId`.

Use [recovery cases](RECOVERY.md) to link watched payments. Repeated watches on one operation count once. Distinct classic payments within one Stellar transaction can raise `POSSIBLE_DUPLICATE` when each independently matches the same asserted invoice, amount, issuer, destination and memo. A ledger match still leaves internal credit unconfirmed. Confirm the disposition in the institution's own accounting system.
