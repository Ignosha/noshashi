import { createHash as hashKey } from "node:crypto";
import { it, expect, vi, afterEach } from "vitest";
import { verify, parse } from "../api/_lib/payment/verify.js";
import { decide } from "../api/_lib/payment/policy.js";
import handler from "../api/_lib/routes/verify-payment.js";
import { ASSETS } from "../api/_lib/stablecoin.js";
import { USDC_ISSUER } from "../api/_lib/routes/stellar-withdrawal.js";
import { keccak256, toFunctionSelector } from "viem";
const runtime =
  toFunctionSelector("isBlacklisted(address)") +
  toFunctionSelector("balanceOf(address)").slice(2) +
  toFunctionSelector("transfer(address,uint256)").slice(2);
const time = 1700000000;
const now = () => time * 1000;
const word = (n) => BigInt(n).toString(16).padStart(64, "0");
const address = (n) => "0x" + word(n).slice(-40);
const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const owner = "11111111111111111111111111111111";
const accounts = {
  xrpl: [ASSETS.usdc.currency + ":" + ASSETS.usdc.issuer, ASSETS.rlusd.issuer],
  stellar: [
    "USDC:" + USDC_ISSUER,
    "GAUKFO2NIYEFO773KJZKLPSPYNQ6M7INPEAIQIJCIH7EEVP2KSVQWGH4",
  ],
  solana: [mint, owner],
};
function fixture(chain, blocked = false, thin = false) {
  const [asset, recipient] = accounts[chain] ?? [address(100), address(200)];
  const intent = { chain, asset, recipient, amount: "1" };
  const env = {
    SCREENING_URL: "https://screen.example.org",
    JUPITER_API_KEY: "fixture",
    [chain.toUpperCase() + "_RPC_URL"]: "rpc",
    TOKEN_REGISTRY: JSON.stringify({
      [chain]: {
        [asset]: {
          approved: true,
          runtimeHash: keccak256(runtime),
          implementationHash: keccak256(runtime),
          controls: ["isBlacklisted(address)"],
          pool: address(300),
          quote: address(400),
        },
      },
    }),
  };
  const reply = (data) => ({ ok: true, json: async () => data });
  const fetcher = async (url, options) => {
    if (url === "https://screen.example.org") return reply({ status: "clear" });
    if (url.includes("/ledgers?"))
      return reply({
        _embedded: {
          records: [{ sequence: 1, closed_at: new Date(now()).toISOString() }],
        },
      });
    if (url.includes("/order_book"))
      return reply({ bids: thin ? [] : [{ amount: "2", price: "1" }] });
    if (url.endsWith(USDC_ISSUER))
      return reply({
        account_id: USDC_ISSUER,
        flags: {
          auth_revocable: true,
          auth_required: false,
          auth_clawback_enabled: true,
        },
      });
    if (url.endsWith("/" + recipient))
      return reply({
        account_id: recipient,
        balances: [
          {
            asset_type: "credit_alphanum4",
            asset_code: "USDC",
            asset_issuer: USDC_ISSUER,
            is_authorized: true,
            balance: "1",
            buying_liabilities: blocked ? "1" : "0",
            limit: "2",
          },
        ],
      });
    if (url.startsWith("https://api.jup.ag"))
      return reply({
        ...Object.fromEntries(new URL(url).searchParams),
        inAmount: "1000000",
        outAmount: "100",
        priceImpactPct: thin ? "0.03" : "0.001",
        contextSlot: 10,
      });
    const {
      method,
      params: [p],
    } = JSON.parse(options.body);
    const xr = { validated: true, ledger_index: 1 };
    const result = (() => {
      switch (method) {
        case "ledger":
          return {
            ...xr,
            ledger_hash: "A".repeat(64),
            ledger: { close_time: time - 946684800 },
          };
        case "account_info":
          return { ...xr, account_data: { Account: p.account, Flags: 0 } };
        case "account_lines":
          return {
            ...xr,
            lines: [
              {
                account: ASSETS.usdc.issuer,
                currency: ASSETS.usdc.currency,
                limit: "2",
                balance: "1",
                freeze_peer: blocked,
              },
            ],
          };
        case "book_offers":
          return {
            ...xr,
            offers: thin
              ? []
              : [
                  {
                    TakerGets: "2000000",
                    TakerPays: { value: "2", ...ASSETS.usdc },
                  },
                ],
          };
        case "getGenesisHash":
          return "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2d";
        case "getSlot":
          return 10;
        case "getBlockTime":
          return time;
        case "getAccountInfo":
          return {
            context: { slot: 10 },
            value: {
              owner: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
              data: {
                parsed:
                  p === mint
                    ? {
                        type: "mint",
                        info: {
                          isInitialized: true,
                          decimals: 6,
                          mintAuthority: null,
                          freezeAuthority: owner,
                          extensions: [
                            {
                              extension: "permanentDelegate",
                              state: { delegate: owner },
                            },
                          ],
                        },
                      }
                    : {
                        type: "account",
                        info: {
                          owner,
                          mint,
                          state: blocked ? "frozen" : "initialized",
                        },
                      },
              },
            },
          };
        case "eth_chainId":
          return (
            "0x" +
            { ethereum: 1, arbitrum: 42161, base: 8453, polygon: 137 }[
              chain
            ].toString(16)
          );
        case "eth_getBlockByNumber":
          return { number: "0x10", timestamp: "0x" + time.toString(16) };
        case "eth_getStorageAt":
          return "0x" + word(500);
        case "eth_getTransactionCount":
        case "eth_getBalance":
          return "0x1";
        case "eth_getCode":
          return p === recipient ? "0x" : runtime;
        case "eth_call":
          return (
            "0x" +
            {
              "0x0dfe1681": word(100),
              "0xd21220a7": word(400),
              "0x313ce567": word(6),
              "0x0902f1ac": word(thin ? 10000 : 1e10) + word(1e10) + word(time),
              [toFunctionSelector("isBlacklisted(address)")]: word(+blocked),
            }[p.data.slice(0, 10)]
          );
        default:
          throw Error(method);
      }
    })();
    return reply({ result });
  };
  return { intent, env, fetcher, now };
}
for (const chain of [
  ...Object.keys(accounts),
  "ethereum",
  "base",
  "arbitrum",
  "polygon",
]) {
  for (const verdict of ["GO", "HOLD", "NO-GO"])
    it(chain + " " + verdict, async () => {
      const f = fixture(chain, verdict === "NO-GO", verdict === "HOLD");
      const r = await verify(f.intent, f);
      expect(r.verdict, JSON.stringify(r.reasons)).toBe(verdict);
      expect(r.risk_score).toBe({ GO: 10, HOLD: 50, "NO-GO": 100 }[verdict]);
      expect(await verify(f.intent, f)).toEqual(r);
    });
}
it("canonicalizes readings and binds changes", async () => {
  const hash = async (readings) =>
    (await decide({}, { readings })).evidence.canonical_payload_hash_sha256;
  expect(await hash({ a: 1, b: 2 })).toBe(await hash({ b: 2, a: 1 }));
  expect(await hash({ a: 1 })).not.toBe(await hash({ a: 2 }));
});
it("rejects malformed money and addresses", () => {
  const { intent } = fixture("stellar");
  for (const amount of [1, "0", "1e2", "0.00000001"])
    expect(() => parse({ ...intent, amount })).toThrow();
  expect(() => parse({ ...intent, recipient: "G" })).toThrow();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function authHeaders() {
  const key = "nsh_stc_" + "fixture".repeat(5);
  vi.stubEnv(
    "STABLECOIN_API_KEYS",
    "builder:" + hashKey("sha256").update(key).digest("hex"),
  );
  return { authorization: "Bearer " + key };
}
it("rejects anonymous and invalid callers before provider reads", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const res = {
    setHeader() {},
    status(s) {
      expect(s).toBe(401);
      return this;
    },
    json(x) {
      return x;
    },
  };
  for (const headers of [{}, { authorization: "Bearer wrong" }]) {
    expect(
      await handler(
        { headers, method: "POST", body: fixture("base").intent },
        res,
      ),
    ).toEqual({ error: "UNAUTHORIZED" });
  }
  expect(fetcher).not.toHaveBeenCalled();
});
it("REST fails closed on outages", async () => {
  const f = fixture("base");
  vi.stubGlobal("fetch", async () => {
    throw Error("offline");
  });
  const res = {
    setHeader() {},
    status(s) {
      this.s = s;
      return this;
    },
    json(x) {
      return x;
    },
  };
  expect(
    (
      await handler(
        { headers: authHeaders(), method: "POST", body: f.intent },
        res,
      )
    ).verdict,
  ).toBe("HOLD");
  expect(
    await handler({ headers: authHeaders(), method: "POST", body: {} }, res),
  ).toEqual({ error: "INVALID_REQUEST" });
  expect(res.s).toBe(400);
});
it("serves the rewritten REST route with deterministic evidence", async () => {
  const { default: tools } = await import("../api/tools.js");
  const f = fixture("ethereum");
  for (const [k, v] of Object.entries(f.env)) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", f.fetcher);
  vi.spyOn(Date, "now").mockImplementation(now);
  try {
    const response = await tools(
      {
        headers: authHeaders(),
        url: "/api/tools?tool=v1/verify-payment",
        method: "POST",
        body: f.intent,
      },
      {
        setHeader() {},
        status(s) {
          expect(s).toBe(200);
          return this;
        },
        json(x) {
          return x;
        },
      },
    );
    expect(response).toEqual(await verify(f.intent, f));
  } finally {
    vi.restoreAllMocks();
  }
});
it("holds stale and unscreened readings and blocks flagged addresses", async () => {
  const f = fixture("stellar");
  expect(
    (await verify(f.intent, { ...f, now: () => now() + 121000 })).verdict,
  ).toBe("HOLD");
  expect(
    (await verify(f.intent, { ...f, env: { STELLAR_RPC_URL: "rpc" } })).verdict,
  ).toBe("HOLD");
  const fetcher = (url, opt) =>
    url === "https://screen.example.org"
      ? { ok: true, json: () => ({ status: "blocked" }) }
      : f.fetcher(url, opt);
  expect((await verify(f.intent, { ...f, fetcher })).verdict).toBe("NO-GO");
});
it("blocks a known ticker from another XRPL issuer", async () => {
  const f = fixture("xrpl");
  f.intent.asset = ASSETS.usdc.currency + ":" + ASSETS.rlusd.issuer;
  expect((await verify(f.intent, f)).reasons.map((r) => r.code)).toContain(
    "TOKEN_LOOKALIKE",
  );
});
it("exposes the read-only MCP tool over MCP without configured providers", async () => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } =
    await import("@modelcontextprotocol/sdk/inMemory.js");
  const { start } = await import("../api/_lib/payment/mcp.js");
  const client = new Client({ name: "fixture", version: "1" });
  const [transport, server] = InMemoryTransport.createLinkedPair();
  vi.stubEnv("BASE_RPC_URL", "");
  vi.stubEnv("SCREENING_URL", "");
  await start(server);
  try {
    await client.connect(transport);
    const [tool] = (await client.listTools()).tools;
    expect(tool.name).toBe("verify_payment");
    expect(tool.annotations.readOnlyHint).toBe(true);
    const result = await client.callTool({
      name: tool.name,
      arguments: fixture("base").intent,
    });
    expect(result.structuredContent.verdict).toBe("HOLD");
  } finally {
    await client.close();
  }
}, 15000);

