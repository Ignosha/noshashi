# A successful payment can still leave an invoice short

**NOSHASHI engineering note · 28 December 2026**  
By Joshua Edmond, founder of NOSHASHI, with AI writing assistance

A merchant expects 1,000 RLUSD. A customer sends a transaction hash. The transaction succeeded, the destination is correct and the payment instruction lists 1,000. Should the order ship?

One field can change the answer. In this fictional partial payment, the transaction metadata shows that 990 RLUSD reached the destination. The merchant still has a difference of 10 RLUSD to explain.

## Two records belong on the same screen

The first record is the **approved invoice**. It fixes the amount, asset, issuer, receiving address and any routing tag before the payment arrives. The second is the **validated ledger result**. If a system fills the invoice fields from the incoming transaction, it can make a wrong payment look like a perfect match.

For an XRP Ledger Payment, verify the network, validated status and successful transaction result first. Read `meta.delivered_amount` for the actual delivery. With partial payments enabled, the requested amount can exceed the amount delivered. Older records may have unavailable delivery data. Leave those unresolved until independently verified.

An issued asset also has an issuer. Match its exact currency code and issuer against your approved asset record before comparing amounts. Use decimal arithmetic and retain the original values. A familiar ticker on a screen is insufficient evidence of identity.

## A five-case test for a payments team

Assume a single-payment invoice for exactly 1,000 RLUSD, with an approved issuer, destination and required tag. Each row changes one condition. These are fictional test cases.

| Case | Expected handling |
| --- | --- |
| All fields match, 1,000 delivered, new hash | Record a ledger match. Check any remaining fulfillment rules. |
| 990 delivered | Record a 10 RLUSD shortfall. Check the agreement before attributing it to a fee. |
| 1,000 delivered by another issuer | Flag asset mismatch. Exclude it from the approved asset total. |
| Correct amount, required tag missing | Hold for allocation review. |
| The same successful hash appears in tomorrow’s export | Show the original match. Prevent a second credit. |

The last row can expose a problem even when every ledger check works. Deduplication has to survive restarts and cross the boundary between daily files. For a one-payment-per-invoice workflow, store the network and transaction hash under a uniqueness constraint and record the credit in the same database transaction. If two workers process the same event, only one should post it.

## The handoff matters

A useful exception note might read, “Invoice 014 expected 1,000 RLUSD. The approved issuer delivered 990 to the expected address and tag. The difference is 10. Payment operations will check the fee agreement before fulfillment.”

That note gives the next reviewer a specific decision. It also avoids claiming that an exchange credited a customer or that a fee was authorized.

[Suggest a sixth test case](https://github.com/Ignosha/noshashi/issues) using invented values only. Which case would catch a mistake in your workflow?

### Sources and disclosure

[Partial payments](https://xrpl.org/docs/concepts/payment-types/partial-payments) · [Transaction metadata](https://xrpl.org/docs/references/protocol/transactions/metadata) · [Monitoring for payments](https://xrpl.org/docs/concepts/payment-types/robustly-monitoring-for-payments)

NOSHASHI develops payment review software. The table describes proposed acceptance tests. It makes no claim about any provider’s production results.
