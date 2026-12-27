import assert from "node:assert/strict";
import { test } from "vitest";
import { buildReplayCheck } from "../scripts/build-replay-check.mjs";

test("written scope distinguishes private ACH mapping from the public sample", async () => {
  const outputs = new Map();
  await buildReplayCheck(async (path, body) => outputs.set(path, body));
  const html = outputs.get("replay-check/index.html");
  assert.match(html, /institution-supplied, attested mapping/);
  assert.match(html, /confirmed prior posting is Do not retry/);
  assert.match(html, /missing, expired or conflicting, Hold/);
  assert.match(html, /not independent verification of the export or production bank integration/);
  assert.match(html, /Testing in a bank-owned sandbox is still pending/);
  assert.match(html, /sandbox does not accept uploads, real transaction IDs, or customer records/);
});
