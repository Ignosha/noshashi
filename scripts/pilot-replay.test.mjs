import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PROVIDERS, buildDelivery } from "./pilot-delivery.mjs";
import { SOURCE_SCHEMA } from "./pilot-verify.mjs";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/pilot-delivery-mainnet.json", import.meta.url)));
const payment = fixture.cases.find(row => row.reference === "PAY-0043");
const source = "rpYsu1HffY4odooKh5JVzqNAUhtz4jS4S2";

async function replay(t, transport) {
  const root = mkdtempSync(join(tmpdir(), "pilot-replay-"));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const {privateKey} = generateKeyPairSync("ed25519");
  const cache = new Map();
  const recorded = (url, init) => Promise.resolve(new Response(JSON.stringify(fixture.recorded[url + " " + init.body])));
  async function collect(url, init) {
    const result = await (transport ?? recorded)(url, init);
    if (result.ok) cache.set(url + " " + init.body, await result.clone().text());
    return result;
  }
  async function check(name, sender, fetchFn) {
    const folder = join(root, name);
    const input = {schema:SOURCE_SCHEMA, cases:[{...payment, source:sender}]};
    const result = await buildDelivery(folder, input, privateKey, {servers:PROVIDERS.ripple, fetchFn});
    assert.equal(result.authorizationGranted, false);
    assert.equal(result.cases[0].controlStatus, "CORROBORATED");
    assert.equal(result.cases[0].ledgerIndex, 109249335);
    assert.equal(result.cases[0].sourceRequired, true);
    return JSON.parse(readFileSync(join(folder, "cases", "0001.json")));
  }
  const baseline = await check("baseline", source, recorded);
  const observed = await check("observed", source, collect);
  assert.equal(observed.outcome, "MATCH");
  assert.deepEqual(observed.controls, baseline.controls);
  assert.deepEqual(observed.receipt.evidence, baseline.receipt.evidence);
  const changed = await check("changed", payment.destination, async (url, init) =>
    new Response(cache.get(url + " " + init.body)));
  assert.equal(changed.outcome, "EXCEPTION");
  assert.deepEqual(changed.reasonCodes, ["SOURCE_DIFFERS"]);
}

test("replay signed token delivery and reject another sender", t => replay(t));
test("recheck PAY-0043 at both public providers", {
  skip:process.env.NOSHASHI_LIVE_PILOT_REPLAY !== "1"
}, t => replay(t, fetch));
