import { describe, it, expect, vi } from "vitest";
import { ASSETS, subtractDecimals } from "../api/_lib/stablecoin.js";
import {
  supplyChange, readSupplyLog, obligationThreshold, foldTicker, classifyToken, preflightOf, findLedgerAt, readWalletLookalikes, readStatement,
} from "../api/_lib/stablecoin-workflows.js";
import { statement, events, lookalikes, preflight, crosschain, supplyLog } from "../api/_lib/routes/stablecoin.js";

const RL = ASSETS.rlusd;
const US = ASSETS.usdc;
const OTHER = "rBNFYYfddmaZpW8CeS3b5f6d1tjNC8Vrv4";
const HOLDER = "ra9b6JX5aPVbdJhogDDddsRAcasWg7gzC3";
const res = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; } });
const hex = (t) => Buffer.from(t, "ascii").toString("hex").toUpperCase().padEnd(40, "0");

// A ledger every 4 s: close_time = index * 4.
const chain = (latest, supplyAt = () => "100", mutate = {}) => vi.fn(async (cmd, p) => {
  const index = p.ledger_index === "validated" ? latest : p.ledger_index;
  const hash = index.toString(16).toUpperCase().padStart(64, "0");
  if (cmd === "ledger") return { result: { validated: true, ledger_hash: hash, ledger_index: index, ledger: { close_time: index * 4 }, ...(mutate.ledger?.(p, index) ?? {}) } };
  if (cmd === "gateway_balances") return { endpoint: "n", result: { validated: true, ledger_index: index, ledger_hash: hash, account: RL.issuer, obligations: { [RL.currency]: supplyAt(index) }, ...(mutate.balance?.(p, index) ?? {}) } };
  throw new Error(`unexpected ${cmd}`);
});

describe("supply changes", () => {
  it("computes exact signed change and direction", () => {
    expect(subtractDecimals("729272563.2615227", "733528563.2615218")).toBe("-4255999.9999991");
    expect(supplyChange("100", "103")).toEqual({ change: "3", change_pct: 3, direction: "UP" });
    expect(supplyChange("100", "100").direction).toBe("UNCHANGED");
  });

  it("finds the last ledger closed at or before a moment in a handful of reads", async () => {
    const rpc = chain(1_000_000);
    const target = new Date((400_002 * 4 + 1 + 946684800) * 1000);
    const l = await findLedgerAt(target, rpc);
    expect(l.index).toBe(400_002);
    expect(rpc.mock.calls.length).toBeLessThan(30);
  });

  it("rejects a date earlier than available XRPL history rather than returning a later ledger", async () => {
    const rpc = chain(1_000_000);
    const target = new Date((100 * 4 + 946684800) * 1000);
    await expect(findLedgerAt(target, rpc)).rejects.toMatchObject({ code: "lgrNotFound" });
  });
  it("reads supply at the ledger for each period, from one pinned latest", async () => {
    const rpc = chain(1_000_000, (i) => (i === 1_000_000 ? "130" : "100"));
    const now = new Date((1_000_000 * 4 + 946684800) * 1000);
    const r = await readSupplyLog(RL, rpc, { now });
    expect(r.supply_on_xrpl).toBe("130");
    expect(r.periods.map((p) => p.period)).toEqual(["1d", "7d", "30d"]);
    expect(r.periods[0]).toMatchObject({ supply_then: "100", change: "30", direction: "UP" });
    expect(r.periods[0].from_ledger).toBe(1_000_000 - 21_600);
  });
  it("anchors the periods to the actual latest close, not wall-clock time", async () => {
    const rpc = chain(1_000_000);
    const now = new Date((1_000_000 * 4 + 946684800 + 3600) * 1000);
    const r = await readSupplyLog(RL, rpc, { now });
    expect(r.periods[0].from_ledger).toBe(1_000_000 - 21_600);
    expect(r.periods[0]).toMatchObject({ from_ledger_hash: (1_000_000 - 21_600).toString(16).toUpperCase().padStart(64,"0"), source: "n" });
  });
  it.each([
    { validated: false },
    { ledger_index: 123456 },
    { ledger_hash: "B".repeat(64) },
    { account: OTHER },
    { obligations: {} },
  ])("rejects unbound or incomplete balance evidence: %j", async (bad) => {
    const rpc = chain(1_000_000, () => "100", { balance: (_, index) => index < 1_000_000 ? bad : {} });
    const now = new Date((1_000_000 * 4 + 946684800) * 1000);
    await expect(readSupplyLog(RL, rpc, { now })).rejects.toThrow();
  });
  it("rejects mismatched historical headers rather than assigning changes to the wrong ledger", async () => {
    const rpc = chain(1_000_000, () => "100", { ledger: (_, index) => index < 1_000_000 ? { ledger_index: index + 1 } : {} });
    const now = new Date((1_000_000 * 4 + 946684800) * 1000);
    await expect(readSupplyLog(RL, rpc, { now })).rejects.toThrow();
  });

});

