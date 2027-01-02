import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PROVIDERS, buildDelivery } from "./pilot-delivery.mjs";
import { askPassphrase, createKeyFolder, decryptKey, encryptKey } from "./pilot-key.mjs";
import { INSTRUCTIONS_SCHEMA, fingerprint, readInstructions, readPublicKey, sha256, signedBytes, verifyDelivery } from "./pilot-verify.mjs";

// Real mainnet replies, replayed so that the test needs no network.
const real = JSON.parse(readFileSync(new URL("./fixtures/pilot-delivery-mainnet.json", import.meta.url), "utf8"));
const [xrp, token, short, failed, absent] = real.cases;
const replay = async (url, init) => {
  const body = real.recorded[url + " " + init.body];
  return body ? new Response(JSON.stringify(body)) : new Response("", {status:503});
};
const options = {servers:PROVIDERS.ripple, fetchFn:replay, pause:0};
const file = cases => ({schema:INSTRUCTIONS_SCHEMA, cases});
const pem = key => key.export({type:"spki", format:"pem"});

function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), "pilot-test-"));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const keys = generateKeyPairSync("ed25519");
  const folder = join(root, "delivery");
  return {root, keys, folder,
    check:(instructions, key = keys.publicKey) => verifyDelivery(folder, instructions, pem(key), fingerprint(key))};
}
// Signs an edited delivery with the genuine key, as a careless or dishonest operator could.
function resign({folder, keys}, change, index = 0) {
  const manifest = JSON.parse(readFileSync(join(folder, "manifest.json"))), name = join(folder, "cases", `000${index + 1}.json`);
  const record = JSON.parse(readFileSync(name));
  change(record, manifest);
  const body = JSON.stringify(record);
  writeFileSync(name, body);
  if (manifest.cases[index]) manifest.cases[index].sha256 = sha256(Buffer.from(body));
  const bytes = Buffer.from(JSON.stringify(manifest));
  writeFileSync(join(folder, "manifest.json"), bytes);
  writeFileSync(join(folder, "manifest.sig"), sign(null, signedBytes(bytes), keys.privateKey).toString("base64url") + "\n");
}

test("real payments produce the right outcome and a delivery the customer can check", async t => {
  const space = workspace(t), input = file(real.cases);
  const built = await buildDelivery(space.folder, input, space.keys.privateKey, options);
  assert.deepEqual(built.cases.map(c => [c.outcome, c.controlStatus, c.reasonCodes]), [
    ["MATCH", "NOT_APPLICABLE", []], ["MATCH", "CORROBORATED", []],
    ["EXCEPTION", "CORROBORATED", ["AMOUNT_DIFFERS"]], ["EXCEPTION", "NOT_APPLICABLE", ["PAYMENT_FAILED"]],
    ["UNKNOWN", "UNKNOWN", ["LEDGER_EVIDENCE_UNAVAILABLE"]]]);
  assert.equal(built.authorizationGranted, false);
  assert.deepEqual(space.check(input), built);
  await assert.rejects(buildDelivery(space.folder, input, space.keys.privateKey, options), /EEXIST/);
});

test("altered instructions and reused payments never match", async t => {
  const space = workspace(t);
  const {cases} = await buildDelivery(space.folder, file([{...xrp, reference:"amount", value:xrp.value + "1"},
    {...token, reference:"tag", destinationTag:7}, {...token, reference:"both", destination:token.asset.issuer},
    {...short, reference:"asset", asset:null, value:"5"}]), space.keys.privateKey, options);
  assert.deepEqual(cases.map(c => [c.outcome, c.reasonCodes]), [["EXCEPTION", ["AMOUNT_DIFFERS"]],
    ["EXCEPTION", ["DESTINATION_TAG_DIFFERS", "TRANSACTION_USED_BY_ANOTHER_CASE"]],
    ["EXCEPTION", ["RECIPIENT_DIFFERS", "TRANSACTION_USED_BY_ANOTHER_CASE"]],
    ["EXCEPTION", ["ASSET_DIFFERS"]]]);
});

test("one unavailable provider leaves the case unknown", async t => {
  const space = workspace(t);
  const fetchFn = (url, init) => url === PROVIDERS.ripple[1].url ? Promise.reject(Error("down")) : replay(url, init);
  const {totals} = await buildDelivery(space.folder, file([xrp, token]), space.keys.privateKey, {...options, fetchFn});
  assert.deepEqual(totals, {MATCH:0, EXCEPTION:0, UNKNOWN:2});
});

test("missing token controls are reported without changing the payment result", async t => {
  const space = workspace(t);
  const fetchFn = (url, init) => init.body.includes("ripple_state") ? Promise.reject(Error("down")) : replay(url, init);
  const {cases} = await buildDelivery(space.folder, file([token]), space.keys.privateKey, {...options, fetchFn});
  assert.deepEqual([cases[0].outcome, cases[0].controlStatus], ["MATCH", "UNKNOWN"]);
});

test("case review rejects signed zero-prefixed currency codes",async t=>{
  const {createEvidenceReceipt,attestEvidenceReceipt} = await import("./evidence-receipt.mjs");
  const {verifiedCasePayment} = await import("../supabase/functions/_shared/verified-case-payment.mjs");
  const {folder,keys} = workspace(t);
  await buildDelivery(folder,file([token]),keys.privateKey,options);
  const {receipt:{evidence}} = JSON.parse(readFileSync(join(folder,"cases","0001.json")));
  const check = currency => {
    const receipt = createEvidenceReceipt({...evidence,paymentAsset:{...evidence.paymentAsset,currency}});
    return verifiedCasePayment({transactionHash:token.hash,receipt,
      attestation:attestEvidenceReceipt(receipt,keys.privateKey)},token.destination,pem(keys.publicKey));
  };
  assert.ok(check(token.asset.currency));
  assert.ok(check("USD"));
  assert.equal(check("0".repeat(40)),null);
  assert.equal(check("0000000000000000000000005553440000000000"),null);
  resign({folder,keys},record=>{
    record.receipt.evidence.paymentAsset.currency = "0".repeat(40);
    record.receipt = createEvidenceReceipt(record.receipt.evidence);
  });
  assert.throws(()=>verifyDelivery(folder,file([token]),pem(keys.publicKey),fingerprint(keys.publicKey)),
    /INVALID_RECEIPT/);
});

test("a signed receipt cannot add a second delivered asset identity",async t=>{
  const {createEvidenceReceipt,attestEvidenceReceipt} = await import("./evidence-receipt.mjs");
  const {verifiedCasePayment} = await import("../supabase/functions/_shared/verified-case-payment.mjs");
  const space=workspace(t);
  await buildDelivery(space.folder,file([token]),space.keys.privateKey,options);
  resign(space,r=>{
    r.receipt.evidence.deliveredAmount.mpt_issuance_id="A".repeat(48);
    r.receipt=createEvidenceReceipt(r.receipt.evidence);
  });
  const {receipt}=JSON.parse(readFileSync(join(space.folder,"cases","0001.json")));
  const attachment={transactionHash:token.hash,receipt,
    attestation:attestEvidenceReceipt(receipt,space.keys.privateKey)};
  assert.equal(verifiedCasePayment(attachment,token.destination,pem(space.keys.publicKey)),null);
  assert.throws(()=>space.check(file([token])),/INVALID_RECEIPT/);
});

