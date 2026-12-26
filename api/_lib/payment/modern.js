// @ts-check
/** @typedef {import('./ChainAdapter').ChainAdapter} ChainAdapter */
import {
  address as solanaAddress,
  getAddressEncoder,
  getProgramDerivedAddress,
  isAddress as solAddress,
} from "@solana/addresses";
import {
  isAddress,
  keccak256,
  toFunctionSelector,
  encodeAbiParameters,
  decodeAbiParameters,
} from "viem";
import {
  readGroup,
  Reader,
  D,
  controls,
  destination,
  check,
} from "./common.js";
import { knownTokens } from "./tokens.js";

const programs = [
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
];
const native = "So11111111111111111111111111111111111111112";
function units(amount, decimals) {
  check(Number.isInteger(decimals) && decimals >= 0 && decimals <= 38);
  const n = new D(amount).mul(new D(10).pow(decimals));
  check(n.isInteger() && n.gt(0));
  return BigInt(n.toFixed());
}
function listed(reader, id) {
  const registry = JSON.parse(reader.env.TOKEN_REGISTRY || "{}");
  return registry[reader.chainId]?.[id];
}
// An operator entry always wins, including one that withholds approval.
function canonical(reader, id) {
  const entry = listed(reader, id);
  const known = knownTokens[reader.chainId]?.includes(id);
  return (entry ? entry.approved === true : known) ? true : null;
}
/** @implements {ChainAdapter} */
export class SolanaAdapter extends Reader {
  mintRead;
  async start() {
    const [slot, genesis] = await readGroup([
      this.rpc("slot", "getSlot", [{ commitment: "finalized" }]),
      this.rpc("genesis", "getGenesisHash"),
    ]);
    check(genesis.startsWith("5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp"));
    const time = await this.rpc("time", "getBlockTime", [slot]);
    check(Number.isInteger(time));
    return this.context(slot, time * 1000);
  }
  async account(key, address, type) {
    const r = await this.rpc(key, "getAccountInfo", [
      address,
      {
        encoding: "jsonParsed",
        commitment: "finalized",
        minContextSlot: this.index,
      },
    ]);
    check(
      Number.isSafeInteger(r.context.slot) &&
        r.context.slot >= this.index &&
        r.context.slot - this.index <= 100,
    );
    if (r.value === null) return null;
    check(
      programs.includes(r.value.owner) && r.value.data.parsed.type === type,
    );
    return { ...r.value.data.parsed.info, program: r.value.owner };
  }
  mint(id) {
    return (this.mintRead ??= this.account("mint", id, "mint").then((m) => {
      check(
        m?.isInitialized === true &&
          [m.freezeAuthority, m.mintAuthority].every(
            (a) => a === null || solAddress(a),
          ),
      );
      check(units(this.intent.amount, m.decimals) < 2n ** 64n);
      return m;
    }));
  }
  async getAssetControls(id) {
    const m = await this.mint(id);
    const extensions = m.extensions ?? [];
    const delegate = extensions.find(
      (e) => e.extension === "permanentDelegate",
    );
    const review = extensions.some(
      (e) =>
        !["permanentDelegate", "metadataPointer", "tokenMetadata"].includes(
          e.extension,
        ),
    )
      ? ["TOKEN_EXTENSION_REVIEW"]
      : [];
    return controls({
      canonical: canonical(this, id),
      freeze: !!m.freezeAuthority,
      clawback: !!delegate,
      mintAuthority: m.mintAuthority,
      review,
    });
  }
  async verifyDestination(owner, id) {
    const m = await this.mint(id);
    const encoder = getAddressEncoder();
    const [ata] = await getProgramDerivedAddress({
      programAddress: solanaAddress(
        "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
      ),
      seeds: [owner, m.program, id].map((x) => encoder.encode(x)),
    });
    const a = await this.account("ata", ata, "account");
    if (!a) return destination([], ["ATA_MISSING"], false);
    check(a.owner === owner && a.mint === id && a.program === m.program);
    if (a.state === "frozen") return destination(["ATA_FROZEN"]);
    check(a.state === "initialized");
    return destination(
      [],
      a.extensions?.some((e) => e.extension !== "immutableOwner")
        ? ["ATA_EXTENSION_REVIEW"]
        : [],
    );
  }
  async getLiquidityDepth(id, amount) {
    const n = units(amount, (await this.mint(id)).decimals).toString();
    const query = new URLSearchParams({
      inputMint: id,
      outputMint: native,
      amount: n,
      swapMode: "ExactIn",
    });
    const source =
      this.env.SOLANA_QUOTE_SOURCE ??
      (this.env.JUPITER_API_KEY ? "jupiter" : "raydium");
    if (source === "raydium") {
      query.delete("swapMode");
      query.set("slippageBps", "100");
      query.set("txVersion", "V0");
      const response = await this.read(
        "raydium",
        "https://transaction-v1.raydium.io/compute/swap-base-in?" + query,
      );
      const r = response.data;
      check(
        response.success === true &&
          r.inputMint === id &&
          r.outputMint === native &&
          r.swapType === "BaseIn" &&
          r.inputAmount === n &&
          r.actualInputAmount === n &&
          /^[1-9][0-9]*$/.test(r.outputAmount) &&
          Array.isArray(r.routePlan) &&
          r.routePlan.length > 0 &&
          Number.isFinite(r.priceImpactPct),
      );
      // Raydium reports percentage points. Jupiter reports a fraction.
      return {
        fillable: true,
        slippageBps: new D(r.priceImpactPct).abs().mul(100).ceil().toNumber(),
      };
    }
    check(source === "jupiter" && this.env.JUPITER_API_KEY);
    const q = await this.read(
      "quote",
      "https://api.jup.ag/swap/v1/quote?" + query,
      null,
      { "x-api-key": this.env.JUPITER_API_KEY },
    );
    check(
      q.inputMint === id &&
        q.outputMint === native &&
        q.inAmount === n &&
        BigInt(q.outAmount) > 0n &&
        Number.isSafeInteger(q.contextSlot) &&
        Math.abs(q.contextSlot - this.index) <= 200,
    );
    return {
      fillable: true,
      slippageBps: new D(q.priceImpactPct).abs().mul(10000).ceil().toNumber(),
    };
  }
}
export const networks = {
  ethereum: 1,
  base: 8453,
  arbitrum: 42161,
  polygon: 137,
};
const slot =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
// Proxies older than EIP-1967, including Circle's USDC, use this slot:
// keccak256("org.zeppelinos.proxy.implementation").
const legacySlot =
  "0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3";
