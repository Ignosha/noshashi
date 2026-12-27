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

it("profiles only observed direct payments, with exact amounts grouped by raw issuer identity", async () => {
  const upper = row(99), lower = row(98);
  const make = (entry, issuer, amount) => ({ ...entry,
    tx_json: {...entry.tx_json, Amount: { currency: "USD", issuer, value: amount }},
    meta: { TransactionResult: "tesSUCCESS", delivered_amount: { currency: "USD", issuer, value: amount }},
  });
  const unknown = row(97);
  unknown.meta.delivered_amount = "unavailable";
  const self = row(96);
  self.tx_json.Account = subject;
  rippleRpcWithSource.mockResolvedValue(page([make(upper, sender, "0.1"), make(lower, subject, "0.2"), unknown, self]));
  const res = await get({ format: "profile", from: "2025-10-11" });
  expect(res.body).toMatchObject({ complete: false, profile: {
    observed_payments: 4,
    payment_counts: { in: 3, out: 0, self: 1 },
    unknown_delivered_payments: 1,
    distinct_external_counterparties_observed: 1,
    top_counterparties_by_observed_payment_count: [{ account: sender, observed_payments: 3, inbound: 3, outbound: 0 }],
    assets_with_known_delivery: expect.arrayContaining([
      expect.objectContaining({ currency_code: "USD", issuer: sender, known_inbound_delivered: "0.1" }),
      expect.objectContaining({ currency_code: "USD", issuer: subject, known_inbound_delivered: "0.2" }),
      expect.objectContaining({ currency_code: "XRP", issuer: null, known_self_conversion_delivered: "1" }),
    ]),
  }});
  expect(res.body.profile.scope).toMatch(/not source debits/);
});

it("returns account-incident payment edges, never inventing missing values or hops", async () => {
  const outgoing = row(99);
  outgoing.tx_json = { ...outgoing.tx_json, Account: subject, Destination: sender, DestinationTag: 0 };
  const unknown = row(98);
  unknown.meta.delivered_amount = "unavailable";
  rippleRpcWithSource.mockResolvedValue(page([outgoing, unknown]));
  const res = await get({ format: "flow" });
  expect(res.body.flow).toMatchObject({
    nodes: expect.arrayContaining([subject, sender]),
    unresolved_edges: 1,
    edges: [
      { source: subject, destination: sender, source_fee_xrp: "0.000012", destination_tag: 0, delivered_amount: "1", tx_hash: outgoing.hash },
      { source: sender, destination: subject, source_fee_xrp: null, delivered_asset: null, delivered_amount: null },
    ],
  });
  expect(res.body.flow.scope).toMatch(/path intermediaries and ledger-wide flows are not represented/);
});

it("retains the same source checks on profile and flow requests", async () => {
  rippleRpcWithSource.mockResolvedValue(page([{ ...row(99), validated: false }]));
  expect((await get({format: "profile"})).code).toBe(502);
  expect((await get({format: "flow"})).code).toBe(502);
});

it("sums same issued-asset deliveries exactly, including decimal exponents", async () => {
  const records = [row(99), row(98), row(97)];
  const amounts = ["0.1", "0.2", "1e-81"];
  records.forEach((entry, i) => {
    entry.meta.delivered_amount = { currency: "USD", issuer: sender, value: amounts[i] };
  });
  rippleRpcWithSource.mockResolvedValue(page(records));
  const res = await get({ format: "profile" });
  expect(res.body.profile.assets_with_known_delivery).toEqual([
    { currency_code: "USD", issuer: sender,
      known_inbound_delivered: "0.3" + "0".repeat(79) + "1",
      known_outbound_recipient_delivered: "0", known_self_conversion_delivered: "0", known_payment_count: 3 },
  ]);
});

it("retains raw page source, range and explicit one-page limits without changing original records", async () => {
  rippleRpcWithSource.mockResolvedValue(page([row(99)], { marker: { ledger: 99, seq: 1 } }));
  const res = await get({ format: "raw", from: "2026-10-11" });
  expect(res.body).toMatchObject({
    schema: "noshashi.xrpl.account-tx-page/1", source: endpoint,
    ledger_index_min: 1, ledger_index_max: 100, pages_read: 1,
    has_more_pages: true, complete: false, validated: true,
    date_filters_applied: false, transactions: [row(99)],
  });
});
it.each([
  page([row(99)], { account: sender }),
  page([row(99)], { validated: false }),
  page([{ ...row(99), validated: false }]),
  page([row(101)]),
  page([row(99), row(100)]),
  page([row(99), { ...row(99), meta: { TransactionResult: "tesSUCCESS", delivered_amount: "2" } }]),
])("rejects malformed raw evidence instead of bypassing the validations", async reply => {
  rippleRpcWithSource.mockResolvedValue(reply);
  expect((await get({format:"raw"})).code).toBe(502);
});

it("profile distinguishes all observed account_tx records from direct successful payment counts", async () => {
  const successful = row(99);
  const failed = row(98);
  failed.meta.TransactionResult = "tecPATH_DRY";
  const trust = row(97, "2026-10-09T23:59:59Z");
  trust.tx_json.TransactionType = "TrustSet";
  const older = row(96, "2026-10-08T00:00:00Z");
  rippleRpcWithSource.mockResolvedValue(page([successful, successful, failed, trust, older]));
  const res = await get({format:"profile", from:"2026-10-09", to:"2026-10-11"});
  expect(res.body).toMatchObject({
    summary: {payments: 1},
    account_tx_activity: {
      observed_records: 3,
      transaction_types: [
        {transaction_type:"Payment", observed_records: 2},
        {transaction_type:"TrustSet", observed_records: 1},
      ],
      observed_days: [
        {date_utc:"2026-10-09", observed_records:1, successful_records:1},
        {date_utc:"2026-10-11", observed_records:2, successful_records:1},
      ],
    },
  });
  expect(res.body.account_tx_activity.scope).toMatch(/Missing days are not zero/);
});