test("the customer's check refuses a wrong result even when the genuine key signed it", async t => {
  for (const [change, code] of [
    [(r, m) => { r.outcome = m.cases[0].outcome = "MATCH"; r.reasonCodes = []; }, /OUTCOME_NOT_SUPPORTED/],
    [r => { r.receipt.evidence.deliveredAmount.value = r.instruction.value; }, /INVALID_RECEIPT/],
    [r => { r.instruction.value = r.receipt.evidence.deliveredAmount.value; }, /INSTRUCTION_DIFFERS/],
    [r => { r.authorizationGranted = true; }, /INVALID_CASE/],
    [r => { r.controls.evidence.trustLine.evidenceSources = ["InFTF", "Honeycluster"]; }, /INVALID_CONTROLS/],
    [r => { r.controls.evidence.issuer.evidenceSources = ["Ripple", "Ripple"]; }, /INVALID_CONTROLS/],
    [r => { delete r.controls.evidence.destination.evidenceSources; }, /INVALID_CONTROLS/],
    [r => { r.controls.evidence.trustLine.reasonCodes = ["TRUSTLINE_PROVIDER_DISAGREEMENT"]; }, /INVALID_CONTROLS/],
    [r => { r.controls.independentlyAuthenticated = true; }, /INVALID_CONTROLS/],
    [r => { r.receipt.signed = true; }, /INVALID_RECEIPT/],
    [r => { r.receipt.independentlyAuthenticated = true; }, /INVALID_RECEIPT/],
    [r => { r.receipt.authorizationGranted = true; }, /INVALID_RECEIPT/],
    [r => { r.receipt.disclaimer = ""; }, /INVALID_RECEIPT/],
    [r => {
      r.receipt.evidence.resultCode = "tecUNFUNDED_PAYMENT";
      r.receipt.evidenceDigest = sha256(JSON.stringify(r.receipt.evidence));
    }, /INVALID_RECEIPT/],
    [r => { r.controls.evidence.issuer.sourceCount = 1; }, /INVALID_CONTROLS/],
    [r => { delete r.controls.evidence.destination.sourceCount; }, /INVALID_CONTROLS/],
    [r => { r.controls.ledgerIndex++; }, /INVALID_CONTROLS/],
    [r => { r.controls.evidence.destination.ledgerIndex++; }, /INVALID_CONTROLS/],
    [r => { r.controls.evidence.issuer.ledgerHash = "F".repeat(64); }, /INVALID_CONTROLS/],
    [r => { r.controls.evidence.trustLine.currency = "OTHER"; }, /INVALID_CONTROLS/],
    [r => { r.controls.evidence.trustLine.holder = xrp.destination; }, /INVALID_CONTROLS/],
    [r => { r.controls.evidence.trustLine.status = "UNKNOWN"; }, /INVALID_CONTROLS/],
    [r => { delete r.controls.evidence.trustLine; }, /INVALID_CONTROLS/],
    [r => { r.controls.issuerGlobalFreeze = !r.controls.issuerGlobalFreeze; }, /INVALID_CONTROLS/],
    [r => { r.controls.holderDeepFrozen = !r.controls.holderDeepFrozen; }, /INVALID_CONTROLS/],
    [r => { r.controls.trustLineAuthorized = !r.controls.trustLineAuthorized; }, /INVALID_CONTROLS/],
    [r => { r.controls.issuerAuthorizationConditionMet = !r.controls.issuerAuthorizationConditionMet; }, /INVALID_CONTROLS/],
    [r => { r.controlStatus = "NOT_APPLICABLE"; r.controls = null; }, /INVALID_CONTROLS/],
    [r => { r.deliveryId = "0".repeat(32); }, /INVALID_CASE/],
    [(_, m) => { m.verdict = "GO"; }, /INVALID_MANIFEST/],
    [(_, m) => { m.providers = ["One", "Two"]; }, /PROVIDERS_DIFFER/],
    [(_, m) => { m.cases.pop(); }, /CASE_COUNT_DIFFERS/],
  ]) {
    const space = workspace(t);
    await buildDelivery(space.folder, file([short]), space.keys.privateKey, options);
    resign(space, change);
    assert.throws(() => space.check(file([short])), code);
  }
});

test("changed, missing, extra and linked files are refused", async t => {
  for (const [change, code] of [
    [d => writeFileSync(join(d, "cases/0001.json"), "{}"), /CASE_FILE_CHANGED/],
    [d => rmSync(join(d, "cases/0001.json")), /UNEXPECTED_OR_MISSING_FILE/],
    [d => writeFileSync(join(d, "notes.txt"), "pay this"), /UNEXPECTED_OR_MISSING_FILE/],
    [d => { const f = join(d, "cases/0001.json"), body = readFileSync(f); rmSync(f);
      writeFileSync(join(d, "../moved.json"), body); symlinkSync(join(d, "../moved.json"), f); }, /NOT_A_REGULAR_FILE/],
  ]) {
    const space = workspace(t);
    await buildDelivery(space.folder, file([xrp]), space.keys.privateKey, options);
    change(space.folder);
    assert.throws(() => space.check(file([xrp])), code);
  }
  const space = workspace(t);
  await buildDelivery(space.folder, file([xrp]), space.keys.privateKey, options);
  writeFileSync(join(space.folder, ".DS_Store"), "Finder");
  assert.equal(space.check(file([xrp])).status, "DELIVERY_VERIFIED");
});

test("replacing the key leaves old deliveries checkable with the old key only", async t => {
  const space = workspace(t), next = generateKeyPairSync("ed25519");
  await buildDelivery(space.folder, file([xrp]), space.keys.privateKey, options);
  assert.throws(() => space.check(file([xrp]), next.publicKey), /SIGNATURE_INVALID/);
  assert.throws(() => verifyDelivery(space.folder, file([xrp]), pem(next.publicKey), fingerprint(space.keys.publicKey)), /FINGERPRINT_MISMATCH/);
  assert.equal(space.check(file([xrp])).status, "DELIVERY_VERIFIED");
});

test("instructions are refused rather than corrected", () => {
  for (const bad of [{...xrp, value:"1.5"}, {...token, value:"1.50"}, {...token, value:"0"}, {...xrp, hash:xrp.hash.toLowerCase()},
    {...xrp, reference:"a b"}, {...xrp, destinationTag:-1}, {...xrp, note:"x"},
    {...token, asset:{...token.asset, currency:"0000000000000000000000005553440000000000"}}])
    assert.throws(() => readInstructions(file([bad])), /INVALID_INSTRUCTION case 1/);
  assert.throws(() => readInstructions(file([xrp, xrp])), /case 2: reference/);
  assert.throws(() => readInstructions(file([])), /INVALID_INSTRUCTIONS_FILE/);
});

test("the private key is stored only encrypted, outside Git, and never overwritten", t => {
  const {root} = workspace(t), folder = join(root, "key"), passphrase = "a long enough passphrase";
  const id = createKeyFolder(folder, passphrase);
  assert.deepEqual(readdirSync(folder).sort(), ["public-key.pem", "signing-key.encrypted.json"]);
  const stored = JSON.parse(readFileSync(join(folder, "signing-key.encrypted.json")));
  const key = decryptKey(stored, passphrase);
  assert.equal(JSON.stringify(stored).includes(key.export({type:"pkcs8", format:"der"}).toString("base64")), false);
  assert.equal(fingerprint(readPublicKey(readFileSync(join(folder, "public-key.pem"), "utf8"))), id);
  assert.throws(() => decryptKey(stored, passphrase + "x"), /KEY_NOT_OPENED/);
  assert.throws(() => decryptKey({...stored, tag:stored.iv}, passphrase), /KEY_NOT_OPENED/);
  assert.throws(() => encryptKey(key, "short"), /PASSPHRASE_TOO_SHORT/);
  assert.throws(() => createKeyFolder(folder, passphrase), /EEXIST/);
  assert.throws(() => readPublicKey(key.export({type:"pkcs8", format:"pem"})), /INVALID_PUBLIC_KEY/);
  mkdirSync(join(root, "repo/.git"), {recursive:true});
  assert.throws(() => createKeyFolder(join(root, "repo/key"), passphrase), /INSIDE_GIT_FOLDER/);
});

test("the passphrase is typed unseen and only in a terminal", async () => {
  const input = Object.assign(new EventEmitter(), {isTTY:true, setRawMode() { return this; },
    setEncoding() { return this; }, pause() {}, resume() {}});
  let shown = "";
  const answer = askPassphrase("Passphrase: ", input, {write:text => { shown += text; }});
  input.emit("data", "secreX\u007f");
  input.emit("data", "t\r");
  assert.equal(await answer, "secret");
  assert.equal(shown, "Passphrase: \n");
  assert.throws(() => askPassphrase("Passphrase: ", {isTTY:false}), /TERMINAL_REQUIRED/);
});


test("v1 binds the expected sender through signing and offline verification", async t => {
  const {SOURCE_SCHEMA, decide} = await import("./pilot-verify.mjs");
  const source = "r4D1JmzMJLqe4oXk4LhukfAQN8f2fcSDhv";
  const input = {schema:SOURCE_SCHEMA, cases:[{...xrp, source}]};
  const other = {schema:SOURCE_SCHEMA, cases:[{...xrp, source:xrp.destination}]};
  for (const [instructions, expected] of [[input,"MATCH"], [other,"EXCEPTION"]]) {
    const space = workspace(t);
    await buildDelivery(space.folder, instructions, space.keys.privateKey, options);
    const result = space.check(instructions);
    assert.equal(result.authorizationGranted, false);
    assert.equal(result.cases[0].sourceRequired, true);
    assert.equal(result.cases[0].outcome, expected);
    if (expected === "EXCEPTION") assert.deepEqual(result.cases[0].reasonCodes, ["SOURCE_DIFFERS"]);
    assert.throws(() => space.check(file([xrp])), /INSTRUCTION_DIFFERS/);
    assert.throws(() => space.check(instructions === input ? other : input), /INSTRUCTION_DIFFERS/);
  }
  assert.throws(() => readInstructions({schema:SOURCE_SCHEMA,cases:[xrp]}));
  assert.throws(() => readInstructions({schema:SOURCE_SCHEMA,cases:[{...xrp,source:null}]}));
  assert.equal(decide(input.cases[0], {paymentDestination:xrp.destination}, false).outcome,"UNKNOWN");
});

