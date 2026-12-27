// Built-in token registry, in the same shape as TOKEN_REGISTRY. An operator
// entry for the same token replaces the whole built-in entry.
//
// Addresses are issuer-published native USDC, from
// https://developers.circle.com/stablecoins/usdc-contract-addresses
// Bridged variants (USDC.e, USDbC) are left out on purpose. XRPL and Stellar
// identities live with their own adapters.
//
// Hashes pin the exact code reviewed in docs/usdc-contract-review.md. A changed
// hash returns HOLD. Never refresh one from a chain read without a new review.
const controls = Object.freeze(["paused()", "isBlacklisted(address)"]);
export const reviewedTokens = Object.freeze({
  solana: {
    EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { approved: true },
  },
  ethereum: {
    "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": {
      approved: true,
      runtimeHash:
        "0xd80d4b7c890cb9d6a4893e6b52bc34b56b25335cb13716e0d1d31383e6b41505",
      implementationHash:
        "0xcdfb7d322961af3acae7a8f7ee8b69c205b36f576cc5b077f170c7eb8ecbe3ea",
      controls,
      kind: "v3",
      pool: "0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640",
      quote: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      factory: "0x1f98431c8ad98523631ae4a59f267346ea31f984",
      quoter: "0x61ffe014ba17989e743c5f6cb21bf9697530b21e",
    },
  },
  base: {
    "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": {
      approved: true,
      runtimeHash:
        "0xa6705a10bb756b5dea144591118be77d7af0c3eee3bf2dfe2583dcb0364fefab",
      implementationHash:
        "0x11b75a237997ab8328f65b2d5a55c10f0346d0a175741ed42ddf4f2c66b9e873",
      controls,
      kind: "v3",
      pool: "0xd0b53d9277642d899df5c87a3966a349a798f224",
      quote: "0x4200000000000000000000000000000000000006",
      factory: "0x33128a8fc17869897dce68ed026d694621f6fdfd",
      quoter: "0x3d4e44eb1374240ce5f1b871ab261cd16335b76a",
    },
  },
  arbitrum: {
    "0xaf88d065e77c8cc2239327c5edb3a432268e5831": {
      approved: true,
      runtimeHash:
        "0xad30d819dbc47814b7e6cb837fd7cc57fcb591479a38596ee93de4fc52e8c435",
      implementationHash:
        "0xda0578bf7fe0d04e320e166ab8f98061328fda8ae0a299882aeb38f1543c6a9d",
      controls,
      kind: "v3",
      pool: "0xc6962004f452be9203591991d15f6b388e09e8d0",
      quote: "0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
      factory: "0x1f98431c8ad98523631ae4a59f267346ea31f984",
      quoter: "0x61ffe014ba17989e743c5f6cb21bf9697530b21e",
    },
  },
  // Identity only. The deployed code has not been reviewed, so this holds.
  polygon: {
    "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359": { approved: true },
  },
});