describe("lookalikes", () => {
  it("folds case, separators and look-alike characters", () => {
    expect(foldTicker(hex("rlusd"))).toBe(foldTicker(RL.currency));
    expect(foldTicker(hex("R1USD"))).toBe(foldTicker(RL.currency));
    expect(foldTicker("USD")).toBe("USD");
  });

  it.each([
    [{ issuer: RL.issuer, currency: RL.currency }, "GENUINE", "rlusd"],
    [{ issuer: OTHER, currency: RL.currency }, "SAME_CODE_OTHER_ISSUER", "rlusd"],
    [{ issuer: OTHER, currency: hex("RLUSDT") }, "SIMILAR_NAME", "rlusd"],
    [{ issuer: OTHER, currency: hex("U5DC") }, "SIMILAR_NAME", "usdc"],
    [{ issuer: US.issuer, currency: US.currency }, "GENUINE", "usdc"],
    [{ issuer: OTHER, currency: "USD" }, "UNRELATED", null],
    [{ issuer: OTHER, currency: hex("SOLO") }, "UNRELATED", null],
  ])("%j → %s", (token, verdict, imitates) => {
    expect(classifyToken(token)).toEqual({ verdict, imitates });
  });

  it("scans every trust line of a wallet at one ledger", async () => {
    const rpc = vi.fn(async (cmd) => cmd === "ledger"
      ? { result: { validated: true, ledger_hash: "A".repeat(64), ledger_index: 9, ledger: { close_time: 1 } } }
      : { endpoint: "n", result: { lines: [
        { account: RL.issuer, currency: RL.currency, balance: "5" },
        { account: OTHER, currency: RL.currency, balance: "900" },
        { account: OTHER, currency: "USD", balance: "1" },
      ] } });
    const r = await readWalletLookalikes(HOLDER, rpc);
    expect(r.genuine).toHaveLength(1);
    expect(r.lookalikes).toEqual([expect.objectContaining({ issuer: OTHER, verdict: "SAME_CODE_OTHER_ISSUER", balance: "900" })]);
  });
});

describe("payment preflight", () => {
  const info = (Flags = 0) => ({ account_data: { Flags } });
  const line = (over = {}) => ({ currency: RL.currency, balance: "10", limit: "100", ...over });
  const issuerFlags = { globalFreeze: false, requireAuthorization: false };

  it("is ready when the line has room and nothing blocks", () => {
    const r = preflightOf({ info: info(), line: line(), issuerFlags }, { amount: "90" });
    expect(r.verdict).toBe("READY");
    expect(r.trust_line.room).toBe("90");
  });

  it.each([
    [{ line: null }, {}, "NO_TRUST_LINE"],
    [{ line: line() }, { amount: "90.01" }, "TRUST_LIMIT_TOO_LOW"],
    [{ line: line({ freeze_peer: true }) }, {}, "FROZEN_BY_ISSUER"],
    [{ line: line(), issuerFlags: { globalFreeze: true } }, {}, "ISSUER_GLOBAL_FREEZE"],
    [{ line: line(), info: info(0x00020000) }, {}, "DESTINATION_TAG_REQUIRED"],
    [{ line: line(), issuerFlags: { requireAuthorization: true } }, {}, "NOT_AUTHORIZED_BY_ISSUER"],
    [{ line: line(), info: info(0x01000000), depositAuthorized: false }, {}, "SENDER_NOT_DEPOSIT_AUTHORIZED"],
  ])("%j %j → %s", (parts, expected, finding) => {
    const r = preflightOf({ info: info(), issuerFlags, ...parts }, expected);
    expect(r.findings).toContain(finding);
    expect(r.verdict).toBe("WILL_NOT_ARRIVE");
  });

  it("asks for review when deposit authorization cannot be checked without a sender", () => {
    expect(preflightOf({ info: info(0x01000000), line: line(), issuerFlags }).verdict).toBe("REVIEW");
  });
});