test("pilot rejects unlisted endpoints before fetching or writing", async t => {
  const space = workspace(t);
  let calls = 0;
  const servers = [PROVIDERS.ripple[0], {name:"Ripple", url:"https://example.invalid/"}];
  await assert.rejects(buildDelivery(space.folder, file([xrp]), space.keys.privateKey,
    {servers, fetchFn:async () => { calls++; }}), /INVALID_PROVIDER_PROFILE/);
  assert.equal(calls, 0);
  assert.deepEqual(readdirSync(space.root), []);
});

test("unknown deliveries still require a signed provider profile", async t => {
  for (const pair of [null, ["Ripple","Ripple"], ["InFTF","Other"]]) {
    const space = workspace(t);
    const input = file([absent]);
    const built = await buildDelivery(space.folder, input, space.keys.privateKey,
      {...options, servers:PROVIDERS.standard, fetchFn:async () => new Response("", {status:503})});
    assert.equal(built.totals.UNKNOWN, 1);
    resign(space, (_, m) => { m.providers = pair; });
    assert.throws(() => space.check(input), /PROVIDERS_DIFFER/);
  }
});

test("history checks verify every folder and flag reuse across different references", async t => {
  const {verifyDeliveryHistory} = await import("./pilot-verify.mjs");
  const {keys, root} = workspace(t);
  const entries = [];
  for (const [index, item] of [xrp, token, {...xrp, reference:"ANOTHER-CASE"}].entries()) {
    const folder = join(root, String(index)), instructions = file([item]);
    await buildDelivery(folder, instructions, keys.privateKey, options);
    entries.push({folder, instructions});
  }
  const check = list => verifyDeliveryHistory(list, pem(keys.publicKey), fingerprint(keys.publicKey));
  assert.throws(() => check(entries.slice(0,1)), /HISTORY_REQUIRED/);
  assert.equal(check(entries.slice(0,2)).status, "NO_REPEAT_IN_SUPPLIED_HISTORY");
  assert.deepEqual(check(entries), {status:"EXCEPTION", repeatedHashes:[xrp.hash], authorizationGranted:false});
  writeFileSync(join(entries[2].folder, "manifest.sig"), "invalid");
  assert.throws(() => check(entries), /SIGNATURE_INVALID/);
});


test("private registry survives process restart and rolls back a mixed replay", async t => {
  const {spawnSync} = await import("node:child_process");
  const {fileURLToPath} = await import("node:url");
  const {SOURCE_SCHEMA} = await import("./pilot-verify.mjs");
  const {root, keys} = workspace(t);
  const db = join(root, "claims.db"), key = join(root, "public.pem");
  writeFileSync(key, pem(keys.publicKey));
  function call(ok, ...args) {
    const child = spawnSync(process.execPath, ["--no-warnings",
      fileURLToPath(new URL("./pilot-register.mjs", import.meta.url)), ...args], {encoding:"utf8"});
    assert.equal(child.status, ok ? 0 : 1, child.stderr);
    const result = JSON.parse(ok ? child.stdout : child.stderr);
    assert.equal(result.authorizationGranted, false);
    return result;
  }
  const {id} = call(true, "init", db);
  call(false, "init", db);
  const a = {...xrp, source:"r4D1JmzMJLqe4oXk4LhukfAQN8f2fcSDhv"};
  const b = {...token, source:"rpYsu1HffY4odooKh5JVzqNAUhtz4jS4S2"};
  async function prepare(name, cases) {
    const folder = join(root, name), input = {schema:SOURCE_SCHEMA, cases};
    await buildDelivery(folder, input, keys.privateKey, options);
    writeFileSync(folder+".json", JSON.stringify(input));
    return [folder, folder+".json", key, fingerprint(keys.publicKey)];
  }
  const first = await prepare("first", [a]);
  assert.equal(call(false, "record", db, "wrong", ...first).reason, "REGISTRY_MISMATCH");
  assert.equal(call(false, "check", db, id, ...first).reason, "CLAIM_MISSING");
  const {execFile} = await import("node:child_process");
  const invoke = () => new Promise((resolve, reject) => {
    execFile(process.execPath, ["--no-warnings", fileURLToPath(new URL("./pilot-register.mjs", import.meta.url)),
      "record", db, id, ...first], (err, stdout, stderr) => {
      try {
        const result = JSON.parse(err ? stderr : stdout);
        assert.equal(result.authorizationGranted, false);
        resolve(result.reason ?? result.status);
      } catch (error) { reject(error); }
    });
  });
  assert.deepEqual((await Promise.all([invoke(), invoke()])).sort(), ["PAYMENT_ALREADY_RECORDED", "RECORDED"]);
  assert.equal(call(true, "check", db, id, ...first).status, "CLAIMS_CONFIRMED");
  const other = await prepare("other", [{...a, reference:"OTHER"}]);
  assert.equal(call(false, "check", db, id, ...other).reason, "CLAIM_CONFLICT");
  assert.equal(call(false, "record", db, id, ...first).reason, "PAYMENT_ALREADY_RECORDED");
  const mixed = await prepare("mixed", [b, {...a, reference:"NEW-REF"}]);
  assert.equal(call(false, "record", db, id, ...mixed).reason, "PAYMENT_ALREADY_RECORDED");
  assert.equal(call(false, "check", db, id, ...mixed).reason, "CLAIM_MISSING");
  assert.equal(call(true, "record", db, id, ...await prepare("second", [b])).count, 1);
  const bad = await prepare("bad", [{...a, source:a.destination}]);
  assert.equal(call(false, "record", db, id, ...bad).reason, "REVIEW_REQUIRED");
  const missing = await prepare("missing", [{...a, hash:"A".repeat(64)}]);
  assert.equal(call(false, "record", db, id, ...missing).reason, "REVIEW_REQUIRED");
  rmSync(db);
  assert.equal(call(false, "record", db, id, ...first).reason, "ENOENT");
});


test("shared claims fail closed without confirmed rows", async t => {
  const {recordShared} = await import("./pilot-shared.mjs");
  const {SOURCE_SCHEMA} = await import("./pilot-verify.mjs");
  const {folder, keys} = workspace(t);
  const instructions = {schema:SOURCE_SCHEMA, cases:[{...xrp, source:"r4D1JmzMJLqe4oXk4LhukfAQN8f2fcSDhv"}]};
  await buildDelivery(folder, instructions, keys.privateKey, options);
  const trust = {institution:"pilot_a", pem:pem(keys.publicKey), fingerprint:fingerprint(keys.publicKey)};
  const submit = query => recordShared({folder,instructions}, {...trust,pool:{query}});
  for (const query of [async () => ({command:"INSERT",rowCount:1,rows:new Array(1)}),
    async () => null, async () => {throw Error("offline");},
    async () => ({command:"INSERT",rowCount:1,rows:[{institution:"pilot_b"}]})]) {
    assert.equal((await submit(query)).status, "HOLD");
  }
  const duplicate={code:"23505",schema:"pilot_review",table:"claims",constraint:"claims_pkey"};
  for (const [patch,reason] of [
    [{},"PAYMENT_ALREADY_RECORDED"],
    [{schema:"other"},"CLAIMS_UNCONFIRMED"],
    [{table:"audit"},"CLAIMS_UNCONFIRMED"],
    [{constraint:"reviewed_payment_once"},"CLAIMS_UNCONFIRMED"],
    [{constraint:undefined},"CLAIMS_UNCONFIRMED"],
    [{code:"40001"},"CLAIMS_UNCONFIRMED"],
  ]) {
    const conflict=await submit(async()=>{throw Object.assign(Error("conflict"),duplicate,patch);});
    assert.deepEqual(conflict,{status:"HOLD",reason,authorizationGranted:false});
  }
  const result = await submit(async (_, [[hash], delivery, key_id, institution]) =>
    ({command:"INSERT",rowCount:1,rows:[{hash,delivery,key_id,institution}]}));
  assert.deepEqual(result, {status:"RECORDED",count:1,authorizationGranted:false});
});

function scratchPool(t, pg, user) {
  const host = process.env.NOSHASHI_CLAIMS_SOCKET ?? "127.0.0.1";
  assert.ok(host === "127.0.0.1" || /^\/tmp\/pilot-claims\.[a-zA-Z0-9]{8}$/.test(host));
  const pool = new pg.Pool({host, port:56439, user, database:"postgres", max:1});
  t.after(() => pool.end());
  return pool;
}

