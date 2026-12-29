# Where’s my deposit? What an XRP receipt can tell you

**NOSHASHI community guide · 28 December 2026**  
By Joshua Edmond, founder of NOSHASHI, with AI writing assistance

Imagine you send 75 XRP to an exchange. Your wallet says the transfer succeeded. Twenty minutes later, the exchange still shows a zero balance. Should you send it again?

Pause. A second transfer could leave you with two payments to trace. Start by separating the record everyone can see from the one only the exchange can check.

## Follow the first transfer

In this fictional example, the exchange gave you a deposit address and destination tag 4812. Look up the transaction hash using a trusted XRP Ledger explorer. Check the network, transaction type and final result. For a standard XRP payment, look for a validated Payment with a result of `tesSUCCESS`. If the result is provisional or missing, keep the case open.

Next, compare the entire destination address with the exchange’s deposit instructions. Check the delivered amount. In raw XRPL data, native XRP is measured in drops. The value `75000000` represents 75 XRP.

Then compare the tag. Some exchanges use one wallet for many customers. The address directs the money to the exchange. The tag helps its software decide which customer to credit.

| What the record shows | What to do next |
| --- | --- |
| Correct address, 75 XRP delivered, tag 4812 | Ask the exchange to check its internal posting and any deposit requirements. |
| Correct address, 75 XRP delivered, tag 4821 | Flag the mismatch immediately through official support. Ask whether manual review is possible. |
| Different destination address | Recheck the original instructions and notify the sending service. Avoid assuming the exchange received the funds. |

A missing tag and a tag of zero are different. Keep the exact value in your notes.

## A useful support ticket

> I sent 75 XRP on the XRP Ledger at [UTC time]. The validated transaction is [hash]. My deposit instructions showed tag 4812 and the transaction shows 4821. Can you check whether you received it and explain your review process?

Use the provider’s private support channel. A public hash can connect your identity with wallet activity. Never send a recovery phrase, private key or sign-in code. A confirmed transfer alone cannot establish what an exchange posted internally, and recovery is uncertain.

## Help improve this guide

What question would your support team ask next? [Suggest a fictional example](https://github.com/Ignosha/noshashi/issues) without real addresses, account details or transaction hashes.

### Sources and disclosure

See [XRPL’s guide to destination tags](https://xrpl.org/docs/concepts/transactions/source-and-destination-tags), [transaction results](https://xrpl.org/docs/concepts/transactions/finality-of-results/look-up-transaction-results) and [payment monitoring](https://xrpl.org/docs/concepts/payment-types/robustly-monitoring-for-payments). NOSHASHI develops payment review software. The example is educational and uses no customer records.
