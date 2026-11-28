import { expect, it, vi } from "vitest";
import { rippleRpcWithSource } from "../api/_lib/authority.js";
import { signerQuorum, ticketCapacity } from "../api/_lib/routes/custody-operations.js";

vi.mock("../api/_lib/authority.js", async original => ({
  ...await original(), rippleRpcWithSource: vi.fn(),
}));
const account = "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const accounts = [account, "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe"];
async function check(handler, result = {}, query = {}) {
  rippleRpcWithSource.mockResolvedValue({ endpoint: "mock", result: {
    validated: true, ledger_index: 100, account_data: { Account: account }, ...result,
  } });
  const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await handler({ method: "GET", headers: {}, query: { account, ...query } }, res);
  return res;
}
it("distinguishes quorum size from indispensable signers", async () => {
  const list = { SignerQuorum: 4, SignerEntries: accounts.map((Account, i) => ({ SignerEntry: { Account, SignerWeight: 3-i } })) };
  const res = await check(signerQuorum, { signer_lists: [list] });
  expect(res.body).toMatchObject({ minimum_signers: 2, indispensable_signers: [account], receipt: { algorithm: "SHA-256" } });
});
it("does not infer signing controls from missing or unvalidated evidence", async () => {
  expect((await check(signerQuorum)).code).toBe(503);
  expect((await check(signerQuorum, { validated: false, signer_lists: [] })).code).toBe(503);
  expect((await check(signerQuorum, { signer_lists: [] })).body.status).toBe("NO_SIGNER_LIST");
});
it("uses the ledger count and validates the requested batch", async () => {
  const result = { account_data: { Account: account, TicketCount: 9 } };
  expect((await check(ticketCapacity, result, { batch: 12 })).body.shortfall).toBe(3);
  expect((await check(ticketCapacity, result, { batch: 9 })).body.status).toBe("BATCH_COVERED");
  expect((await check(ticketCapacity, {}, { batch: 7 })).body.available_tickets).toBe(0);
  expect((await check(ticketCapacity, result, { batch: 251 })).code).toBe(400);
});