test("two independent writers and isolated institutions in scratch Postgres", {
  skip:process.env.NOSHASHI_SCRATCH_CLAIMS !== "1"
}, async t => {
  const {default:pg} = await import("pg");
  const {recordShared} = await import("./pilot-shared.mjs");
  const {SOURCE_SCHEMA} = await import("./pilot-verify.mjs");
  const {root, keys} = workspace(t);
  const connect = user => {
    return scratchPool(t, pg, user);
  };
  const a = connect("pilot_a"), other = connect("pilot_a"), b = connect("pilot_b");
  const submit = (pool, institution, entry) => recordShared(entry, {pool, institution,
    pem:pem(keys.publicKey), fingerprint:fingerprint(keys.publicKey)});
  const first = {...xrp, source:"r4D1JmzMJLqe4oXk4LhukfAQN8f2fcSDhv"};
  const second = {...token, source:"rpYsu1HffY4odooKh5JVzqNAUhtz4jS4S2"};
  async function prepare(name, cases) {
    const folder = join(root,name), instructions = {schema:SOURCE_SCHEMA,cases};
    await buildDelivery(folder, instructions, keys.privateKey, options);
    return {folder,instructions};
  }
  const one = await prepare("one", [second]);
  const contenders = [one, await prepare("retry", [second])];
  const deliveries = contenders.map(entry => JSON.parse(readFileSync(join(entry.folder,"manifest.json"))).deliveryId);
  assert.notEqual(deliveries[0], deliveries[1]);
  const race = await Promise.all([a,other].map((pool,i) => submit(pool,"pilot_a",contenders[i])));
  assert.deepEqual(race.map(r => r.reason ?? r.status).sort(), ["PAYMENT_ALREADY_RECORDED","RECORDED"]);
  const mixed = await prepare("mixed", [first,second]);
  assert.equal((await submit(a,"pilot_a",mixed)).reason,"PAYMENT_ALREADY_RECORDED");
  const winner = race.findIndex(result => result.status === "RECORDED");
  assert.deepEqual((await a.query("SELECT hash, delivery FROM pilot_review.claims")).rows,
    [{hash:second.hash, delivery:deliveries[winner]}]);
  assert.equal((await submit(b,"pilot_a",one)).status,"HOLD");
  assert.equal((await b.query("SELECT * FROM pilot_review.claims")).rowCount,0);
  assert.equal((await submit(b,"pilot_b",one)).status,"RECORDED");
  await assert.rejects(b.query("DELETE FROM pilot_review.claims WHERE false"), {code:"42501"});
});

