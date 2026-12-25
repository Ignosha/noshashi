import { beforeEach, expect, it, vi } from "vitest";
import handler from "../api/_lib/routes/delivered.js";
import { rippleRpcWithSource } from "../api/_lib/authority.js";

vi.mock("../api/_lib/authority.js", async (importOriginal) => ({
  ...await importOriginal(), rippleRpcWithSource: vi.fn(),
}));

const subject = "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const sender = "rPBJGLCysYLSrfH6SttjoWkYW3Pvu2qPR";
const endpoint = "https://example.org";
const row = (ledger, date = "2026-10-11T23:59:59.500Z") => ({
  ledger_index: ledger, hash: ledger.toString(16).padStart(64, "0"), validated: true,
  close_time_iso: date,
  tx_json: { Account: sender, Destination: subject, TransactionType: "Payment", Fee: "12", Amount: "1000000" },
  meta: { TransactionResult: "tesSUCCESS", delivered_amount: "1000000" },
});
const page = (transactions, extra = {}) => ({
  endpoint, result: { account: subject, validated: true, ledger_index_min: 1, ledger_index_max: 100, transactions, ...extra },
});
let reqCount = 0;
async function get(query = {}) {
  const res = {
    code: 200, body: null, headers: {},
    setHeader(k,v) { this.headers[k] = v; }, status(n) { this.code = n; return this; },
    json(s) { this.body = s; return this; }, send(s) { this.body = s; return this; },
  };
  await handler({ method: "GET", query: { account: subject, format: "json", ...query }, headers: { "x-real-ip": "export-test-" + ++reqCount } }, res);
  return res;
}
beforeEach(() => vi.resetAllMocks());

it("pins a single validated source range and ignores an identical overlap", async () => {
  const duplicate = row(99);
  rippleRpcWithSource.mockResolvedValueOnce(page([duplicate], { marker: { ledger: 99, seq: 1 } }))
    .mockResolvedValueOnce(page([duplicate, row(98, "2026-10-10T12:00:00Z")]));
  const res = await get({ from: "2026-10-11", to: "2026-10-11" });
  expect(res.body).toMatchObject({ complete: true, stopped_because: "reached_from_date", source: endpoint, searched_ledger_min: 1, searched_ledger_max: 100, summary: { payments: 1 } });
  expect(rippleRpcWithSource.mock.calls[1][1]).toMatchObject({ ledger_index_min: 1, ledger_index_max: 100, marker: { ledger: 99, seq: 1 }, limit: 200 });
});
it("reports incomplete when the requested start predates the available history", async () => {
  rippleRpcWithSource.mockResolvedValue(page([row(99)]));
  const res = await get({ from: "2025-10-11" });
  expect(res.body).toMatchObject({ complete: false, stopped_because: "start_date_not_reached" });
  const csv = await get({ from: "2025-10-11", format: "csv" });
  expect(csv.headers).toMatchObject({ "X-NOSHASHI-Complete": "false", "X-NOSHASHI-Searched-Min-Ledger": "1", "X-NOSHASHI-Searched-Max-Ledger": "100" });
});
it("rejects a nonexistent calendar date before calling the ledger", async () => {
  expect((await get({ from: "2026-02-30" })).code).toBe(400);
  expect(rippleRpcWithSource).not.toHaveBeenCalled();
});
it.each([
  [page(undefined), "malformed collection"],
  [page([], { validated: false }), "unvalidated empty history"],
  [page([{ ...row(99), validated: false }]), "unvalidated row"],
  [page([{ ...row(99), close_time_iso: "invalid" }]), "invalid date"],
  [page([row(99), row(100)]), "out of order ledger"],
  [page([{ ...row(99), ledger_index: 101 }]), "outside range"],
  [page([row(99), { ...row(99), meta: { TransactionResult: "tesSUCCESS", delivered_amount: "2" } }]), "conflicting hash"],
])("rejects ambiguous evidence: %j (%s)", async (reply) => {
  rippleRpcWithSource.mockResolvedValue(reply);
  expect((await get()).code).toBe(502);
});
it.each([
  [page([row(98)], { ledger_index_max: 101 }), "range drift"],
  [{ ...page([row(98)]), endpoint: "https://elsewhere.example" }, "source drift"],
  [page([row(98)], { marker: "repeat" }), "marker cycle"],
])("rejects inconsistent pagination: %j (%s)", async (second) => {
  rippleRpcWithSource.mockResolvedValueOnce(page([row(99)], { marker: "repeat" })).mockResolvedValueOnce(second);
  expect((await get()).code).toBe(502);
});
it("supports the existing raw page without certifying completeness", async () => {
  rippleRpcWithSource.mockResolvedValue(page([row(99)]));
  expect((await get({ format: "raw" })).body).toMatchObject({ transactions: [row(99)] });
});
