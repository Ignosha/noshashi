import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fundedBook } from "./xrpl-funded-book.mjs";

const hash = "0175E77AEB2C8A0C9F0B5B70AE815FB0F2D4D1C6983472EBAE856B89E90107A6";
const rows = [];
for (const symbol of ["RLUSD", "USDC", "EUROP"]) {
  const result = await fundedBook(symbol, hash);
  assert.equal(result.status, "CORROBORATED_SAMPLE", symbol);
  assert.equal(result.authorizationGranted, false);
  assert.equal(result.ledgerIndex, 109096048);
  const { asset, offers, fundedMakers, depthWithinOnePercentTokens, largestSharePercent, hhi } = result;
  rows.push({ symbol, asset, offers, fundedMakers, depthWithinOnePercentTokens, largestSharePercent, hhi });
}
const file = new URL("../src/components/continuity/exposure.json", import.meta.url);
assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { hash, rows });