test("case review binds a second-factor reviewer and signed case to the shared claim", async t => {
  const {recordReviewedPayment} = await import("./pilot-shared.mjs");
  const {SOURCE_SCHEMA} = await import("./pilot-verify.mjs");
  const {canonicalEvidence, signAttestation, attestEvidenceReceipt} = await import("../supabase/functions/_shared/evidence-receipt.mjs");
  const {folder,keys} = workspace(t);
  const source = "r4D1JmzMJLqe4oXk4LhukfAQN8f2fcSDhv";
  const instructions = {schema:SOURCE_SCHEMA,cases:[{...xrp,source}]};
  await buildDelivery(folder,instructions,keys.privateKey,options);
  const {receipt} = JSON.parse(readFileSync(join(folder,"cases","0001.json")));
  const evidence = generateKeyPairSync("ed25519"), instruction = generateKeyPairSync("ed25519");
  const actor = "11111111-1111-4111-8111-111111111111", id = "22222222-2222-4222-8222-222222222222";
  const org = "33333333-3333-4333-8333-333333333333", digest = "D".repeat(64);
  const proof = caseId => signAttestation("noshashi.case-payment-instruction.research.v2",
    sha256(canonicalEvidence({source,caseId,organizationId:org,policyReceiptDigest:digest,
      network:"xrpl-mainnet",transactionHash:xrp.hash,destination:xrp.destination,
      destinationTag:xrp.destinationTag,asset:null,value:xrp.value})), instruction.privateKey);
  const payment = {transactionHash:xrp.hash,receipt,attestation:attestEvidenceReceipt(receipt,evidence.privateKey),
    instructionAttestation:proof(xrp.reference)};
  const row = {id,organization_id:org,case_id:xrp.reference,receipt_digest:digest,
    subject:xrp.destination,evidence:{xrplPayment:payment}};
  let writes = 0, level = "aal2", visible = true;
  const asCaller = {auth:{getUser:async()=>({data:{user:{id:actor}}}),
    mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:level}})}},
    schema:name=>({rpc:async(fn,args)=>{
      assert.equal(name,"public");
      assert.equal(fn,"pilot_review_case");
      assert.deepEqual(args,{exception_id:id});
      return {data:visible?row:null};
    }})};
  const grant = {actor,organizationId:org,exceptionId:id,canRecord:true,
    requester:"44444444-4444-4444-8444-444444444444",institution:"pilot_a",
    pem:pem(keys.publicKey),fingerprint:fingerprint(keys.publicKey),
    evidencePem:pem(evidence.publicKey),instructionPem:pem(instruction.publicKey),
    loadDelivery:async()=>({folder,instructions}),
    pool:{query:async (_,[hash,delivery,key_id,institution])=>{
      writes++;
      return {command:"SELECT",rowCount:1,rows:[{hash,delivery,key_id,institution,
        organization_id:org,reviewer_id:actor,exception_id:id,evidence_digest:receipt.evidenceDigest}]};
    }}};
  const submit = patch => recordReviewedPayment(id,{asCaller,resolveReviewer:async()=>({...grant,...patch})});
  for (const requester of [undefined, null, actor, org]) {
    row.requested_by = requester;
    assert.equal((await submit()).reason,"REVIEW_UNVERIFIED");
  }
  row.requested_by = grant.requester;
  // The Auth client and PostgREST can each hold a valid but different session.
  for (const reviewer of [undefined,null,id]) {
    row.reviewer_id=reviewer;
    assert.equal((await submit()).reason,"REVIEW_UNVERIFIED");
    assert.equal(writes,0);
  }
  row.reviewer_id=actor;
  let readsBeforeSwitch=0;
  const switched=await recordReviewedPayment(id,{
    asCaller:{...asCaller,schema:()=>({rpc:async()=>({
      data:{...row,reviewer_id:++readsBeforeSwitch===1?actor:id}
    })})},resolveReviewer:async()=>grant
  });
  assert.equal(readsBeforeSwitch,2);
  assert.equal(switched.reason,"REVIEW_UNVERIFIED");
  assert.equal(writes,0);
  level="aal1"; assert.equal((await submit()).status,"HOLD"); level="aal2";
  visible=false; assert.equal((await submit()).status,"HOLD"); visible=true;
  for (const patch of [{actor:id},{requester:actor},{canRecord:false},{organizationId:id},
      {exceptionId:org},{instructionPem:grant.evidencePem}])
    assert.equal((await submit(patch)).status,"HOLD");
  // Legacy cases may have a receipt but no independently signed sender instruction.
  const legacy = structuredClone(payment.receipt.evidence);
  delete legacy.paymentSource;
  const {createEvidenceReceipt} = await import("./evidence-receipt.mjs");
  const oldReceipt = createEvidenceReceipt(legacy);
  const oldPayment = {...payment,receipt:oldReceipt,
    attestation:attestEvidenceReceipt(oldReceipt,evidence.privateKey)};
  for (const [caseId,attachment] of [
    [null,payment],
    [xrp.reference,{...payment,instructionAttestation:undefined}],
    [xrp.reference,oldPayment],
    [null,{...oldPayment,instructionAttestation:undefined}],
  ]) {
    row.case_id=caseId;
    row.evidence.xrplPayment=attachment;
    assert.equal((await submit()).reason,"REVIEW_UNVERIFIED");
    assert.equal(writes,0);
  }
  row.evidence.xrplPayment=payment;
  row.case_id="OTHER"; payment.instructionAttestation=proof("OTHER");
  assert.equal((await submit()).reason,"CASE_MISMATCH");
  row.case_id=xrp.reference;
  assert.equal((await submit()).status,"HOLD");
  assert.equal(writes,0);
  payment.instructionAttestation=proof(xrp.reference);
  for (const change of [()=>{visible=false},()=>{level="aal1"},()=>{row.receipt_digest="A".repeat(64)}]) {
    const result = await submit({loadDelivery:async()=>{change();return {folder,instructions}}});
    assert.equal(result.reason,"REVIEW_UNVERIFIED");
    assert.equal(writes,0);
    visible=true; level="aal2"; row.receipt_digest=digest;
  }
  // The host can withdraw permission without changing the session or case.
  for (const patch of [{canRecord:false},{actor:id},{organizationId:actor},{exceptionId:org},
      {requester:actor},{institution:"other"},{pool:{}},{fingerprint:"changed"},
      {pem:grant.instructionPem},{instructionPem:grant.evidencePem},{evidencePem:grant.pem},
      null,"unavailable"]) {
    let calls=0;
    const result=await recordReviewedPayment(id,{asCaller,resolveReviewer:async()=>{
      if (++calls===1) return grant;
      if (patch==="unavailable") throw Error("resolver offline");
      return patch && {...grant,...patch};
    }});
    assert.equal(result.reason,"REVIEW_UNVERIFIED");
    assert.equal(calls,2);
    assert.equal(writes,0);
  }
  const reused={...grant,loadDelivery:async()=>{
    reused.canRecord=false;
    return grant.loadDelivery();
  }};
  assert.equal((await recordReviewedPayment(id,{asCaller,resolveReviewer:async()=>reused})).reason,
    "REVIEW_UNVERIFIED");
  assert.equal(writes,0);
  // An adapter may reuse the RPC response while reviewer permissions resolve.
  // A transiently valid instruction must never stand in for the original case.
  const valid = payment.instructionAttestation;
  const wrongCase = proof("OTHER");
  payment.instructionAttestation = wrongCase;
  let loads = 0;
  const swapped = await recordReviewedPayment(id,{asCaller,resolveReviewer:async()=>{
    payment.instructionAttestation = valid;
    return {...grant,loadDelivery:async()=>{
      loads++;
      payment.instructionAttestation = wrongCase;
      return grant.loadDelivery();
    }};
  }});
  payment.instructionAttestation = valid;
  assert.equal(swapped.reason,"REVIEW_UNVERIFIED");
  assert.equal(loads,0);
  assert.equal(writes,0);
  for (const constraint of ["claims_pkey","reviewed_payment_once","unrelated_unique",undefined]) {
    const result=await submit({pool:{query:async()=>{
      throw Object.assign(Error("conflict"),{code:"23505",schema:"pilot_review",table:"claims",constraint});
    }}});
    const known=["claims_pkey","reviewed_payment_once"].includes(constraint);
    assert.deepEqual(result,{status:"HOLD",authorizationGranted:false,
      reason:known?"PAYMENT_ALREADY_RECORDED":"CLAIMS_UNCONFIRMED"});
  }
  const sparse = await submit({pool:{query:async()=>({command:"SELECT",rowCount:1,rows:new Array(1)})}});
  assert.equal(sparse.reason,"CLAIMS_UNCONFIRMED");
  const fields = {organization_id:id,reviewer_id:org,exception_id:actor,evidence_digest:"0".repeat(64)};
  for (const [field, mismatch] of Object.entries(fields)) {
    for (const value of [undefined,mismatch]) {
      const wrong = await submit({pool:{query:async(...args)=>{
        const result = await grant.pool.query(...args);
        result.rows[0][field] = value;
        return result;
      }}});
      assert.equal(wrong.reason,"CLAIMS_UNCONFIRMED");
    }
  }
  assert.equal(writes,8);
  assert.deepEqual(await submit(),{status:"RECORDED",count:1,authorizationGranted:false});
  assert.equal(writes,9);
  if (process.env.NOSHASHI_LOCAL_MFA === "1") {
    const {GoTrueClient} = await import("@supabase/auth-js");
    const {PostgrestClient} = await import("@supabase/postgrest-js");
    const {TOTP, Secret} = await import("otpauth");
    const {default:pg} = await import("pg");
    const auth = new GoTrueClient({url:"http://127.0.0.1:59998",persistSession:false,
      detectSessionInUrl:false,autoRefreshToken:false});
    const signup = await auth.signUp({email:"reviewer@example.invalid",password:crypto.randomUUID()});
    assert.ifError(signup.error);
    const reviewer = signup.data.user.id;
    const db = {host:"127.0.0.1",port:56439,database:"postgres"};
    const pool = new pg.Pool({...db,user:"pilot_a"});
    const owner = new pg.Pool({...db,user:"agent"});
    t.after(async()=>{await pool.end();await owner.end()});
    await owner.query("insert into noshashi.policy_exceptions values ($1,$2,$3,$4,$5,$6,$7)",
      [id,org,row.requested_by,row.case_id,digest,row.subject,row.evidence]);
    await assert.rejects(pool.query("insert into pilot_review.claims default values"),{code:"42501"});
    const legacy = await owner.query(`select
      has_table_privilege('pilot_recorder','pilot_review.claims','select') as can_read,
      has_any_column_privilege('pilot_recorder','pilot_review.claims','insert') as can_insert`);
    assert.deepEqual(legacy.rows,[{can_read:false,can_insert:false}]);
    await owner.query("insert into pilot_review.bindings values ('pilot_a',$1)",[org]);
    const membership = role => owner.query(
      "insert into noshashi.organization_members values ($1,$2,$3) on conflict (organization_id,account_id) do update set role=excluded.role",
      [org,reviewer,role]);
    await membership("compliance");
    // Probe RLS independently of the function's explicit tenant joins.
    const probe = await owner.connect();
    try {
      await probe.query("begin");
      await probe.query("insert into pilot_review.bindings values (session_user,$1)",[actor]);
      await probe.query("insert into noshashi.organization_members values ($1,$2,'compliance'),($1,$3,'viewer')",[actor,reviewer,id]);
      await probe.query("insert into noshashi.policy_exceptions(id,organization_id) values ($1,$2)",[actor,actor]);
      await probe.query("set local role pilot_review_writer");
      assert.deepEqual((await probe.query("select id from noshashi.policy_exceptions for share")).rows,[{id:actor}]);
      assert.deepEqual((await probe.query("select organization_id,role from noshashi.organization_members for share")).rows,
        [{organization_id:actor,role:"compliance"}]);
      await assert.rejects(probe.query("update noshashi.organization_members set account_id=account_id"),{code:"42501"});
    } finally {
      await probe.query("rollback");
      probe.release();
    }
    let grants = 0;
    let reads = 0;
    const check = async (loadDelivery=grant.loadDelivery, writer=pool, institution=grant.institution) => {
      const token = (await auth.getSession()).data.session.access_token;
      const rest = new PostgrestClient("http://127.0.0.1:59997",{headers:{Authorization:"Bearer "+token}});
      return recordReviewedPayment(id,{asCaller:{auth,schema:name=>{reads++;return rest.schema(name)}},
        resolveReviewer:async({organizationId})=>{
          grants++;
          return {...grant,loadDelivery,institution,actor:reviewer,pool:writer,canRecord:organizationId === org};
        }});
    };
    assert.equal((await check()).reason,"REVIEW_UNVERIFIED");
    assert.equal(reads,0);
    const enrolled = await auth.mfa.enroll({factorType:"totp"});
    assert.ifError(enrolled.error);
    const totp = new TOTP({secret:Secret.fromBase32(enrolled.data.totp.secret)});
    const verified = await auth.mfa.challengeAndVerify({factorId:enrolled.data.id,code:totp.generate()});
    assert.ifError(verified.error);
    assert.equal((await auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel,"aal2");
    await owner.query("update noshashi.organization_members set organization_id=$1 where account_id=$2",[actor,reviewer]);
    assert.equal((await check()).reason,"REVIEW_UNVERIFIED");
    assert.equal(reads,1);
    assert.equal(grants,0);
    await membership("viewer");
    assert.equal((await check()).reason,"REVIEW_UNVERIFIED");
    assert.equal(grants,0);
    await membership("compliance");
    const revoked = await check(async()=>{
      await membership("viewer");
      return grant.loadDelivery();
    });
    assert.equal(revoked.reason,"REVIEW_UNVERIFIED");
    await membership("compliance");
    const duringWrite = async change => check(grant.loadDelivery,{query:async(...args)=>{
      await change();
      return pool.query(...args);
    }});
    assert.equal((await duringWrite(()=>membership("viewer"))).reason,"REVIEW_UNVERIFIED");
    await membership("compliance");
    assert.equal((await duringWrite(()=>owner.query("update noshashi.policy_exceptions set case_id='changed'"))).reason,"REVIEW_UNVERIFIED");
    await owner.query("update noshashi.policy_exceptions set case_id=$1",[row.case_id]);
    assert.equal((await duringWrite(()=>owner.query("update pilot_review.bindings set organization_id=$1",[actor]))).reason,"REVIEW_UNVERIFIED");
    await owner.query("update pilot_review.bindings set organization_id=$1",[org]);
    assert.equal((await owner.query("select hash from pilot_review.claims")).rowCount,0);
    await membership("compliance");
    // The database also checks the reader identity against the writer argument.
    const beforeChangedReader=grants;
    const changedReader=await check(grant.loadDelivery,{query:async(sql,args)=>{
      const values=[...args];
      values[5]={...values[5],reviewer_id:id};
      return pool.query(sql,values);
    }});
    assert.equal(changedReader.reason,"REVIEW_UNVERIFIED");
    assert.equal(grants-beforeChangedReader,2);
    assert.equal((await owner.query("select hash from pilot_review.claims")).rowCount,0);
    // A competing revocation cannot commit while a successful statement holds its locks.
    const client = await pool.connect();
    const competitor = await owner.connect();
    try {
      await client.query("begin");
      await competitor.query("begin");
      await competitor.query("set local lock_timeout='200ms'");
      assert.equal((await check(grant.loadDelivery,client)).status,"RECORDED");
      await assert.rejects(competitor.query(
        "update noshashi.organization_members set role='viewer' where organization_id=$1 and account_id=$2",
        [org,reviewer]),{code:"55P03"});
    } finally {
      await competitor.query("rollback");
      await client.query("rollback");
      competitor.release();
      client.release();
    }
    assert.deepEqual(await check(),{status:"RECORDED",count:1,authorizationGranted:false});
    assert.equal((await check()).reason,"PAYMENT_ALREADY_RECORDED");
    // Credentials may rotate while an institution retains its payment history.
    await owner.query("create role pilot_next login in role pilot_review_host");
    const replacement = new pg.Pool({...db,user:"pilot_next"});
    t.after(()=>replacement.end());
    await owner.query("update pilot_review.bindings set login='pilot_next' where organization_id=$1",[org]);
    assert.equal((await check()).reason,"REVIEW_UNVERIFIED");
    const replay = await check(grant.loadDelivery,replacement,"pilot_next");
    assert.equal(replay.status,"HOLD");
    assert.equal(replay.reason,"PAYMENT_ALREADY_RECORDED");
    assert.deepEqual((await owner.query("select organization_id,institution,reviewer_id,exception_id,evidence_digest from pilot_review.claims")).rows,
      [{organization_id:org,institution:"pilot_a",reviewer_id:reviewer,exception_id:id,evidence_digest:receipt.evidenceDigest}]);
    await membership("viewer");
    assert.equal((await check()).reason,"REVIEW_UNVERIFIED");
    await owner.query("delete from noshashi.organization_members where organization_id=$1",[org]);
    assert.equal((await check()).reason,"REVIEW_UNVERIFIED");
    assert.equal(grants,19);
    console.log("MFA reviewed payment checks passed");
  }
  if (process.env.NOSHASHI_SCRATCH_CLAIMS === "1") {
    const {default:pg} = await import("pg");
    const pool = scratchPool(t, pg, "pilot_a");
    const claims = async () => (await pool.query("SELECT * FROM pilot_review.claims ORDER BY hash")).rows;
    const before = await claims();
    assert.ok(!before.some(c => c.hash === xrp.hash));
    assert.equal((await submit({pool, requester:actor})).status,"HOLD");
    // A plain claims database has no reviewed writer. Never fall back to direct insert.
    const errors = [];
    const observed = {query: async (...args) => {
      try { return await pool.query(...args); }
      catch (error) { errors.push(error.code); throw error; }
    }};
    assert.deepEqual(await submit({pool:observed}),
      {status:"HOLD", reason:"CLAIMS_UNCONFIRMED", authorizationGranted:false});
    assert.deepEqual(errors, ["42883"]); // Undefined function, not a connection failure.
    assert.deepEqual(await claims(), before);
  }

});