describe("holder statements", () => {
  const makeLine = (balance) => ({ account: RL.issuer, currency: RL.currency, balance, limit: "100", freeze_peer: false });
  const rpcFor = (pages) => vi.fn(async (cmd, p) => {
    if (cmd === "ledger") return { result: { validated: true, ledger_hash: "A".repeat(64), ledger_index: 100000, ledger: { close_time: 400000 } } };
    if (cmd === "account_lines") return { endpoint: "n", result: { validated: true, ledger_index: 100000, account: HOLDER, ...pages.shift() } };
    if (cmd === "account_info") return { result: { account_data: { Account: RL.issuer, Flags: 0 }, signer_lists: [] } };
    if (cmd === "amm_info") return { result: { amm: { amount: "100000000", amount2: { currency: RL.currency, issuer: RL.issuer, value: "25" }, trading_fee: 0 } } };
    if (cmd === "book_offers") return { result: { offers: [] } };
    if (cmd === "gateway_balances") return { result: { obligations: { [RL.currency]: "100" } } };
    throw new Error(`unexpected ${cmd}`);
  });
  it("never values an account-side liability as a positive holding", async () => {
    const r = await readStatement(RL, HOLDER, {}, rpcFor([{ lines: [makeLine("-25")] }]));
    expect(r.holding).toMatchObject({ balance: "-25", direction: "OWES", trust_line_present: true });
    expect(r.valuation).toBeNull();
  });
  it("preserves ordinary holdings and follows a marker to the named currency", async () => {
    const rpc = rpcFor([{ lines: [], marker: "next" }, { lines: [makeLine("25")] }]);
    const r = await readStatement(RL, HOLDER, {}, rpc);
    expect(r.holding).toMatchObject({ balance: "25", direction: "HOLDS" });
    expect(r.valuation.estimated_value_xrp).toBeGreaterThan(0);
    expect(rpc.mock.calls.filter(([cmd]) => cmd === "account_lines")[1][1].marker).toBe("next");
  });
  it.each([
    [{ lines: undefined }],
    [{ lines: [], marker: "repeat" }, { lines: [], marker: "repeat" }],
    [{ lines: [], validated: false }],
    [{ ledger_index: 99999, lines: [] }],
    [{ lines: [makeLine("-invalid")] }],
  ])("rejects incomplete or malformed evidence %j", async (...args) => {
    // Vitest spreads each row, so restore one or more page objects.
    await expect(readStatement(RL, HOLDER, {}, rpcFor(args))).rejects.toThrow();
  });
  it("permits zero only after a complete validated empty response", async () => {
    const r = await readStatement(RL, HOLDER, {}, rpcFor([{ lines: [] }]));
    expect(r.holding).toMatchObject({ balance: "0", direction: "ZERO", trust_line_present: false });
  });
});

describe("workflow routes", () => {
  it("statement is a paid route and validates before reading", async () => {
    const a = res();
    await statement({ method: "GET", headers: {}, query: { asset: "rlusd", account: HOLDER, date: "2026-10-31" } }, a);
    expect(a.code).toBe(402);
  });

  it("rejects bad input for lookalikes and preflight without reading the ledger", async () => {
    const rpc = vi.fn();
    const a = res();
    await lookalikes({ method: "GET", headers: {}, query: { issuer: "x" } }, a, { rpc });
    expect(a.code).toBe(400);
    const b = res();
    await preflight({ method: "GET", headers: {}, query: { asset: "rlusd" } }, b, { rpc });
    expect(b.code).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("filters issuer events by date and points to email alerts", async () => {
    const history = vi.fn(async () => ({ validated_to: 9, coverage: { complete: false }, tally: { freezes: 1, clawbacks: 0, power_changes: 1, key_changes: 1 }, events: [
      { date: "2024-08-08T21:02:12Z", type: "TrustSet", summary: "Froze a line", severity: "power_used" },
      { date: "2026-11-02T00:00:00Z", type: "SignerListSet", summary: "Signer list set", severity: "key_change" },
    ] }));
    const a = res();
    await events({ method: "GET", headers: {}, query: { asset: "rlusd", since: "2026-11-01" } }, a, { history });
    expect(a.code).toBe(200);
    expect(a.body.events).toHaveLength(1);
    expect(a.body.tally).toEqual({ freezes: 0, clawbacks: 0, power_changes: 0, key_changes: 1 });
    expect(a.body.email_alerts).toMatch(/\/watch\/$/);
  });

  it("cross-chain supply is RLUSD only and never sums chains", async () => {
    const a = res();
    await crosschain({ method: "GET", headers: {}, query: { asset: "usdc" } }, a);
    expect(a.code).toBe(400);
    const b = res();
    await crosschain({ method: "GET", headers: {}, query: { asset: "rlusd" } }, b, { snapshot: async () => ({ observed_at: "t", xrpl: { value: "1" }, ethereum: { value: "2" }, limitation: "not summed" }) });
    expect(b.body).toMatchObject({ xrpl: { value: "1" }, ethereum: { value: "2" } });
    expect(b.body.total).toBeUndefined();
  });
});

describe("obligation-change threshold evidence", () => {
  it("uses exact token units, including negative changes and equality", () => {
    const report = { periods: [{ period: "1d", change: "-0.000000000000001", direction: "DOWN" }, { period: "7d", change: "0.00000000000000099", direction: "UP" }] };
    expect(obligationThreshold(report,"1e-15").periods.map(p=>p.threshold_reached)).toEqual([true,false]);
  });
  it("rejects nonpositive threshold before calling the ledger", async () => {
    const response = res(), rpc = vi.fn();
    await supplyLog({method:"GET",headers:{},query:{asset:"rlusd",min_change:"0"}},response,{rpc});
    expect(response.code).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("adds a threshold comparison to the digested response without claiming a live alert", async () => {
    const rpc = chain(1_000_000, i => i === 1_000_000 ? "120" : "100");
    const response = res();
    await supplyLog({method:"GET",headers:{},query:{asset:"rlusd",min_change:"20"}},response,{rpc});
    expect(response.code).toBe(200);
    expect(response.body.threshold_check.periods.every(p=>p.threshold_reached)).toBe(true);
    expect(response.body.limitation).toContain("not establish minting or redemption");
    expect(response.body.receipt.digest).toMatch(/^[A-F0-9]{64}$/);
  });
});
