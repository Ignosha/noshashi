import { ASSETS } from "../api/_lib/stablecoin.js";
import { USDC_ISSUER } from "../api/_lib/routes/stellar-withdrawal.js";
// Explicit opt-in public mainnet connectivity checks. No customer data or credentials.
import { XrplAdapter, StellarAdapter } from "../api/_lib/payment/legacy.js";
import { SolanaAdapter, EvmAdapter } from "../api/_lib/payment/modern.js";
const endpoints = {
  xrpl: "https://xrplcluster.com",
  stellar: "https://horizon.stellar.org",
  solana: "https://api.mainnet-beta.solana.com",
  ethereum: "https://ethereum-rpc.publicnode.com",
  arbitrum: "https://arb1.arbitrum.io/rpc",
  polygon: "https://polygon-bor-rpc.publicnode.com",
  base: "https://mainnet.base.org",
};
const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
await Promise.all(
  Object.entries(endpoints).map(async ([chain, url]) => {
    const Adapter =
      { solana: SolanaAdapter, stellar: StellarAdapter, xrpl: XrplAdapter }[
        chain
      ] ?? EvmAdapter;
    const usdc = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
    const asset =
      {
        xrpl: ASSETS.usdc.currency + ":" + ASSETS.usdc.issuer,
        stellar: "USDC:" + USDC_ISSUER,
        ethereum: usdc,
      }[chain] ?? mint;
    const registry = {
      ethereum: {
        [usdc]: {
          kind: "v3",
          pool: "0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640",
          quote: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
          factory: "0x1f98431c8ad98523631ae4a59f267346ea31f984",
          quoter: "0x61ffe014ba17989e743c5f6cb21bf9697530b21e",
        },
      },
    };
    const reader = new Adapter(
      { chain, asset, amount: "1" },
      {
        [chain.toUpperCase() + "_RPC_URL"]: url,
        TOKEN_REGISTRY: JSON.stringify(registry),
      },
      fetch,
    );
    try {
      const ctx = await reader.start();
      const age = Date.now() - Date.parse(ctx.timestamp_utc);
      if (age < -5000 || age > (Adapter === EvmAdapter ? 1800000 : 120000))
        throw Error("stale head");
      console.log(chain, ctx.ledger_index_or_block, ctx.timestamp_utc);
      if (["xrpl", "stellar", "ethereum", "solana"].includes(chain))
        console.log(
          chain,
          "USDC depth",
          await reader.getLiquidityDepth(asset, "1"),
        );
    } catch (e) {
      console.error(chain, e.message, e.cause?.code ?? "");
      process.exitCode = 1;
    }
  }),
);