const outsideIssuedRange = ["0."+"0".repeat(81)+"1","1"+"0".repeat(96),"1.0000000000000001"];
const validIssuedValues = ["0."+"0".repeat(80)+"1","9".repeat(16)+"0".repeat(80),"12345678901234560000"];

test("pilot instructions require exactly representable issued values",()=>{
  for (const value of validIssuedValues) readInstructions(file([{...token,value}]));
  for (const value of outsideIssuedRange)
    assert.throws(()=>readInstructions(file([{...token,value}])),/value/);
});

test("genuine signatures cannot establish unrepresentable issued deliveries",async t=>{
  const {createEvidenceReceipt,attestEvidenceReceipt} = await import("./evidence-receipt.mjs");
  const {verifiedCasePayment} = await import("../supabase/functions/_shared/verified-case-payment.mjs");
  const space=workspace(t);
  await buildDelivery(space.folder,file([token]),space.keys.privateKey,options);
  const {receipt:{evidence}}=JSON.parse(readFileSync(join(space.folder,"cases","0001.json")));
  for (const value of [...validIssuedValues,...outsideIssuedRange]) {
    const receipt=createEvidenceReceipt({...evidence,deliveredAmount:{unit:"issued",value}});
    const attachment={transactionHash:token.hash,receipt,
      attestation:attestEvidenceReceipt(receipt,space.keys.privateKey)};
    const valid=validIssuedValues.includes(value);
    assert.equal(Boolean(verifiedCasePayment(attachment,token.destination,pem(space.keys.publicKey))),valid,value);
    resign(space,(row,manifest)=>{
      row.receipt=receipt;
      row.outcome=manifest.cases[0].outcome="EXCEPTION";
      row.reasonCodes=["AMOUNT_DIFFERS"];
    });
    if (valid) assert.equal(space.check(file([token])).cases[0].outcome,"EXCEPTION");
    else assert.throws(()=>space.check(file([token])),/INVALID_RECEIPT/);
  }
});

test("XRP instructions stop at the exact drop ceiling",()=>{
  for(const value of ["1","99999999999999999","100000000000000000"])
    readInstructions(file([{...xrp,value}]));
  for(const value of ["100000000000000001","123456789012345678","0","01","1e17",100000000000000000])
    assert.throws(()=>readInstructions(file([{...xrp,value}])),/value/);
});

test("signed XRP evidence and institutional comparisons enforce the same drop ceiling",async t=>{
  const {createEvidenceReceipt,attestEvidenceReceipt} = await import("./evidence-receipt.mjs");
  const {verifiedCasePayment} = await import("../supabase/functions/_shared/verified-case-payment.mjs");
  const {matchesDelivery} = await import("./institutional-case-review.mjs");
  const space=workspace(t);
  await buildDelivery(space.folder,file([xrp]),space.keys.privateKey,options);
  const {receipt:{evidence}}=JSON.parse(readFileSync(join(space.folder,"cases","0001.json")));
  const approved={destination:xrp.destination,destinationTagRequired:false};
  for(const [value,valid] of [["99999999999999999",true],["100000000000000000",true],["100000000000000001",false]]){
    const tx={...evidence,deliveredAmount:{unit:"drops",value}};
    const receipt=createEvidenceReceipt(tx);
    const attachment={transactionHash:xrp.hash,receipt,
      attestation:attestEvidenceReceipt(receipt,space.keys.privateKey)};
    assert.equal(matchesDelivery({asset:null,value,destinationTag:xrp.destinationTag},tx,approved,approved),valid);
    assert.equal(Boolean(verifiedCasePayment(attachment,xrp.destination,pem(space.keys.publicKey))),valid);
    resign(space,(row,manifest)=>{
      row.receipt=receipt;
      row.outcome=manifest.cases[0].outcome="EXCEPTION";
      row.reasonCodes=["AMOUNT_DIFFERS"];
    });
    if(valid) assert.equal(space.check(file([xrp])).cases[0].outcome,"EXCEPTION");
    else assert.throws(()=>space.check(file([xrp])),/INVALID_RECEIPT/);
  }
});

test("a pending batch cannot be switched to a matching issuer", async t => {
  const space = workspace(t);
  const original = file([{...token, asset:{...token.asset, issuer:xrp.destination}}]);
  const request = structuredClone(original);
  const pending = buildDelivery(space.folder, request, space.keys.privateKey, options);
  request.cases[0].asset.issuer = token.asset.issuer;
  const result = await pending;
  assert.equal(result.cases.length, 1);
  assert.equal(result.cases[0].outcome, "EXCEPTION");
  assert.deepEqual(result.cases[0].reasonCodes, ["ASSET_DIFFERS"]);
  assert.equal(space.check(original).status, "DELIVERY_VERIFIED");
  assert.throws(() => space.check(file([token])), /INSTRUCTION_DIFFERS/);
});

test("later edits cannot extend the signed batch after validation", async t => {
  const space = workspace(t);
  const request = file([xrp]);
  const pending = buildDelivery(space.folder, request, space.keys.privateKey, options);
  request.cases.push(token);
  assert.equal((await pending).cases.length, 1);
  assert.equal(space.check(file([xrp])).status, "DELIVERY_VERIFIED");
});

test("signed success with failure reasons cannot support a case payment", async t => {
  const {createEvidenceReceipt, attestEvidenceReceipt} = await import("./evidence-receipt.mjs");
  const {verifiedCasePayment} = await import("../supabase/functions/_shared/verified-case-payment.mjs");
  const space = workspace(t);
  await buildDelivery(space.folder, file([xrp]), space.keys.privateKey, options);
  const {receipt:{evidence}} = JSON.parse(readFileSync(join(space.folder,"cases","0001.json")));
  for (const reasonCodes of [["tecPATH_DRY"], null, ""]) {
    const receipt = createEvidenceReceipt({...evidence, reasonCodes});
    const attachment = {transactionHash:xrp.hash, receipt,
      attestation:attestEvidenceReceipt(receipt, space.keys.privateKey)};
    assert.equal(verifiedCasePayment(attachment, xrp.destination, pem(space.keys.publicKey)), null);
  }
});