// Skip PUSH data so a selector or constant containing f4 is not treated as an opcode.
function hasDelegateCall(code) {
  const bytes = Buffer.from(code.slice(2), "hex");
  for (let i = 0; i < bytes.length; i++) {
    const op = bytes[i];
    if (op === 0xf4) return true;
    if (op >= 0x60 && op <= 0x7f) i += op - 0x5f;
  }
  return false;
}
const zero = /^0x0+$/;
const selector = (s) => toFunctionSelector(s).slice(2);
/** @implements {ChainAdapter} */
export class EvmAdapter extends Reader {
  inspection;
  async start() {
    const [chain, b] = await readGroup([
      this.rpc("network", "eth_chainId"),
      this.rpc("block", "eth_getBlockByNumber", ["finalized", false]),
    ]);
    check(
      Number(chain) === networks[this.chainId] &&
        /^0x[\da-f]+$/i.test(b.number),
    );
    this.block = b.number;
    return this.context(Number(b.number), Number(b.timestamp) * 1000);
  }
  /** @returns {Promise<readonly any[]>} */
  async call(to, signature, types, address) {
    const data =
      "0x" +
      selector(signature) +
      (address
        ? encodeAbiParameters([{ type: "address" }], [address]).slice(2)
        : "");
    const raw = await this.rpc(to + data, "eth_call", [
      { to, data },
      this.block,
    ]);
    check(raw.length === 2 + 64 * types.length);
    return decodeAbiParameters(
      types.map((type) => ({ type })),
      raw,
    );
  }
  inspect(id) {
    return (this.inspection ??= this.inspectCode(id));
  }
  async inspectCode(id) {
    const [code, current, legacy] = await readGroup([
      this.rpc("code", "eth_getCode", [id, this.block]),
      this.rpc("implementation", "eth_getStorageAt", [id, slot, this.block]),
      this.rpc("legacyImplementation", "eth_getStorageAt", [
        id,
        legacySlot,
        this.block,
      ]),
    ]);
    check(
      /^0x([a-f\d]{2})+$/i.test(code) &&
        [current, legacy].every((v) => /^0x[\da-f]{64}$/i.test(v)),
    );
    const impl = zero.test(current) ? legacy : current;
    let bytes = code.toLowerCase();
    const proxy = !zero.test(impl);
    const entry = listed(this, id.toLowerCase());
    let matched = entry?.runtimeHash === keccak256(code);
    if (proxy) {
      const implementation = await this.rpc("logic", "eth_getCode", [
        "0x" + impl.slice(-40),
        this.block,
      ]);
      check(/^0x([a-f\d]{2})+$/i.test(implementation));
      matched =
        matched && entry?.implementationHash === keccak256(implementation);
      bytes += implementation.toLowerCase();
    }
    // The operator attests to the complete control ABI for this exact deployment.
    // Selectors alone may raise warnings, never establish approval.
    const reviewed =
      matched &&
      Array.isArray(entry?.controls) &&
      entry.controls.every((name) =>
        [
          "paused()",
          "isBlacklisted(address)",
          "isBlackListed(address)",
          "isFrozen(address)",
        ].includes(name),
      );
    const has = (s) =>
      bytes.includes(selector(s)) || (reviewed && entry.controls.includes(s));
    const flags = [
      "isBlacklisted(address)",
      "isBlackListed(address)",
      "isFrozen(address)",
    ].filter(has);
    const blacklist =
      flags.some((s) => s !== "isFrozen(address)") ||
      ["blacklist(address)", "addBlackList(address)"].some(has);
    const freeze = has("freeze(address)") || has("isFrozen(address)");
    const review = [];
    if (!reviewed || (!proxy && entry?.implementationHash))
      review.push("CODE_REVIEW_REQUIRED");
    if (reviewed)
      this.readings.controlManifest = {
        runtimeHash: entry.runtimeHash,
        implementationHash: entry.implementationHash ?? null,
        controls: entry.controls,
      };
    if (!has("transfer(address,uint256)") || !has("balanceOf(address)"))
      review.push("ERC20_INTERFACE_UNCONFIRMED");
    if (
      (blacklist && !flags.some((s) => !s.includes("Frozen"))) ||
      (freeze && !has("isFrozen(address)")) ||
      (has("pause()") && !has("paused()"))
    )
      review.push("CONTROL_STATE_UNKNOWN");
    if (!proxy && hasDelegateCall(code)) review.push("POSSIBLE_DELEGATECALL");
    const paused = has("paused()")
      ? (await this.call(id, "paused()", ["bool"]))[0]
      : false;
    return {
      flags,
      report: controls({
        canonical: canonical(this, id.toLowerCase()),
        freeze,
        blacklist,
        pausable: has("pause()") || has("paused()"),
        paused,
        upgradeable:
          proxy ||
          has("upgradeTo(address)") ||
          has("upgradeToAndCall(address,bytes)"),
        review,
      }),
    };
  }
  async getAssetControls(id) {
    return (await this.inspect(id)).report;
  }
  async verifyDestination(address, id) {
    if (zero.test(address) || address.toLowerCase() === id.toLowerCase())
      return destination(["INVALID_RECIPIENT"]);
    const { flags } = await this.inspect(id);
    const [code, nonce, balance] = await readGroup([
      this.rpc("recipient", "eth_getCode", [address, this.block]),
      this.rpc("nonce", "eth_getTransactionCount", [address, this.block]),
      this.rpc("balance", "eth_getBalance", [address, this.block]),
    ]);
    const active = BigInt(nonce) > 0n || BigInt(balance) > 0n || code !== "0x";
    check(/^0x([a-f\d]{2})*$/i.test(code));
    for (const party of [address, this.intent.sender].filter(Boolean)) {
      for (const flag of flags)
        if ((await this.call(id, flag, ["bool"], party))[0])
          return destination(["TOKEN_ACCOUNT_RESTRICTED"]);
    }
    return destination(
      [],
      !active
        ? ["UNOBSERVED_RECIPIENT"]
        : code === "0x"
          ? []
          : ["CONTRACT_RECEIVER_REVIEW"],
      active,
    );
  }
  async getLiquidityDepth(id, amount) {
    const entry = listed(this, id.toLowerCase());
    const { pool, quote } = entry;
    check(
      isAddress(pool) &&
        isAddress(quote) &&
        id.toLowerCase() !== quote.toLowerCase(),
    );
    if (entry.kind === "v3") return this.v3Depth(id, amount, entry);
    check(!entry.kind || entry.kind === "v2");
    const [[a], [b], [x, y], [decimals]] = await readGroup([
      this.call(pool, "token0()", ["address"]),
      this.call(pool, "token1()", ["address"]),
      this.call(pool, "getReserves()", ["uint112", "uint112", "uint32"]),
      this.call(id, "decimals()", ["uint8"]),
    ]);
    const first = a.toLowerCase() === id.toLowerCase();
    check(
      (first ? a : b).toLowerCase() === id.toLowerCase() &&
        (first ? b : a).toLowerCase() === quote.toLowerCase(),
    );
    const [input, output] = first ? [x, y] : [y, x];
    const n = units(amount, decimals);
    check(input > 0n && output > 0n && n < 2n ** 256n);
    const received = (n * 997n * output) / (input * 1000n + n * 997n);
    const spot = n * output;
    return {
      fillable: received > 0n,
      slippageBps: Number(
        ((spot - received * input) * 10000n + spot - 1n) / spot,
      ),
    };
  }

