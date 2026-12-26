// Explicit opt-in public mainnet connectivity checks. No customer data or credentials.
import { ASSETS } from "../api/_lib/stablecoin.js";
import { USDC_ISSUER } from "../api/_lib/routes/stellar-withdrawal.js";
import { chains, chainNames, createAdapter } from "../api/_lib/payment/adapters.js";
import { knownTokens } from "../api/_lib/payment/tokens.js";
const endpoints = {
  xrpl: "https://xrplcluster.com",
  stellar: "https://horizon.stellar.org",
  solana: "https://api.mainnet-beta.solana.com",
  ethereum: "https://ethereum-rpc.publicnode.com",
  arbitrum: "https://arb1.arbitrum.io/rpc",
  polygon: "https://polygon-bor-rpc.publicnode.com",
  base: "https://mainnet.base.org",
};
const registry = {
  ethereum: {
    [knownTokens.ethereum[0]]: {
      approved: true,
      kind: "v3",
      pool: "0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640",
      quote: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      factory: "0x1f98431c8ad98523631ae4a59f267346ea31f984",
      quoter: "0x61ffe014ba17989e743c5f6cb21bf9697530b21e",
    },
  },
};
// Pass chain names to check only those: node scripts/payment-smoke.mjs xrpl
const wanted = process.argv.slice(2);
await Promise.all(
  (wanted.length ? wanted : chainNames).map(async (chain) => {
    const asset =
      {
        xrpl: ASSETS.usdc.currency + ":" + ASSETS.usdc.issuer,
        stellar: "USDC:" + USDC_ISSUER,
      }[chain] ?? knownTokens[chain][0];
    try {
      const reader = createAdapter(
        { chain, asset, amount: "1" },
        {
          [chain.toUpperCase() + "_RPC_URL"]: endpoints[chain],
          TOKEN_REGISTRY: JSON.stringify(registry),
        },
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
      // The other EVM networks have no default pool to price against.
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
