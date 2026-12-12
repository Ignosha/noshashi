# Stellar settlement evaluation

Protect can reconcile a known classic Stellar payment on an opt-in, institution-hosted Guard. On Public Network it supports native XLM and Circle USDC at the issuer pinned by the existing NOSHASHI withdrawal tooling. Testnet configuration supports native XLM. The endpoint's evidence is advisory and carries `authorizationGranted: false`.

## Configure the Guard

Set `check.enabled` and configure a credential. For scoped installations use the `analyst` role, the same role used for XRPL settlement. Add a `stellarSettlement` block with the intended network and two HTTPS Horizon endpoints from independent operators. The example uses placeholder endpoints. Choose sources that retain the needed transaction and ledger history and verify who operates them before relying on agreement.

```json
{
  "network": "stellar-pubnet",
  "horizonUrls": ["https://horizon-one.example/", "https://horizon-two.example/"]
}
```

The Guard verifies each origin's Horizon network passphrase before sending operation identifiers. Provider requests use read-only GETs, reject redirects, and have a shared deadline and a response size limit. Keep endpoint configuration and outbound network policy under operator control.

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

The supported operation is a single classic `payment` selected by its exact ID. Muxed accounts, path payments, and Soroban transfers remain unresolved. The adapter covers this payment only. Signer preflight, watch scheduling, and recovery coordination remain XRPL workflows. Keep network identifiers distinct when integrating evidence.

If hybrid evidence is enabled, verify `hybridEvidence` with `verifyHybridEvidence("stellar-settlement-reconciliation", report, proof, trustedKeys)` after removing the proof from `report`. An institution-operated broker needs to allow that purpose for the Guard's evidence key pair. Ledger account signing remains native to Stellar. The Guard can attest to what the configured Horizon sources returned, and the institution remains responsible for validating recipient ownership, credit posting, and production provider independence.