it("holds an upgrade that changes reviewed runtime code", async () => {
  const f = fixture("base");
  const registry = JSON.parse(f.env.TOKEN_REGISTRY);
  registry.base[f.intent.asset].implementationHash = "0x" + word(1);
  f.env.TOKEN_REGISTRY = JSON.stringify(registry);
  const r = await verify(f.intent, f);
  expect(r.verdict).toBe("HOLD");
  expect(r.reasons.map((v) => v.code)).toContain("CODE_REVIEW_REQUIRED");
});
it("quotes a verified V3 pool and rejects a mismatched factory lookup", async () => {
  const f = fixture("ethereum");
  const registry = JSON.parse(f.env.TOKEN_REGISTRY);
  Object.assign(registry.ethereum[f.intent.asset], {
    kind: "v3",
    factory: address(600),
    quoter: address(700),
  });
  f.env.TOKEN_REGISTRY = JSON.stringify(registry);
  let found = 300;
  const fetcher = (url, opt) => {
    if (url === "rpc") {
      const {
        method,
        params: [p],
      } = JSON.parse(opt.body);
      if (method === "eth_call") {
        const raw = {
          [toFunctionSelector("factory()")]: word(600),
          [toFunctionSelector("fee()")]: word(3000),
          [toFunctionSelector("slot0()")]:
            word(2n ** 96n) + word(0).repeat(5) + word(1),
          [toFunctionSelector("getPool(address,address,uint24)")]: word(found),
          [toFunctionSelector(
            "quoteExactInputSingle((address,address,uint256,uint24,uint160))",
          )]: word(997000) + word(2n ** 96n - 1n) + word(0) + word(1),
        }[p.data.slice(0, 10)];
        if (raw) return { ok: true, json: () => ({ result: "0x" + raw }) };
      }
    }
    return f.fetcher(url, opt);
  };
  expect((await verify(f.intent, { ...f, fetcher })).verdict).toBe("GO");
  found++;
  expect((await verify(f.intent, { ...f, fetcher })).verdict).toBe("HOLD");
});
it("checks direct Raydium quote identity and exact input", async () => {
  const f = fixture("solana");
  delete f.env.JUPITER_API_KEY;
  let actualInputAmount = "1000000";
  const fetcher = (url, opt) =>
    url.includes("transaction-v1.raydium.io")
      ? {
          ok: true,
          json: () => ({
            success: true,
            data: {
              ...Object.fromEntries(new URL(url).searchParams),
              inputAmount: "1000000",
              actualInputAmount,
              outputAmount: "16717497",
              priceImpactPct: 0.2,
              routePlan: [{}],
              swapType: "BaseIn",
            },
          }),
        }
      : f.fetcher(url, opt);
  expect((await verify(f.intent, { ...f, fetcher })).verdict).toBe("GO");
  actualInputAmount = "1";
  expect((await verify(f.intent, { ...f, fetcher })).verdict).toBe("HOLD");
});
it("validates local screening scope, digest, expiry and sender matches", async () => {
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { createHash } = await import("node:crypto");
  const dir = await mkdtemp(tmpdir() + "/noshashi-");
  try {
    const f = fixture("base");
    delete f.env.SCREENING_URL;
    f.env.SCREENING_FILE = dir + "/feed.json";
    const feed = JSON.stringify([
      {
        version: "1",
        chain: "base",
        asOf: new Date(now() - 1000).toISOString(),
        expiresAt: new Date(now() + 1000).toISOString(),
        regions: ["EU"],
        blocked: [address(123)],
      },
    ]);
    await writeFile(f.env.SCREENING_FILE, feed);
    f.env.SCREENING_SHA256 = createHash("sha256").update(feed).digest("hex");
    const i = { ...f.intent, region: "EU" };
    expect((await verify(i, f)).verdict).toBe("GO");
    expect((await verify({ ...i, sender: address(123) }, f)).verdict).toBe(
      "NO-GO",
    );
    expect((await verify(f.intent, f)).verdict).toBe("HOLD");
    expect((await verify(i, { ...f, now: () => now() + 2000 })).verdict).toBe(
      "HOLD",
    );
    await writeFile(f.env.SCREENING_FILE, feed + " ");
    expect((await verify(i, f)).verdict).toBe("HOLD");
  } finally {
    await rm(dir, { recursive: true });
  }
});
it("authenticates retries with a stable event ID and omits addresses", async () => {
  const { notifyVerification } = await import("../api/_lib/payment/webhook.js");
  const { createHmac } = await import("node:crypto");
  const f = fixture("base"),
    result = await verify(f.intent, f);
  const secret = "x".repeat(32);
  const send = vi
    .fn()
    .mockResolvedValueOnce({ status: 503 })
    .mockResolvedValueOnce({ ok: true });
  const env = {
    VERIFICATION_WEBHOOK_URL: "https://example.org/events",
    VERIFICATION_WEBHOOK_SECRET: secret,
  };
  expect(await notifyVerification(result, env, send)).toBe("delivered");
  const [, a] = send.mock.calls[0];
  expect(a.body).toBe(send.mock.calls[1][1].body);
  expect(a.body).not.toContain(f.intent.recipient);
  expect(a.headers["x-noshashi-signature"]).toBe(
    "v1=" +
      createHmac("sha256", secret)
        .update(a.headers["x-noshashi-timestamp"] + "." + a.body)
        .digest("hex"),
  );
  expect(JSON.parse(a.body).data).toEqual(result);
  expect(await notifyVerification(result, {}, send)).toBe("disabled");
});
it("localizes each declared message and routes French requests", async () => {
  const { messages } = await import("../api/_lib/payment/messages.js");
  for (const row of Object.values(messages)) expect(new Set(row).size).toBe(3);
  const f = fixture("solana", true);
  const r = await verify({ ...f.intent, locale: "fr" }, f);
  expect(
    r.reasons.find((v) => v.code === "ATA_FROZEN").localized_message,
  ).toContain("gelé");
});
it("gives every advertised chain a complete adapter", async () => {
  const { chainNames, createAdapter } =
    await import("../api/_lib/payment/adapters.js");
  const { readFile } = await import("node:fs/promises");
  const spec = await readFile("docs/openapi.yaml", "utf8");
  expect(spec).toContain("enum: [" + chainNames.join(", ") + "]");
  for (const chain of chainNames) {
    const f = fixture(chain);
    const a = createAdapter(f.intent, f.env, f.fetcher);
    expect(a.chainId).toBe(chain);
    const context = await a.start();
    expect(context.chain).toBe(chain);
    expect((await a.getAssetControls(f.intent.asset)).canonical).toBe(true);
    expect(
      (await a.verifyDestination(f.intent.recipient, f.intent.asset)).ready,
    ).toBe(true);
    expect((await a.getLiquidityDepth(f.intent.asset, "1")).fillable).toBe(
      true,
    );
    expect(Object.keys(a.readings).length).toBeGreaterThan(0);
  }
  for (const chain of ["tron", "constructor"])
    expect(() => createAdapter({ chain }, {}, fetch)).toThrow();
});
const codes = (r) => r.reasons.map((v) => v.code);
// Rewrites one JSON-RPC method's reply and leaves the rest of the fixture alone.
const override = (f, method, change) => (url, opt) => {
  const body = opt?.body && JSON.parse(opt.body);
  return body?.method === method
    ? { ok: true, json: () => ({ result: change(body.params) }) }
    : f.fetcher(url, opt);
};
it("inspects the logic behind a proxy that predates EIP-1967", async () => {
  const f = fixture("ethereum");
  const legacy = keccak256(
    new TextEncoder().encode("org.zeppelinos.proxy.implementation"),
  );
  const at = (used) =>
    override(f, "eth_getStorageAt", (p) =>
      "0x" + word(p[1] === used ? 500 : 0));
  const good = await verify(f.intent, { ...f, fetcher: at(legacy) });
  expect(good.verdict).toBe("GO");
  expect(codes(good)).toContain("UPGRADEABLE_CAPABILITY");
  // No implementation in either slot no longer matches the reviewed manifest.
  const none = await verify(f.intent, { ...f, fetcher: at(null) });
  expect(none.verdict).toBe("HOLD");
  expect(codes(none)).toContain("CODE_REVIEW_REQUIRED");
});
it("accepts a destination tag and blocks an absent XRPL account", async () => {
  const f = fixture("xrpl");
  const account = (reply) =>
    override(f, "account_info", ([p]) => ({
      validated: true,
      ledger_index: 1,
      ...(p.account === f.intent.recipient
        ? reply
        : { account_data: { Account: p.account, Flags: 0 } }),
    }));
  const tagged = account({
    account_data: { Account: f.intent.recipient, Flags: 0x20000 },
  });
  const without = await verify(f.intent, { ...f, fetcher: tagged });
  expect(without.verdict).toBe("NO-GO");
  expect(codes(without)).toContain("DESTINATION_TAG_REQUIRED");
  for (const destination_tag of [0, 4294967295])
    expect(
      (await verify({ ...f.intent, destination_tag }, { ...f, fetcher: tagged }))
        .verdict,
    ).toBe("GO");
  const absent = await verify(f.intent, {
    ...f,
    fetcher: account({ error: "actNotFound" }),
  });
  expect(absent.verdict).toBe("NO-GO");
  expect(codes(absent)).toContain("ACCOUNT_NOT_FOUND");
  // An unvalidated reply proves nothing.
  const unproven = await verify(f.intent, {
    ...f,
    fetcher: account({ error: "actNotFound", validated: false }),
  });
  expect(unproven.verdict).toBe("HOLD");
});
it("accepts a Stellar memo and refuses routing data on other chains", async () => {
  const f = fixture("stellar");
  const fetcher = async (url, opt) => {
    const r = await f.fetcher(url, opt);
    if (!url.endsWith("/" + f.intent.recipient)) return r;
    const body = await r.json();
    return {
      ok: true,
      json: () => ({ ...body, data: { "config.memo_required": "MQ==" } }),
    };
  };
  expect(codes(await verify(f.intent, { ...f, fetcher }))).toContain(
    "MEMO_REQUIRED",
  );
  expect(
    (await verify({ ...f.intent, memo: "12345" }, { ...f, fetcher })).verdict,
  ).toBe("GO");
  for (const memo of ["", "é".repeat(15)])
    expect(() => parse({ ...f.intent, memo })).toThrow();
  expect(() => parse({ ...f.intent, destination_tag: 1 })).toThrow();
  const x = fixture("xrpl").intent;
  expect(() => parse({ ...x, memo: "1" })).toThrow();
  for (const destination_tag of [-1, 1.5, 4294967296, "1"])
    expect(() => parse({ ...x, destination_tag })).toThrow();
});
it("knows issuer-published USDC but lets the operator withhold approval", async () => {
  const f = fixture("solana");
  const run = (registry) =>
    verify(f.intent, {
      ...f,
      env: { ...f.env, TOKEN_REGISTRY: JSON.stringify(registry) },
    });
  expect((await run({})).verdict).toBe("GO");
  expect(codes(await run({ solana: { [mint]: { approved: false } } }))).toContain(
    "UNVERIFIED_TOKEN",
  );
  // On EVM a known address alone never replaces the code review.
  const e = fixture("base");
  e.intent.asset = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  const r = await verify(e.intent, e);
  expect(codes(r)).not.toContain("UNVERIFIED_TOKEN");
  expect(codes(r)).toContain("CODE_REVIEW_REQUIRED");
  expect(r.verdict).toBe("HOLD");
});
it("ships complete, well-formed built-in token entries", async () => {
  const { reviewedTokens } = await import("../api/_lib/payment/tokens.js");
  for (const chain of ["ethereum", "base", "arbitrum"])
    for (const [id, t] of Object.entries(reviewedTokens[chain])) {
      for (const a of [id, t.pool, t.quote, t.factory, t.quoter])
        expect(a).toMatch(/^0x[0-9a-f]{40}$/);
      for (const h of [t.runtimeHash, t.implementationHash])
        expect(h).toMatch(/^0x[0-9a-f]{64}$/);
      expect(t.controls).toEqual(["paused()", "isBlacklisted(address)"]);
    }
});
it("retries a throttled provider and still holds when throttling persists", async () => {
  const f = fixture("base");
  let throttled = 2;
  const fetcher = (url, opt) =>
    url === "rpc" &&
    JSON.parse(opt.body).method === "eth_chainId" &&
    throttled-- > 0
      ? { ok: false, status: 429 }
      : f.fetcher(url, opt);
  expect((await verify(f.intent, { ...f, fetcher })).verdict).toBe("GO");
  throttled = 100;
  expect((await verify(f.intent, { ...f, fetcher })).verdict).toBe("HOLD");
  expect(throttled).toBe(96);
}, 15000);
