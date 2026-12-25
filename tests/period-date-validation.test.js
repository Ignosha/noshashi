import { describe, it, expect, vi } from "vitest";
import { isUtcDate } from "../api/_lib/query.js";
import treasury from "../api/_lib/routes/treasury.js";
import bookHealth from "../api/_lib/routes/book-health.js";
import { events } from "../api/_lib/routes/stablecoin.js";
const res = () => ({setHeader() {}, status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; }});
describe("historical calendar dates", () => {
  it("rejects rollover dates and accepts real leap days", () => {
    expect(isUtcDate("2026-02-30")).toBe(false);
    expect(isUtcDate("2026-02-29")).toBe(false);
    expect(isUtcDate("2024-02-29")).toBe(true);
  });
  it("rejects nonexistent book/treasury report days before any ledger request", async () => {
    for (const handler of [treasury, bookHealth]) {
      const reply = res();
      await handler({ method: "GET", query: { at: "2026-02-30", wallets: "ra9b6JX5aPVbdJhogDDddsRAcasWg7gzC3" } }, reply);
      expect(reply.code).toBe(400);
    }
  });
  it("rejects nonexistent event filter dates", async () => {
    const history = vi.fn();
    const reply = res();
    await events({ method: "GET", headers: {}, query: { asset: "rlusd", since: "2026-02-30" } }, reply, { history });
    expect(reply.code).toBe(400);
    expect(history).not.toHaveBeenCalled();
  });
});
