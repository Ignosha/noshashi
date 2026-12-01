import { beforeEach, expect, it, vi } from "vitest";
import { destinationPreflight, paymentReceipt } from "../api/_lib/routes/payment-evidence.js";
import { receiptFor } from "../api/_lib/asset-risk-receipt.js";
import { rippleRpcWithSource } from "../api/_lib/authority.js";

vi.mock("../api/_lib/authority.js", () => ({ rippleRpcWithSource: vi.fn() }));

const account = "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const hash = "A".repeat(64);
const endpoint = "https://example.com";
const ledger_index = 1234;

function response() {
  return {
    code: 200,
    body: null,
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

beforeEach(() => vi.resetAllMocks());

it("flags a required tag and deposit authorization without treating tag zero as missing", async () => {
  rippleRpcWithSource.mockResolvedValue({
    endpoint, result: { validated: true, ledger_index, account_data: { Account: account, Flags: 0x01020000 } },
  });
  const missing = response();
  await destinationPreflight({ method: "GET", query: { account }, headers: {} }, missing);
  expect(missing.body.findings).toEqual(["DESTINATION_TAG_REQUIRED", "DEPOSIT_AUTHORIZATION_NEEDS_REVIEW"]);
  const supplied = response();
  await destinationPreflight({ method: "GET", query: { account, tag: "0" }, headers: {} }, supplied);
  expect(supplied.body.supplied_tag).toBe(0);
  expect(supplied.body.findings).toEqual(["DEPOSIT_AUTHORIZATION_NEEDS_REVIEW"]);
  const { receipt, ...report } = supplied.body;
  expect(receipt.digest).toBe(await receiptFor(report));
});

it("uses only delivered metadata and refuses an unvalidated payment", async () => {
  const result = {
    hash, ledger_index, validated: true,
    tx_json: { TransactionType: "Payment", Destination: account, DestinationTag: 0, Amount: "9000000" },
    meta: { TransactionResult: "tesSUCCESS", delivered_amount: "1000000" },
  };
  rippleRpcWithSource.mockResolvedValueOnce({ endpoint, result });
  const paid = response();
  await paymentReceipt({ method: "GET", query: { hash }, headers: {} }, paid);
  expect(paid.body).toMatchObject({ status: "DELIVERED", delivered_amount: { currency: "XRP", drops: "1000000" }, destination_tag: 0 });
  rippleRpcWithSource.mockResolvedValueOnce({ endpoint, result: { ...result, validated: false } });
  const pending = response();
  await paymentReceipt({ method: "GET", query: { hash }, headers: {} }, pending);
  expect(pending.code).toBe(409);
});

it("keeps unavailable amounts distinct from delivered or failed payments", async () => {
  rippleRpcWithSource.mockResolvedValue({
    endpoint, result: {
      hash, ledger_index, validated: true, TransactionType: "Payment",
      meta: { TransactionResult: "tesSUCCESS", delivered_amount: "unavailable" },
    },
  });
  const res = response();
  await paymentReceipt({ method: "GET", query: { hash }, headers: {} }, res);
  expect(res.body).toMatchObject({ status: "AMOUNT_UNAVAILABLE", delivered_amount: null });
});

const issued = { currency: "USD", issuer: account, value: "1.234567890123456e-20" };
const mpt = { mpt_issuance_id: "A".repeat(48), value: "9223372036854775807" };

it.each([
  [issued, issued], [mpt, mpt], [{}, null], [[], null],
  [{ ...issued, issuer: undefined }, null], [{ ...issued, currency: "XRP" }, null],
  [{ ...issued, value: "1e999" }, null], [{ ...issued, value: "-1" }, null],
  [{ ...issued, value: 5 }, null], [{ ...issued, issuer: "wrong" }, null],
  [{ ...mpt, value: "1.5" }, null], [{ ...mpt, value: "9223372036854775808" }, null],
  [{ ...mpt, currency: "USD" }, null], ["100000000000000001", null],
])("validates delivered metadata before issuing a receipt (%j)", async (raw, expected) => {
  rippleRpcWithSource.mockResolvedValue({ endpoint, result: {
    validated: true, hash, ledger_index, TransactionType: "Payment", Amount: "999",
    meta: { TransactionResult: "tesSUCCESS", delivered_amount: raw },
  } });
  const res = response();
  await paymentReceipt({ method: "GET", query: { hash }, headers: {} }, res);
  expect(res.body.status).toBe(expected ? "DELIVERED" : "AMOUNT_UNAVAILABLE");
  expect(res.body.delivered_amount).toEqual(expected);
});
