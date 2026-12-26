// Explicit opt-in public mainnet connectivity checks. No customer data or credentials.
import { ASSETS } from "../api/_lib/stablecoin.js";
import { USDC_ISSUER } from "../api/_lib/routes/stellar-withdrawal.js";
import { chains, chainNames, createAdapter } from "../api/_lib/payment/adapters.js";
import { reviewedTokens } from "../api/_lib/payment/tokens.js";
const endpoints = {
  xrpl: "https://xrplcluster.com",
  stellar: "https://horizon.stellar.org",
  solana: "https://api.mainnet-beta.solana.com",
  ethereum: "https://ethereum-rpc.publicnode.com",
  arbitrum: "https://arb1.arbitrum.io/rpc",
  polygon: "https://polygon-bor-rpc.publicnode.com",
  base: "https://mainnet.base.org",
};
// Pass chain names to check only those: node scripts/payment-smoke.mjs xrpl
const wanted = process.argv.slice(2);
await Promise.all(
  (wanted.length ? wanted : chainNames).map(async (chain) => {
    const asset =
      {
        xrpl: ASSETS.usdc.currency + ":" + ASSETS.usdc.issuer,
        stellar: "USDC:" + USDC_ISSUER,
      }[chain] ?? Object.keys(reviewedTokens[chain])[0];
    try {
      const reader = createAdapter(
        { chain, asset, amount: "1" },
        { [chain.toUpperCase() + "_RPC_URL"]: endpoints[chain] },
      );
      const ctx = await reader.start();
      const age = Date.now() - Date.parse(ctx.timestamp_utc);
      if (age < -5000 || age > chains[chain].maxAge) throw Error("stale head");
      console.log(chain, ctx.ledger_index_or_block, ctx.timestamp_utc);
      const controls = await reader.getAssetControls(asset);
      if (controls.canonical !== true) throw Error("USDC identity unconfirmed");
      if (controls.review.includes("ERC20_INTERFACE_UNCONFIRMED"))
        throw Error("USDC logic contract not found");
      console.log(chain, "USDC controls", JSON.stringify(controls));
      // Polygon has no reviewed code or pool yet.
      if (chain !== "polygon" && controls.review.length)
        throw Error("USDC code no longer matches the reviewed hashes");
      if (chain !== "polygon")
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
