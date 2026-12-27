# Native USDC contract review

Reviewed 2026-12-26 against finalized blocks. This backs the Ethereum, Base and Arbitrum entries in `api/_lib/payment/tokens.js`. It is a code identity check, not a security audit.

| Network | Finalized block | Token (proxy) | Logic contract |
| --- | --- | --- | --- |
| Ethereum | 26714830 | 0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48 | 0x43506849d7c04f9138d1a2050bbf3a0c054402dd |
| Base | 75506960 | 0x833589fcd6edb6e08f4c7c32d4f71b54bda02913 | 0x2ce6311ddae708829bc0784c967b7d77d19fd779 |
| Arbitrum | 536882094 | 0xaf88d065e77c8cc2239327c5edb3a432268e5831 | 0x86e721b43d4ecfa71119dd38c0f938a75fdb57b3 |

## Method and result

Source: Circle's public `circlefin/stablecoin-evm` repository at commit `fc85788`. Compiler: solc 0.6.12, optimizer on, 10,000,000 runs, OpenZeppelin 3.4.2, as that repository pins. Comparisons exclude the trailing compiler metadata and the linked library address.

| Contract | Ethereum | Base | Arbitrum |
| --- | --- | --- | --- |
| Logic, `FiatTokenV2_2` | Identical | Identical | Identical |
| Linked `SignatureChecker` library | Identical | Identical | Identical |
| Proxy | Not matched to source | Identical to Circle's `cached_artifacts` runtime | Identical to Circle's `cached_artifacts` runtime |

The Ethereum proxy dates from 2018 and used an older compiler. Its function table holds only the five standard proxy functions: `upgradeTo`, `upgradeToAndCall`, `implementation`, `changeAdmin` and `admin`.

## Controls

The compiled ABI has two read methods that can stop a transfer: `paused()` and `isBlacklisted(address)`. Both are pinned and read on every check. Circle can also upgrade the contract. That changes the logic hash and returns HOLD.

## Exit pools

Each entry uses the Uniswap V3 USDC/WETH 0.05% pool. The pool address came from the factory's own `getPool`, and the adapter repeats that lookup and checks the quoter's factory on every request.

## Renewing a hash

When `node scripts/payment-smoke.mjs` reports a mismatch, repeat this comparison against Circle's published source for the new logic contract before changing the hash. Do not copy the new hash from the chain alone.