test("offline verification rejects re-signed conflicting or nonfinal results", async t => {
  const {createEvidenceReceipt} = await import("./evidence-receipt.mjs");
  for (const [instruction, patch] of [
    [xrp, {reasonCodes:["tecPATH_DRY"]}],
    [failed, {reasonCodes:[]}],
    [failed, {resultCode:"terRETRY", reasonCodes:["terRETRY"]}],
  ]) {
    const space = workspace(t);
    await buildDelivery(space.folder, file([instruction]), space.keys.privateKey, options);
    resign(space, row => { row.receipt = createEvidenceReceipt({...row.receipt.evidence, ...patch}); });
    assert.throws(() => space.check(file([instruction])), /INVALID_RECEIPT/);
  }
});

test("a failed payment with delivery metadata stays unknown without a receipt", async t => {
  for (const field of ["delivered_amount", "DeliveredAmount"]) {
    const space = workspace(t);
    const fetchFn = async (url, init) => {
      const reply = await (await replay(url, init)).json();
      if (url === options.servers[0].url || field === "DeliveredAmount")
        reply.result.meta[field] = "10";
      return new Response(JSON.stringify(reply));
    };
    const input = file([failed]);
    const built = await buildDelivery(space.folder, input, space.keys.privateKey, {...options, fetchFn});
    assert.equal(built.cases[0].outcome, "UNKNOWN");
    assert.equal(built.cases[0].evidenceDigest, null);
    assert.deepEqual(space.check(input), built);
  }
});

test("re-signed failures reject delivery and malformed payment fields", async t => {
  const {createEvidenceReceipt} = await import("./evidence-receipt.mjs");
  const space = workspace(t), input = file([failed]);
  await buildDelivery(space.folder, input, space.keys.privateKey, options);
  const {receipt:{evidence}} = JSON.parse(readFileSync(join(space.folder,"cases","0001.json")));
  for (const patch of [
    {deliveredAmount:{unit:"drops", value:"10"}},
    {paymentDestination:null}, {paymentDestination:""}, {paymentDestinationTag:4294967296},
    {paymentSource:"invalid"},
  ]) {
    resign(space, row => { row.receipt = createEvidenceReceipt({...evidence, ...patch}); });
    assert.throws(() => space.check(input), /INVALID_RECEIPT/);
  }
});

test("provider diagnostics must support each corroborated control even after signing", async t => {
  const {attestControlEvidence, verifyControlEvidenceAttestation} = await import("./evidence-receipt.mjs");
  const space = workspace(t), input = file([token]);
  await buildDelivery(space.folder, input, space.keys.privateKey, options);
  const {receipt, controls} = JSON.parse(readFileSync(join(space.folder,"cases","0001.json")));
  const attest = value => attestControlEvidence(receipt, value, space.keys.privateKey);
  for (const subject of ["destination", "issuer", "trustLine"]) {
    for (const patch of [{reasonCodes:["DISAGREEMENT"]}, {sourceCount:1}, {independentlyAuthenticated:true}]) {
      const conflict = structuredClone(controls);
      Object.assign(conflict.evidence[subject], patch);
      assert.throws(() => attest(conflict), /UNBOUND_CONTROL_EVIDENCE/);
      resign(space, row => { row.controls = conflict; });
      assert.throws(() => space.check(input), /INVALID_CONTROLS/);
    }
    const incomplete = structuredClone(controls);
    delete incomplete.evidence[subject].providerDiagnostics;
    assert.throws(() => attest(incomplete), /UNBOUND_CONTROL_EVIDENCE/);
    resign(space, row => { row.controls = incomplete; });
    assert.throws(() => space.check(input), /INVALID_CONTROLS/);
    const reordered = structuredClone(controls);
    reordered.evidence[subject].providerDiagnostics.reverse();
    assert.ok(verifyControlEvidenceAttestation(receipt, reordered, attest(reordered), space.keys.publicKey));
    for (const change of [
      rows => { rows[0].status = "UNKNOWN"; },
      rows => { rows[1].reasonCodes = ["PROVIDER_REQUEST_FAILED"]; },
      rows => { rows[1].provider = rows[0].provider; },
      rows => { rows[1].provider = "Other"; },
      rows => rows.pop(),
      rows => { rows[0] = null; },
    ]) {
      const altered = structuredClone(controls);
      change(altered.evidence[subject].providerDiagnostics);
      resign(space, row => { row.controls = altered; });
      assert.throws(() => attest(altered), /UNBOUND_CONTROL_EVIDENCE/);
      assert.throws(() => space.check(input), /INVALID_CONTROLS/);
    }
  }
});

test("matching providers with conflicting balance currency leave payment controls unknown",async t=>{
  const space=workspace(t), input=file([token]);
  const changed=new Set();
  const fetchFn=async(url,init)=>{
    const reply=await (await replay(url,init)).json();
    if(reply.result?.node?.LedgerEntryType==="RippleState"){
      reply.result.node.Balance.currency="EUR";
      changed.add(url);
    }
    return new Response(JSON.stringify(reply));
  };
  const built=await buildDelivery(space.folder,input,space.keys.privateKey,{...options,fetchFn});
  assert.deepEqual(changed,new Set(options.servers.map(server=>server.url)));
  assert.deepEqual([built.cases[0].outcome,built.cases[0].controlStatus],["MATCH","UNKNOWN"]);
  assert.equal(built.authorizationGranted,false);
  assert.deepEqual(space.check(input),built);
});

test("contradictory transaction metadata cannot support a payment receipt",async t=>{
  for(const both of [false,true]){
    const space=workspace(t),input=file([token]);
    const fetchFn=async(url,init)=>{
      const reply=await (await replay(url,init)).json();
      if(reply.result?.meta && (both || url===options.servers[0].url))
        reply.result.meta.validated=false;
      return new Response(JSON.stringify(reply));
    };
    const built=await buildDelivery(space.folder,input,space.keys.privateKey,{...options,fetchFn});
    const [row]=built.cases;
    assert.deepEqual([row.outcome,row.controlStatus,row.evidenceDigest],["UNKNOWN","UNKNOWN",null]);
    assert.equal(built.authorizationGranted,false);
    assert.deepEqual(space.check(input),built);
  }
});

