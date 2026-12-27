import test from "node:test";
import assert from "node:assert/strict";
import { openWatch } from "./watch.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
test("persists pending alerts, retries with stable IDs, suppresses duplicates and deletes", async () => {
  const path = mkdtempSync(tmpdir() + "/watch-");
  let w = openWatch(path + "/a.db");
  try {
    const id = w.add({
      chain: "base",
      asset: "0x" + "1".repeat(40),
      recipient: "0x" + "2".repeat(40),
      amount: "1",
    });
    let t = Date.now(),
      verdict = "HOLD";
    const calls = [];
    const config = {
      now: () => t,
      assess: async () => ({
        verification: { verdict, reasons: [] },
        reviewRequired: true,
        findings: [],
        digest: "hash",
      }),
      send: async (data, env, fetcher, eventId, type) => {
        assert.equal(type, "watch.changed");
        calls.push(eventId);
        return calls.length === 1 ? "failed" : "delivered";
      },
    };
    const run = () =>
      w.run({ WATCH_WEBHOOK_URL: "https://example.org" }, config);
    assert.equal((await run()).pending, 1);
    w.close();
    w = openWatch(path + "/a.db");
    t += 61000;
    assert.equal((await run()).pending, 0);
    assert.equal(calls[0], calls[1]);
    await run();
    assert.equal(calls.length, 2);
    verdict = "NO-GO";
    await run();
    assert.equal(calls.length, 3);
    w.remove(id);
    assert.deepEqual(w.status(), []);
  } finally {
    w.close();
    rmSync(path, { recursive: true });
  }
});
