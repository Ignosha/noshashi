// Issuer-published native USDC deployments, from
// https://developers.circle.com/stablecoins/usdc-contract-addresses
// Identity only. An EVM token still needs an operator-reviewed code hash in
// TOKEN_REGISTRY before it can pass. XRPL and Stellar identities live with
// their own adapters. Bridged variants (USDC.e, USDbC) are left out on purpose.
export const knownTokens = Object.freeze({
  solana: ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"],
  ethereum: ["0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"],
  base: ["0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"],
  arbitrum: ["0xaf88d065e77c8cc2239327c5edb3a432268e5831"],
  polygon: ["0x3c499c542cef5e3811e1192ce70d8cc03d5c3359"],
});
