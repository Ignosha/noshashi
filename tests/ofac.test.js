import { it, expect, vi } from "vitest";
import {
  listCache,
  matchList,
  parseList,
  source,
} from "../api/_lib/payment/ofac.js";
import { verify } from "../api/_lib/payment/verify.js";

const now = Date.parse("2026-02-01T10:00Z");
const address = (i) => "0x" + i.toString(16).padStart(40, "0");
const intent = {
  chain: "ethereum",
  recipient: address(12),
  asset: address(20000),
  amount: "1",
};
function xml(date = "02/01/2026") {
  const rows = Array.from(
    { length: 10000 },
    (_, i) =>
      "<sdnEntry><uid>" +
      i +
      "</uid>" +
      (i < 510
        ? "<idList><id><idType>Digital Currency Address - ETH</idType><idNumber>" +
          address(i) +
          "</idNumber></id></idList>"
        : "") +
      "</sdnEntry>",
  );
  return (
    "<sdnList><publshInformation><Publish_Date>" +
    date +
    "</Publish_Date><Record_Count>10000</Record_Count></publshInformation>" +
    rows.join("") +
    "</sdnList>"
  );
}
const response = (body, t = now) =>
  new Response(body, { headers: { date: new Date(t).toUTCString() } });
it("binds the address match to network and distinguishes missing coverage", async () => {
  const list = await parseList(response(xml()).body, now);
  expect(matchList(list, intent).status).toBe("ofac_match");
  expect(matchList(list, { ...intent, chain: "base" }).status).toBe(
    "ofac_ambiguous",
  );
  expect(matchList(list, { ...intent, recipient: address(30000) }).status).toBe(
    "ofac_limited",
  );
  expect(
    matchList(list, {
      ...intent,
      recipient: address(30000),
      sender: address(12).toUpperCase(),
    }).matches[0].role,
  ).toBe("sender");
  expect(
    matchList(list, {
      ...intent,
      recipient: address(30000),
      asset: address(12),
    }).matches[0].role,
  ).toBe("asset");
});
it("rejects tampering with record counts, stale dates, truncated XML and DTDs", async () => {
  for (const body of [
    xml().replace("10000</Record_Count>", "9999</Record_Count>"),
    xml("01/01/2026"),
    xml().slice(0, -4),
    "<!DOCTYPE sdnList>" + xml(),
  ]) {
    await expect(parseList(response(body).body, now)).rejects.toThrow();
  }
});
it("shares refreshes, rejects expired results and does not follow unknown redirects", async () => {
  const load = listCache();
  const f = vi
    .fn()
    .mockImplementationOnce(() => response(xml()))
    .mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "https://example.org/SDN.XML" },
      }),
    );
  const [a, b] = await Promise.all([load(f, now), load(f, now)]);
  expect(a).toBe(b);
  expect(await load(f, now + 60000)).toBe(a);
  expect(f).toHaveBeenCalledTimes(1);
  await expect(load(f, now + 3600000)).rejects.toThrow();
  await expect(load(f, now + 3600001)).rejects.toThrow();
  expect(f).toHaveBeenCalledTimes(2);
});
it("screens locally without sending addresses and never treats absence as clearance", async () => {
  const f = vi.fn(async () => response(xml()));
  const opts = { env: { NOSHASHI_OFAC: "1" }, fetcher: f, now: () => now };
  const result = await verify(intent, opts);
  expect(result.verdict).toBe("NO-GO");
  expect(result.reasons.map((v) => v.code)).toContain("OFAC_ADDRESS_MATCH");
  expect(await verify(intent, opts)).toEqual(result);
  const other = await verify({ ...intent, recipient: address(60000) }, opts);
  expect(other.verdict).toBe("HOLD");
  expect(other.reasons.map((v) => v.code)).toContain("OFAC_LIMITED_COVERAGE");
  expect(f).toHaveBeenCalledTimes(1);
  expect(f.mock.calls[0][0]).toBe(source);
  expect(JSON.stringify(f.mock.calls)).not.toContain(intent.recipient);
});
it("keeps an otherwise ready payment on HOLD for every limited result", async () => {
  const { decide } = await import("../api/_lib/payment/policy.js");
  const ready = {
    fresh: true,
    controls: { canonical: true, review: [] },
    destination: { exists: true, ready: true, blockers: [], review: [] },
    liquidity: { fillable: true, slippageBps: 1 },
  };
  expect((await decide(intent, { ...ready, screening: "clear" })).verdict).toBe(
    "GO",
  );
  for (const screening of ["ofac_limited", "ofac_ambiguous", null]) {
    const r = await decide(intent, { ...ready, screening });
    expect(r.verdict).toBe("HOLD");
    expect(r.reasons).toHaveLength(1);
  }
});
it("refuses a rollback after an hourly refresh", async () => {
  const cache = listCache(),
    next = now + 3600000;
  await cache(async () => response(xml()), now);
  await expect(
    cache(async () => response(xml("01/31/2026"), next), next),
  ).rejects.toThrow();
});
it("accepts a no-match only when the operator opts in and the list covers the chain", async () => {
  const { acceptLimited } = await import("../api/_lib/payment/ofac.js");
  const { decide } = await import("../api/_lib/payment/policy.js");
  const list = await parseList(response(xml()).body, now);
  const run = (i) => acceptLimited(list, i.chain, matchList(list, i));
  const clean = { ...intent, recipient: address(30000) };
  expect(run(clean)).toMatchObject({
    status: "ofac_accepted",
    comparable: 510,
  });
  expect(run({ ...clean, chain: "base" }).status).toBe("ofac_accepted");
  // Matches are never softened, and an uncovered chain keeps holding.
  expect(run(intent).status).toBe("ofac_match");
  expect(run({ ...intent, chain: "base" }).status).toBe("ofac_ambiguous");
  for (const chain of ["stellar", "xrpl", "solana"])
    expect(run({ ...clean, chain }).status).toBe("ofac_limited");
  const r = await decide(clean, {
    fresh: true,
    controls: { canonical: true, review: [] },
    destination: { exists: true, ready: true, blockers: [], review: [] },
    liquidity: { fillable: true, slippageBps: 1 },
    screening: "ofac_accepted",
  });
  expect(r.verdict).toBe("GO");
  expect(r.reasons.map((v) => [v.code, v.severity])).toEqual([
    ["OFAC_LIST_ONLY", "info"],
  ]);
});
it("reads the opt-in from the environment and ignores other values", async () => {
  const at = now + 7200000;
  const fetcher = async () => response(xml(), at);
  const codes = async (value) =>
    (
      await verify(
        { ...intent, recipient: address(60000) },
        {
          env: { NOSHASHI_OFAC: "1", NOSHASHI_OFAC_ACCEPT_NO_MATCH: value },
          fetcher,
          now: () => at,
        },
      )
    ).reasons.map((v) => v.code);
  expect(await codes("1")).toContain("OFAC_LIST_ONLY");
  for (const value of [undefined, "0", "true"])
    expect(await codes(value)).toContain("OFAC_LIMITED_COVERAGE");
});