  async v3Depth(id, amount, { pool, quote, quoter, factory }) {
    check(isAddress(quoter) && isAddress(factory));
    const [
      [a],
      [b],
      [fee],
      [sqrt, , , , , , unlocked],
      [decimals],
      [quoterFactory],
    ] = await readGroup([
      this.call(pool, "token0()", ["address"]),
      this.call(pool, "token1()", ["address"]),
      this.call(pool, "fee()", ["uint24"]),
      this.call(pool, "slot0()", [
        "uint160",
        "int24",
        "uint16",
        "uint16",
        "uint16",
        "uint8",
        "bool",
      ]),
      this.call(id, "decimals()", ["uint8"]),
      this.call(quoter, "factory()", ["address"]),
    ]);
    const first = a.toLowerCase() === id.toLowerCase();
    check(
      unlocked &&
        sqrt > 0n &&
        quoterFactory.toLowerCase() === factory.toLowerCase() &&
        (first ? a : b).toLowerCase() === id.toLowerCase() &&
        (first ? b : a).toLowerCase() === quote.toLowerCase(),
    );
    const n = units(amount, decimals);
    // Static tuple encoding for QuoterV2. All calls use the same finalized block.
    const pair = encodeAbiParameters(
      [{ type: "address" }, { type: "address" }, { type: "uint24" }],
      [id, quote, fee],
    );
    const found = await this.rpc("v3Pool", "eth_call", [
      {
        to: factory,
        data:
          "0x" + selector("getPool(address,address,uint24)") + pair.slice(2),
      },
      this.block,
    ]);
    check(
      decodeAbiParameters([{ type: "address" }], found)[0].toLowerCase() ===
        pool.toLowerCase(),
    );
    const params = encodeAbiParameters(
      [
        { type: "address" },
        { type: "address" },
        { type: "uint256" },
        { type: "uint24" },
        { type: "uint160" },
      ],
      [id, quote, n, fee, 0n],
    );
    const data =
      "0x" +
      selector(
        "quoteExactInputSingle((address,address,uint256,uint24,uint160))",
      ) +
      params.slice(2);
    const raw = await this.rpc("v3Quote", "eth_call", [
      { to: quoter, data },
      this.block,
    ]);
    const [out, after] = decodeAbiParameters(
      [
        { type: "uint256" },
        { type: "uint160" },
        { type: "uint32" },
        { type: "uint256" },
      ],
      raw,
    );
    const q192 = 1n << 192n;
    const square = BigInt(sqrt) ** 2n;
    const spot = n * (first ? square : q192);
    const received = out * (first ? q192 : square);
    check(after > 0n && received <= spot);
    return {
      fillable: out > 0n,
      slippageBps: Number(((spot - received) * 10000n + spot - 1n) / spot),
    };
  }
}
