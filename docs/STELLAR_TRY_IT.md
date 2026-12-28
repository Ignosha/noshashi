# Check a Stellar payment against what you expected

Free, open source (MIT) and read-only. Give it a Stellar mainnet transaction
and the payment you expected. It reports whether the right amount of the
right asset reached the right account with the right memo.

It runs on your machine. The only thing it sends out is the transaction hash,
to the public Horizon server (horizon.stellar.org). It never asks for keys.

## Run it

You need Git and Node.js 20 or later.

```bash
git clone --depth 1 --filter=blob:none --sparse https://github.com/Ignosha/noshashi.git
```

```bash
cd noshashi && git sparse-checkout set api scripts docs && npm ci --omit=dev --ignore-scripts
```

```bash
node scripts/historical-review.mjs docs/examples/stellar-payment.json
```

The sample is a real mainnet payment of 1.44 USDC. The result shows
`"matched": 1`. Change `expected_amount` to `2` in the sample and run it
again to see a shortfall of 0.56 reported.

## Try your own payments

Copy `docs/examples/stellar-payment.json` and replace the values, with up to
20 payments in one file.

| Field | Meaning |
|---|---|
| `transaction_hash` | The Stellar transaction |
| `operation_id` | Optional. Needed only when one transaction pays the same account more than once |
| `invoice_id` | Any label you like |
| `destination` | The account that should have been paid (starts with G) |
| `expected_amount` | The amount, as text |
| `asset` | `{"kind": "native"}` for XLM, or `kind`, `code` and `issuer` as in the sample |
| `memo` | Optional, such as `{"type": "text", "value": "INV-7"}`. Leaving it out means you expect no memo |

## What it does not read yet

- Transfers made by smart contracts, including payouts to passkey wallets
- Claimable balances, account creation and account merges
- Testnet

The first two come back as `UNRESOLVED` with `TRANSFER_TYPE_NOT_READ`, which
means the tool can't tell. A testnet hash isn't found.

## Tell us what it got wrong

Open an issue at <https://github.com/Ignosha/noshashi/issues>. Issues are
public, so describe the problem without posting anything private.
