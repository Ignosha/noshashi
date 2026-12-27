import { it, expect, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { parseFeed, refresh, loadFeeds } from "../packages/assurance/lists.mjs";
import { analyze } from "../packages/assurance/review.mjs";
import { history } from "../packages/assurance/history.mjs";
import { verifyPayment } from "../packages/payment-clients/client.ts";
import { ASSETS } from "../api/_lib/stablecoin.js";
import { USDC_ISSUER } from "../api/_lib/routes/stellar-withdrawal.js";
const addr = (i) => "0x" + i.toString(16).padStart(40, "0");
const intent = {
  chain: "ethereum",
  asset: addr(4),
  recipient: addr(1),
  amount: "1",
};
const success = {
  verdict: "GO",
  risk_score: 0,
  reasons: [],
  ledger_context: {
    chain: "ethereum",
    ledger_index_or_block: "1",
    timestamp_utc: "2026-05-03T00:00:00Z",
    finality_status: "finalized",
  },
  evidence: {
    schema_version: "1.0.0",
    canonical_payload_hash_sha256: "A".repeat(64),
  },
};
const stamp = new Date().toISOString();
const rows = (n) => Array.from({ length: 1000 }, (_, i) => n(i)).join("");
const xml = {
  eu:
    '<export generationDate="' +
    stamp +
    '">' +
    rows(
      (i) =>
        '<sanctionEntity euReferenceNumber="EU.' +
        i +
        '"><remark>' +
        addr(i) +
        "</remark></sanctionEntity>",
    ) +
    "</export>",
  uk:
    "<Designations><DateGenerated>" +
    stamp.slice(0, 10).split("-").reverse().join("/") +
    "</DateGenerated>" +
    rows((i) => "<Designation><UniqueID>UK" + i + "</UniqueID></Designation>") +
    "</Designations>",
  un:
    '<CONSOLIDATED_LIST dateGenerated="' +
    stamp +
    '"><ENTITIES>' +
    rows((i) => "<ENTITY><DATAID>" + i + "</DATAID></ENTITY>") +
    "</ENTITIES></CONSOLIDATED_LIST>",
};
it("imports EU UK and UN separately and never replaces a valid list with truncated XML", async () => {
  const dir = await mkdtemp(tmpdir() + "/lists-");
  try {
    const results = await refresh(
      dir,
      async (url) =>
        new Response(
          xml[
            url.includes("fcdo") ? "uk" : url.includes("europa") ? "eu" : "un"
          ],
        ),
    );
    expect(results.eu.matches).toBe(1000);
    expect(results.uk.count).toBe(1000);
    expect(results.un.count).toBe(1000);
    expect(
      (await refresh(dir, async () => new Response("<export>"))).eu.unavailable,
    ).toBe(true);
    expect((await loadFeeds(dir, Date.now())).some((x) => x.unavailable)).toBe(
      false,
    );
    expect(
      (await loadFeeds(dir, Date.now() + 86400001)).every((x) => x.unavailable),
    ).toBe(true);
    await expect(
      parseFeed("un", new Response("<!DOCTYPE FOO>" + xml.un).body, Date.now()),
    ).rejects.toThrow();
  } finally {
    await rm(dir, { recursive: true });
  }
});
it("uses time-ordered same-asset paths and excludes dust from review", () => {
  const event = {
    chain: "ethereum",
    asset: addr(4),
    src: addr(1),
    dst: addr(2),
    amount: "1",
    block: 1,
    id: "a",
  };
  const paths = [
    { address: addr(1), events: [event, { ...event, id: "c", dst: addr(5) }] },
    {
      address: addr(2),
      events: [{ ...event, id: "b", src: addr(2), dst: addr(3), block: 2 }],
    },
  ];
  const listed = new Set([addr(3)]);
  expect(
    analyze(addr(1), paths, listed, { fanOut: 2 }).map((x) => x.code),
  ).toEqual(["OUTBOUND_TWO_HOP", "HIGH_FAN_OUT"]);
  expect(analyze(addr(1), paths, listed, { minAmount: "2" })).toEqual([]);
  paths[1].events[0].block = 1;
  expect(analyze(addr(1), paths, listed)).toEqual([]);
});
const now = 1700000000000;
const reply = (result) => ({ ok: true, json: () => ({ result }) });
for (const [chain, network] of Object.entries({
  ethereum: 1,
  base: 8453,
  arbitrum: 42161,
  polygon: 137,
}))
  it(
    chain +
      " decodes exact transfers, removes duplicates and rejects a changed head",
    async () => {
      let fork = false;
      const f = async (_, opt) => {
        const { method, params } = JSON.parse(opt.body);
        if (method === "eth_chainId") return reply(network);
        if (method === "eth_getBlockByNumber")
          return reply({
            hash: fork && params[0] !== "finalized" ? "fork" : "ok",
            number: "0x400",
            timestamp: now / 1000,
          });
        if (method === "eth_call") return reply("0x" + "6".padStart(64, "0"));
        const topic = params[0].topics[0],
          e = {
            address: intent.asset,
            topics: [
              topic,
              ...[1, 2].map((i) => "0x" + String(i).padStart(64, "0")),
            ],
            data: "0x" + "f".repeat(64),
            blockNumber: "0x3ff",
            transactionHash: "0xabc",
            logIndex: "0x1",
          };
        return reply(params[0].topics[1] ? [e, e] : []);
      };
      const run = () =>
        history(
          { ...intent, chain },
          addr(1),
          { [chain.toUpperCase() + "_RPC_URL"]: "rpc" },
          f,
          now,
        );
      const h = await run();
      expect(h.events.length).toBe(1);
      expect(h.events[0].amount).toBe(
        (2n ** 256n - 1n).toString().replace(/(\d{6})$/, ".$1"),
      );
      fork = true;
      await expect(run()).rejects.toThrow();
    },
  );
it("checks delivered XRPL amounts instead of nominal requests", async () => {
  const recipient = ASSETS.rlusd.issuer;
  const f = async (_, opt) =>
    JSON.parse(opt.body).method === "ledger"
      ? reply({
          validated: true,
          ledger_index: 1000,
          ledger_hash: "A".repeat(64),
          ledger: { close_time: now / 1000 - 946684800 },
        })
      : reply({
          validated: true,
          account: recipient,
          ledger_index_min: 1,
          ledger_index_max: 1000,
          transactions: [
            {
              validated: true,
              ledger_index: 999,
              tx: {
                hash: "example",
                TransactionType: "Payment",
                Account: ASSETS.usdc.issuer,
                Destination: recipient,
              },
              meta: {
                TransactionResult: "tesSUCCESS",
                delivered_amount: { ...ASSETS.usdc, value: "0.4" },
              },
            },
          ],
        });
  const r = await history(
    {
      ...intent,
      chain: "xrpl",
      asset: ASSETS.usdc.currency + ":" + ASSETS.usdc.issuer,
    },
    recipient,
    { XRPL_RPC_URL: "rpc" },
    f,
    now,
  );
  expect(r.events[0].amount).toBe("0.4");
});
it("parses Stellar operation ledger indices as bigint", async () => {
  const recipient = "GAUKFO2NIYEFO773KJZKLPSPYNQ6M7INPEAIQIJCIH7EEVP2KSVQWGH4";
  const f = async (url) => ({
    ok: true,
    json: () => ({
      _embedded: {
        records: url.includes("/ledgers")
          ? [{ sequence: 50000000, closed_at: new Date(now).toISOString() }]
          : [
              {
                id: (50000000n << 32n).toString(),
                transaction_successful: true,
                type: "payment",
                asset_issuer: USDC_ISSUER,
                asset_code: "USDC",
                amount: "0.0000001",
                from: USDC_ISSUER,
                to: recipient,
              },
            ],
      },
    }),
  });
  const r = await history(
    { ...intent, chain: "stellar", asset: "USDC:" + USDC_ISSUER },
    recipient,
    {},
    f,
    now,
  );
  expect(r.events[0].amount).toBe("0.0000001");
});
it("reports incomplete history for a Solana ATA even with empty signatures", async () => {
  const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const f = async (_, opts) =>
    reply(
      {
        getSlot: 1000,
        getBlockTime: now / 1000,
        getGenesisHash: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2d",
        getAccountInfo: {
          context: { slot: 1000 },
          value: {
            owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
            data: {
              parsed: {
                type: "mint",
                info: {
                  isInitialized: true,
                  decimals: 6,
                  freezeAuthority: null,
                  mintAuthority: null,
                },
              },
            },
          },
        },
        getSignaturesForAddress: [],
      }[JSON.parse(opts.body).method],
    );
  const r = await history(
    { ...intent, chain: "solana", asset: mint },
    "11111111111111111111111111111111",
    { SOLANA_RPC_URL: "rpc" },
    f,
    now,
  );
  expect(r.partial).toBe(true);
});
it("validates client decisions and rejects contradictory GO", async () => {
  expect(
    await verifyPayment(intent, "fixture", async () => Response.json(success)),
  ).toEqual(success);
  await expect(
    verifyPayment(intent, "fixture", async () =>
      Response.json({ ...success, risk_score: 100 }),
    ),
  ).rejects.toThrow();
  await expect(
    verifyPayment(
      intent,
      "fixture",
      async () => new Response(null, { status: 401 }),
    ),
  ).rejects.toThrow();
});
