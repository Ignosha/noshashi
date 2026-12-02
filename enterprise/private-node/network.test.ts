import assert from "node:assert/strict";
import test from "node:test";
import { selectNetwork, simulate } from "../../supabase/functions/noshashi-verify/network.ts";
test("network selection preserves defaults and rejects conflicting sources", () => {
  assert.equal(selectNetwork(null, undefined, undefined), "mainnet");
  assert.equal(selectNetwork(null, undefined, "testnet"), "testnet");
  assert.equal(selectNetwork("mainnet", undefined, "testnet"), "mainnet");
  assert.equal(selectNetwork(null, "testnet", undefined), "testnet");
  assert.equal(selectNetwork("mainnet", "testnet", undefined), null);
  assert.equal(selectNetwork("https://arbitrary.invalid", undefined, undefined), null);
});
test("sandbox outcomes are explicitly synthetic and have no production receipt", () => {
  for (const [scenario, verdict] of [["freeze_review","hold"],["global_freeze","no-go"],["missing_credential","no-go"]]) {
    const result = simulate(scenario);
    assert.equal(result?.verdict, verdict);
    assert.equal(result?.synthetic, true);
    assert.equal(result?.network, "testnet");
    assert.ok(result && !("digest" in result));
  }
  assert.equal(simulate("toString"), null);
});