test("a valid signature cannot excuse duplicate manifest or nested case fields", async t => {
  for (const editCase of [false,true]) {
    const space = workspace(t), input = file([token]);
    await buildDelivery(space.folder,input,space.keys.privateKey,options);
    const manifestPath = join(space.folder,"manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath));
    if (editCase) {
      const path = join(space.folder,"cases","0001.json");
      const changed = readFileSync(path,"utf8").replace('"issuerGlobalFreeze":',
        String.raw`"issuerGlobal\u0046reeze":null,"issuerGlobalFreeze":`);
      writeFileSync(path,changed);
      manifest.cases[0].sha256 = sha256(changed);
    }
    const bytes = Buffer.from(editCase ? JSON.stringify(manifest) :
      JSON.stringify(manifest).replace('"verdict":','"verdict":"GO","verdict":'));
    writeFileSync(manifestPath,bytes);
    writeFileSync(join(space.folder,"manifest.sig"),
      sign(null,signedBytes(bytes),space.keys.privateKey).toString("base64url")+"\n");
    assert.throws(()=>space.check(input),/DUPLICATE_JSON_FIELD/);
  }
});

test("pilot JSON checks decoded keys within each object and rejects invalid UTF-8", async()=>{
  const {parsePilotJson} = await import("./pilot-verify.mjs");
  const valid = [{value:'"}:{"value":',child:{value:1}},{value:2}];
  assert.deepEqual(parsePilotJson(Buffer.from(JSON.stringify(valid))),valid);
  assert.throws(()=>parsePilotJson(Buffer.from('{"cases":[{"value":"1","val\\u0075e" : "2"}]}')),
    /DUPLICATE_JSON_FIELD/);
  assert.throws(()=>parsePilotJson(Buffer.from([34,255,34])),/INVALID_JSON_ENCODING/);
});

for (const method of ["tx","account_info","ledger_entry"]) {
  test("duplicate "+method+" fields cannot corroborate a signed delivery",async t=>{
    for (const both of [false,true]) {
      const space=workspace(t), input=file([token]), changed=new Set();
      const fetchFn=async(url,init)=>{
        const body=await (await replay(url,init)).text();
        if (JSON.parse(init.body).method!==method || (!both && url!==options.servers[0].url))
          return new Response(body);
        const edited=method==="tx"
          ? body.replace('"validated":true','"validated":false,"validated":true')
          : body.replace('"Flags":','"Fl\\u0061gs":4294967295,"Flags":');
        if (body!==edited) changed.add(url);
        return new Response(edited);
      };
      const built=await buildDelivery(space.folder,input,space.keys.privateKey,{...options,fetchFn});
      assert.equal(changed.size,both?2:1);
      const [row]=built.cases;
      assert.equal(row.outcome,method==="tx"?"UNKNOWN":"MATCH");
      assert.equal(row.evidenceDigest===null,method==="tx");
      assert.equal(row.controlStatus,"UNKNOWN");
      assert.equal(built.authorizationGranted,false);
      assert.deepEqual(space.check(input),built);
    }
  });
}

test("issued payment review binds all three provider pairs before optional signing",async t=>{
  const {reviewCaseWithLedgerControls}=await import("./case-ledger-controls.mjs");
  const {createEvidenceReceipt,verifyControlEvidenceAttestation}=await import("./evidence-receipt.mjs");
  const space=workspace(t);
  await buildDelivery(space.folder,file([token]),space.keys.privateKey,options);
  const {receipt,controls}=JSON.parse(readFileSync(join(space.folder,"cases","0001.json")));
  const input={hash:token.hash,...token.asset,current:{destination:token.destination}};
  const run=(observations,proof,attestationKey)=>reviewCaseWithLedgerControls(input,{
    review:async()=>({transaction:receipt.evidence,receipt:proof}),
    controls:async()=>observations,attestationKey
  });
  const reordered=structuredClone(controls);
  reordered.evidence.issuer.evidenceSources.reverse();
  reordered.evidence.trustLine.providerDiagnostics.reverse();
  const valid=await run(reordered,receipt,space.keys.privateKey);
  assert.ok(verifyControlEvidenceAttestation(receipt,reordered,valid.controlAttestation,space.keys.publicKey));
  assert.equal((await run(controls,receipt)).controls.status,"CORROBORATED");
  const refused=async(observations,proof)=>{
    for(const key of [undefined,space.keys.privateKey]){
      const result=await run(observations,proof,key);
      assert.equal(result.verdict,"HOLD");
      assert.equal(result.authorizationGranted,false);
      assert.equal(result.controls,null);
      assert.ok(!result.controlAttestation);
      assert.deepEqual(result.reasonCodes,["CONTROL_EVIDENCE_UNAVAILABLE"]);
    }
  };
  for(const subject of ["destination","issuer","trustLine"]){
    for(const edit of [row=>{row.evidenceSources[0]="Other";},
      row=>{row.providerDiagnostics[0].status="UNKNOWN";},
      row=>{row.ledgerIndex++;}]){
      const changed=structuredClone(controls);
      edit(changed.evidence[subject]);
      await refused(changed,receipt);
    }
  }
  const missing=structuredClone(controls);
  for(const row of Object.values(missing.evidence)) delete row.providerDiagnostics;
  await refused(missing,receipt);
  await refused(controls,null);
  await refused(controls,createEvidenceReceipt({...receipt.evidence,hash:"F".repeat(64)}));
  input.hash="E".repeat(64);
  await refused(controls,receipt);
});

test("pending case review isolates request, review and control records",async t=>{
  const {reviewCaseWithLedgerControls}=await import("./case-ledger-controls.mjs");
  const space=workspace(t);
  await buildDelivery(space.folder,file([token]),space.keys.privateKey,options);
  const {receipt,controls}=JSON.parse(readFileSync(join(space.folder,"cases","0001.json")));
  const input={hash:token.hash,...token.asset,current:{destination:token.destination}};
  const proof={transaction:receipt.evidence,receipt};
  const run=(request,review,lookup)=>reviewCaseWithLedgerControls(request,{
    review,controls:lookup,attestationKey:space.keys.privateKey
  });
  for(const field of ["issuer","destination","receipt","uncloneable"]){
    await t.test(field,async()=>{
      const request=structuredClone(input);
      const report=structuredClone(proof);
      if(field==="issuer") request.issuer=token.destination;
      if(field==="destination") request.current.destination=token.asset.issuer;
      if(field==="receipt") report.receipt=null;
      if(field==="uncloneable") request.current.extra=()=>{};
      let reviews=0,lookups=0;
      const result=await run(request,async submitted=>{
        reviews++;
        request.issuer=token.asset.issuer;
        submitted.current.destination=token.destination;
        return report;
      },async()=>{
        lookups++;
        report.receipt=receipt;
        return controls;
      });
      assert.equal(result.verdict,"HOLD");
      assert.equal(result.authorizationGranted,false);
      assert.ok(!result.controlAttestation);
      assert.equal(result.controls,null);
      assert.equal(reviews,field==="uncloneable"?0:1);
      assert.equal(lookups,field==="receipt"?1:0);
      assert.deepEqual(result.reasonCodes,[{
        issuer:"PAYMENT_ASSET_MISMATCH",destination:"PAYMENT_DESTINATION_MISMATCH",
        receipt:"CONTROL_EVIDENCE_UNAVAILABLE",uncloneable:"CASE_REVIEW_UNAVAILABLE"
      }[field]]);
    });
  }
  const trust={pool:{}};
  const missingClaim=await reviewCaseWithLedgerControls(input,{
    instructionTrust:trust,
    review:async()=>{
      delete trust.pool;
      return {...proof,instructionAuthenticated:true,paymentComparison:"MATCH"};
    },
    controls:async()=>controls
  });
  assert.deepEqual(missingClaim.reasonCodes,["INSTRUCTION_ATTESTATION_UNVERIFIED"]);
  assert.equal(missingClaim.controls,null);
  const result=await run(input,async()=>proof,async()=>controls);
  assert.ok(result.controlAttestation);
  controls.ledgerIndex++;
  proof.transaction.ledgerIndex++;
  assert.equal(result.controls.ledgerIndex,controls.ledgerIndex-1);
  assert.equal(result.caseReview.transaction.ledgerIndex,proof.transaction.ledgerIndex-1);
});

test("offline receipts reject malformed issued asset identities even when controls are unknown", async t => {
  const {createEvidenceReceipt}=await import("./evidence-receipt.mjs");
  const space=workspace(t), input=file([token]);
  await buildDelivery(space.folder,input,space.keys.privateKey,options);
  for (const issuer of ["not-an-account", null, [token.asset.issuer]]) {
    resign(space,(row,manifest)=>{
      const tx=row.receipt.evidence;
      row.receipt=createEvidenceReceipt({...tx,paymentAsset:{...tx.paymentAsset,issuer}});
      row.controlStatus="UNKNOWN";
      row.controls=null;
      row.outcome=manifest.cases[0].outcome="EXCEPTION";
      row.reasonCodes=["ASSET_DIFFERS"];
    });
    assert.throws(()=>space.check(input),/INVALID_RECEIPT/);
  }
});

test("offline summary distinguishes issuer requirements, line authorization and unknown evidence", async t => {
  const space=workspace(t), input=file([token,xrp,absent]);
  await buildDelivery(space.folder,input,space.keys.privateKey,options);
  for (const required of [true,false]) for (const authorized of [true,false]) {
    resign(space,({controls:c})=>{
      c.issuerRequireAuth=c.evidence.issuer.requireAuth=required;
      c.trustLineAuthorized=c.evidence.trustLine.trustLineAuthorized=authorized;
      c.issuerAuthorizationConditionMet=!required || authorized;
    });
    const report=space.check(input);
    assert.equal(report.authorizationGranted,false);
    const [issued,native,missing]=report.cases;
    assert.equal(issued.outcome,"MATCH");
    assert.equal(issued.trustLineAuthorized,authorized);
    assert.equal(issued.issuerAuthorizationConditionMet,!required || authorized);
    for (const item of [native,missing]) {
      assert.equal(item.trustLineAuthorized,null);
      assert.equal(item.issuerAuthorizationConditionMet,null);
    }
  }
  resign(space,row=>{row.controls=null;row.controlStatus="UNKNOWN";});
  const [unknown]=space.check(input).cases;
  assert.equal(unknown.trustLineAuthorized,null);
  assert.equal(unknown.issuerAuthorizationConditionMet,null);
});

test("missing transaction types cannot turn a payment into a non-payment exception",async t=>{
  const space=workspace(t), input=file([token]);
  const fetchFn=async(url,init)=>{
    const body=await (await replay(url,init)).json();
    delete body.result.tx_json.TransactionType;
    return Response.json(body);
  };
  await buildDelivery(space.folder,input,space.keys.privateKey,{...options,fetchFn});
  const [item]=space.check(input).cases;
  assert.equal(item.outcome,"UNKNOWN");
  assert.equal(item.controlStatus,"UNKNOWN");
  assert.equal(item.evidenceDigest,null);
  assert.deepEqual(item.reasonCodes,["LEDGER_EVIDENCE_UNAVAILABLE"]);
});
