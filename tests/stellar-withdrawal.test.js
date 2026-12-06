import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import stellarWithdrawal from "../api/_lib/routes/stellar-withdrawal.js";
import fixture from "./fixtures/stellar-circle-usdc-2026-11-16.json";

const issuer = fixture.account.id;
const destination = fixture.account.signers[0].key;
const now = Date.parse("2026-12-06T12:00:00Z");
const line = {
  asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer, is_authorized: true,
  limit: "100.0000001", balance: "60", buying_liabilities: "15",
};
const ledgerReply = sequence => ({ _embedded: { records: [{ sequence, closed_at: new Date(now - 5000).toISOString() }] } });
const account = { account_id: destination, balances: [line] };
const intent = { mode: "preflight", destination, amount: "25.0000001", memoId: "18446744073709551615" };
const transactionHash = "a".repeat(64);
const operation = {
  id: "123", type: "payment", transaction_hash: transactionHash, transaction_successful: true, to: destination,
  asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer, amount: intent.amount,
};
const transaction = { hash: transactionHash, ledger: 1234, successful: true, memo_type: "id", memo: intent.memoId };
const reconcileIntent = { ...intent, mode: "reconcile", operationId: "123" };

async function run(body, replies = {}, method = "POST") {
  const fetchImpl = vi.fn(async url => {
    const data = replies[new URL(url).pathname];
    if (data instanceof Error) throw data;
    return { ok: data !== undefined, status: data === undefined ? 404 : 200, json: async () => data };
  });
  const res = { setHeader: vi.fn(), status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  await stellarWithdrawal({ method, body }, res, { fetchImpl, now });
  return { http: res.status.mock.calls[0][0], payload: res.json.mock.calls[0][0], fetchImpl, res };
}

describe("Stellar USDC withdrawal assurance", () => {
  it("uses exact trustline capacity and hashes the complete receipt", async () => {
    const replies = { [`/accounts/${destination}`]: account, "/ledgers": ledgerReply(1234) };
    const { payload, res } = await run(intent, replies);
    expect(payload.receipt.result).toEqual({
      verdict: "GO", reason: "destination-checks-passed", ledgerIndex: 1234, availableCapacityInBaseUnits: "250000001",
    });
    expect(JSON.parse(payload.receiptJson)).toEqual(payload.receipt);
    expect(payload.digest).toBe(createHash("sha256").update(payload.receiptJson).digest("hex"));
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect((await run({ ...intent, amount: "25.0000002" }, replies)).payload.receipt.result.verdict).toBe("NO-GO");
  });

  it("distinguishes an unauthorized trustline from unavailable ledger evidence", async () => {
    const path = `/accounts/${destination}`;
    const replies = { [path]: { ...account, balances: [{ ...line, is_authorized: false }] }, "/ledgers": ledgerReply(1234) };
    expect((await run(intent, replies)).payload.receipt.result.reason).toBe("usdc-trustline-not-authorized");
    expect((await run(intent, { ...replies, "/ledgers": {} })).payload.receipt.result.verdict).toBe("HOLD");
    expect((await run(intent, { ...replies, [path]: new Error("provider down") })).payload.receipt.result.verdict).toBe("HOLD");
  });

  it("matches the exact operation, transaction, issuer, destination, amount and memo ID", async () => {
    const path = `/transactions/${transactionHash}`;
    const replies = { "/operations/123": operation, [path]: transaction };
    expect((await run(reconcileIntent, replies)).payload.receipt.result).toMatchObject({
      verdict: "GO", transactionHash, ledgerIndex: 1234, checks: { asset: true, destination: true, amount: true, memo: true },
    });
    expect((await run(reconcileIntent, { ...replies, [path]: { ...transaction, memo: "42" } })).payload.receipt.result).toMatchObject({
      verdict: "NO-GO", checks: { memo: false },
    });
    expect((await run(reconcileIntent, { ...replies, "/operations/123": { ...operation, asset_issuer: destination } })).payload.receipt.result).toMatchObject({
      verdict: "NO-GO", checks: { asset: false },
    });
    expect((await run(reconcileIntent, { ...replies, "/operations/123": { ...operation, to_muxed_id: "1" } })).payload.receipt.result.verdict).toBe("HOLD");
    expect((await run(reconcileIntent, { ...replies, "/operations/123": { ...operation, type: "path_payment_strict_receive" } })).payload.receipt.result.verdict).toBe("HOLD");
  });

  it("rejects malformed intent without contacting Horizon", async () => {
    for (const body of [{ ...intent, amount: "1.00000001" }, { ...intent, destination: "GFAKE" }, { ...intent, memoId: "18446744073709551616" }]) {
      const result = await run(body);
      expect(result.http).toBe(400);
      expect(result.fetchImpl).not.toHaveBeenCalled();
    }
    expect((await run(intent, {}, "GET")).http).toBe(405);
  });
});
