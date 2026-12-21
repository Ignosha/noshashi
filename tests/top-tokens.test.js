import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { renderTopTokens, sameCode, SNAPSHOT, summarize } from "../scripts/build-top-tokens.mjs";

const row = (over) => ({
  rank: 1, token: "AAA", currency: "AAA", issuer: "rIssuerA", amm_xrp: 1000000, verdict: "hold",
  single_key: false, can_freeze: false, requires_permission: false, frozen_now: false,
  transfer_fee_pct: 0, signer_detail: "", book_quoted_xrp: 5000, book_fillable_xrp: 1000,
  fillable_bid_pct: 90, fillable_ask_pct: 80, ledger_index: 100, evaluated_at: "2026-12-21T19:00:00Z",
  receipt_sha256: "a".repeat(64), ...over,
});

const fixture = {
  schema: "noshashi.research.top-tokens.v1",
  method: { window_end_ledger: 110, window_ledgers: 10, ledgers_read: 9, ledgers_refused: 1, tokens_seen: 5, candidates: 4, xrp_amm_pools: 3, ranking: "Ranked by XRP.", checks: "Asset-risk check." },
  tokens: [
    row({}),
    row({ rank: 2, token: "B<b>", currency: "B<b>", issuer: "rIssuerB", amm_xrp: 500000, single_key: true, verdict: "no-go", fillable_bid_pct: 10, book_fillable_xrp: 0, ledger_index: 104, evaluated_at: "2026-12-21T19:05:00Z" }),
    row({ rank: 3, token: "CCC", issuer: "rIssuerC", amm_xrp: 250000, can_freeze: true, transfer_fee_pct: 0.2, book_fillable_xrp: null, fillable_bid_pct: null, fillable_ask_pct: null }),
  ],
  pools: [
    { rank: 1, token: "AAA", issuer: "rIssuerA", amm_xrp: 1000000 },
    { rank: 2, token: "AAA", issuer: "rCopycat", amm_xrp: 400 },
    { rank: 3, token: "CCC", issuer: "rIssuerC", amm_xrp: 250000 },
  ],
  reports: [{ limitations: ["Supply concentration is not measured."] }],
};

describe("top-tokens research page", () => {
  it("computes every headline figure from the rows", () => {
    const s = summarize(fixture);
    expect(s).toMatchObject({ count: 3, singleKey: 1, canFreeze: 1, feeCharging: 1, oneSideUnfunded: 1, noBook: 1, ledgerMin: 100, ledgerMax: 104 });
    expect(s.ammToBook).toBe(Math.round((1750000 / 1000) * 10) / 10);
  });

  it("finds codes issued by more than one account", () => {
    expect(sameCode(fixture).map((g) => g.token)).toEqual(["AAA"]);
  });

  it("renders every row, escapes ledger strings and links each re-check", () => {
    const html = renderTopTokens(fixture);
    expect(html.match(/">Re-check<\/a>/g)).toHaveLength(3);
    expect(html).not.toContain("B<b>");
    expect(html).toContain("B&lt;b&gt;");
    expect(html).toContain("/api/v1/asset-risk?issuer=rIssuerB&amp;currency=B%3Cb%3E");
    expect(html).toContain("rCopycat");
    expect(html).toContain("no order book");
    expect(html).toContain("Supply concentration is not measured.");
    expect(html).not.toMatch(/<script/);
    expect(html).not.toMatch(/class="[^"]*"\s+class=/);
    expect(html).toContain('<td class="n tt-bad">10.0%</td>');
  });

  it("ships a snapshot read from the ledger, not a fixture", () => {
    expect(existsSync(SNAPSHOT)).toBe(true);
    const snap = JSON.parse(readFileSync(SNAPSHOT, "utf8"));
    expect(snap.schema).toBe("noshashi.research.top-tokens.v1");
    expect(snap.tokens.length).toBeGreaterThan(0);
    for (const t of snap.tokens) {
      expect(t.issuer).toMatch(/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/);
      expect(t.receipt_sha256).toMatch(/^[0-9A-Fa-f]{64}$/);
      expect(t.ledger_index).toBeGreaterThan(snap.method.window_end_ledger - 10000);
    }
    expect(snap.reports).toHaveLength(snap.tokens.length);
  });
});
