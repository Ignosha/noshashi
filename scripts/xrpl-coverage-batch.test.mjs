import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { coverageBatch, replayBatch, REGISTRY_URL, uniqueCoverage, validateRegistry } from "./xrpl-coverage-batch.mjs";

const registry = JSON.parse(readFileSync(REGISTRY_URL, "utf8"));
const recorded = JSON.parse(readFileSync(new URL("../docs/evidence/xrpl-coverage-2026-12-26.json", import.meta.url), "utf8"));
const hash = "A".repeat(64);
const escrow = registry.accounts.find(e => e.role === "escrow").account;
const wallet = registry.accounts.find(e => e.role === "operational").account;
const object = (index, extra = {}) => ({LedgerEntryType:"Escrow", index:index.repeat(64), Account:escrow, Amount:"5", ...extra});
// change(result, method, isSecondProvider, account) edits a well-formed reply.
const mock = (change = () => {}) => async (url, options) => {
  const {method, params:[p]} = JSON.parse(options.body);
  const result = {ledger_hash:hash, ledger_index:7, validated:true};
  if (method === "account_info") result.account_data = {LedgerEntryType:"AccountRoot", Account:p.account,
    Flags:0, Balance:"9007199254740993", OwnerCount:2};
  if (method === "account_objects") Object.assign(result, {account:p.account, account_objects:[object("B"), object("C")]});
  change(result, method, url.includes("s2.ripple"), p.account);
  return Response.json({result});
};
const one = (account, change) => coverageBatch(registry, {hash, accounts:[account], fetchFn:mock(change)});

test("registry lists distinct accounts under an operator's own listing", () => {
  assert.ok(validateRegistry(registry).length >= 50);
  const toml = JSON.parse(readFileSync(new URL("../src/lib/security/__tests__/recovery.mainnet.json", import.meta.url), "utf8")).toml_ripple_com;
  for (const entry of registry.accounts.filter(e => e.source === "ripple")) assert.ok(toml.includes(`"${entry.account}"`));
  const [head] = registry.accounts;
  for (const bad of [[head, head], [{...head, source:"none"}], [{...head, operator:"Someone else"}],
      [{...head, account:head.account.slice(0, -1) + "x"}], [{...head, role:"customer"}]])
    assert.throws(() => validateRegistry({...registry, accounts:bad}), /INVALID_REGISTRY/);
});

test("exact drops and flags are kept when both providers agree", async () => {
  const batch = await one(wallet, r => { if (r.account_data) r.account_data.Flags = 0x81420000; });
  const {metrics} = batch.rows[0];
  assert.equal(batch.status, "CORROBORATED");
  assert.equal(batch.authorizationGranted, false);
  assert.equal(metrics.balanceDrops, "9007199254740993");
  for (const flag of ["allowClawback", "depositAuth", "globalFreeze", "requireDestinationTag"]) assert.equal(metrics[flag], true);
  assert.equal(metrics.requireAuth, false);
});

test("disagreement, missing validation and bad metrics stay UNKNOWN", async () => {
  const edits = [
    r => { r.account_data.Balance = "1"; }, r => { r.account_data.OwnerCount = 3; },
    r => { r.account_data.Flags = 1 << 22; }, r => { r.validated = false; },
    r => { r.ledger_index = 8; }, r => { r.ledger_hash = "B".repeat(64); },
    r => { delete r.account_data.Balance; }, r => { r.account_data = null; },
  ];
  for (const edit of edits) {
    const batch = await one(wallet, (r, method, second) => { if (second && method === "account_info") edit(r); });
    assert.equal(batch.status, "UNKNOWN");
    assert.equal(batch.rows[0].metrics, null);
    assert.equal(uniqueCoverage(registry, [batch]).verifiedAccounts, 0);
  }
  // Both providers moving to another height is not evidence for this pin.
  const moved = await one(wallet, (r, method) => { if (method === "account_info") r.ledger_index = 8; });
  assert.equal(moved.rows[0].reason, "LEDGER_INDEX_CONFLICT");
});

test("escrow totals exclude incoming escrows and reject partial lists", async () => {
  const objects = edit => (r, method, second) => { if (method === "account_objects") edit(r, second); };
  const incoming = await one(escrow, objects(r => { r.account_objects.push(object("D", {Account:wallet, Amount:"900"})); }));
  assert.equal(incoming.rows[0].metrics.escrowedDrops, "10");
  for (const edit of [r => { r.marker = "more"; }, r => { r.account_objects.push(object("B")); },
      r => { r.account_objects[0].Amount = {value:"1"}; }, r => { r.account = wallet; },
      (r, second) => { if (second) r.account_objects.pop(); }]) {
    const batch = await one(escrow, objects(edit));
    assert.equal(batch.rows[0].status, "UNKNOWN");
  }
});

test("transport failures retry within the limit and conflicts do not", async () => {
  let calls = 0;
  const flaky = async (url, options) => {
    if (JSON.parse(options.body).method === "account_info" && ++calls <= 2) throw Error("offline");
    return mock()(url, options);
  };
  assert.equal((await coverageBatch(registry, {hash, accounts:[wallet], fetchFn:flaky})).status, "CORROBORATED");
  let reads = 0;
  await one(wallet, (r, method, second) => { if (method === "account_info") { reads++; if (second) r.account_data.Balance = "1"; } });
  assert.equal(reads, 2);
});

test("coverage is a union by account and altered batches are refused", async () => {
  const [a, b] = [await one(wallet), await one(escrow)];
  const total = uniqueCoverage(registry, [a, a, b]);
  assert.equal(total.verifiedAccounts, 2);
  assert.equal(total.unknownAccounts.length, registry.accounts.length - 2);
  const altered = structuredClone(a);
  altered.rows[0].metrics.balanceDrops = "1";
  assert.throws(() => uniqueCoverage(registry, [altered]), /BATCH_ALTERED/);
});

test("replay separates a changed row from missing evidence", async () => {
  const batch = await one(wallet);
  assert.equal((await replayBatch(registry, batch, {fetchFn:mock()})).status, "MATCHED");
  assert.equal((await replayBatch(registry, batch, {fetchFn:mock(r => { if (r.account_data) r.account_data.Balance = "2"; })})).status, "CHANGED");
  assert.equal((await replayBatch(registry, batch, {fetchFn:mock((r, m, second) => { if (second && r.account_data) r.account_data.Balance = "2"; })})).status, "UNKNOWN");
});

test("requests outside the registry or pin are refused", async () => {
  await assert.rejects(coverageBatch(registry, {hash, accounts:["rrrrrrrrrrrrrrrrrrrrrhoLvTp"], fetchFn:mock()}), /ACCOUNT_NOT_LISTED/);
  await assert.rejects(coverageBatch(registry, {hash:"B".repeat(64), fetchFn:mock()}), /PIN_MISMATCH/);
  await assert.rejects(coverageBatch(registry, {hash:"latest", fetchFn:mock()}), /INVALID_LEDGER_HASH/);
});

test("the recorded mainnet batch is intact and covers more than fifty accounts", () => {
  const total = uniqueCoverage(registry, [recorded]);
  assert.ok(total.verifiedAccounts >= 50);
  assert.equal(total.operators, 4);
});
