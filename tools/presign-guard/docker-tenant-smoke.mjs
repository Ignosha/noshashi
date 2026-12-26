import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { accessDigest } from "./api-access.ts";

const image = process.argv[2];
assert.ok(image && !image.startsWith("-"), "Pass a locally built Protect image");
const fixtureEnv = "PROTECT_CONTAINER_TENANCY_FIXTURE";

const boot = `
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { startMonitorApi } from './tools/presign-guard/monitor-api.ts';
assert.equal(process.getuid(), 1000);
const scopedAccess = JSON.parse(process.env.${fixtureEnv});
const monitorConfig = '/data/monitor.json';
const apiConfig = '/data/api.json';
const evidenceKeyFile = '/data/evidence.key';
writeFileSync(evidenceKeyFile, randomBytes(32).toString('hex'), { mode: 0o600 });
writeFileSync(monitorConfig, JSON.stringify({ tenant: scopedAccess.institution, database: '/data/monitor.sqlite', networkId: 1,
  xrpl: ['https://one.invalid/', 'https://two.invalid/'], evidenceKeyId: 'synthetic', evidenceKeyFile }), { mode: 0o600 });
writeFileSync(apiConfig, JSON.stringify({ listen: { host: '127.0.0.1', port: 8444 }, monitorConfig, scopedAccess }), { mode: 0o600 });
startMonitorApi(apiConfig);
`;

const probe = `
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
assert.equal(process.getuid(), 1000);
assert.match(readFileSync('/proc/1/status', 'utf8'), /^Uid:\\s+1000\\s+1000\\s+1000\\s+1000$/m);
const request = JSON.parse(readFileSync(0, 'utf8'));
const origin = 'http://127.0.0.1:8444';
for (let attempt = 0; ; attempt++) {
  try { assert.equal((await fetch(origin + '/healthz', {signal: AbortSignal.timeout(1000)})).status, 200); break; }
  catch (error) { if (attempt === 19) throw error; await sleep(100); }
}
const response = await fetch(origin + request.path, { method: request.body ? 'POST' : 'GET', signal: AbortSignal.timeout(3000),
  headers: { authorization: 'Bearer ' + request.secret, 'content-type': 'application/json', 'idempotency-key': 'docker-isolation-fixture' },
  body: request.body ? JSON.stringify(request.body) : undefined });
console.log(JSON.stringify({status: response.status, result: await response.json()}));
`;

const containers = [];
function docker(args, extra = {}) {
  return execFileSync("docker", args, { encoding: "utf8", timeout: 20_000, ...extra })?.trim() ?? "";
}

function start(institution) {
  const key = () => `nshp_${randomBytes(32).toString("base64url")}`;
  const operator = key(), reader = key();
  const recoveryOperator = key(), recoveryReader = key();
  const expiresAt = new Date(Date.now() + 60 * 60_000).toISOString();
  const keys = [["monitor_operator", operator], ["monitor_reader", reader], ["recovery_operator", recoveryOperator],
    ["recovery_reader", recoveryReader]].map(([role, secret]) => ({
    id: role, role, expiresAt, digest: accessDigest(institution, secret),
  }));
  const id = docker(["run", "--detach", "--pull", "never", "--network", "none", "--read-only", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--tmpfs", "/data:rw,nosuid,noexec,nodev,uid=1000,gid=1000,mode=0700",
    "--env", fixtureEnv, "--entrypoint", "node", image, "--input-type=module", "-e", boot],
  { env: { ...process.env, [fixtureEnv]: JSON.stringify({ institution, keys }) } });
  containers.push(id);
  return { operator, reader, recoveryOperator, recoveryReader, call(path, secret, body) {
    return JSON.parse(docker(["exec", "-i", id, "node", "--input-type=module", "-e", probe], {
      input: JSON.stringify({ path, secret, body }),
    }));
  } };
}

try {
  const first = start("docker-pilot-first"), second = start("docker-pilot-second");
  const watches = "/v1/protect/monitor/watches";
  const body = { transaction_hash: "A".repeat(64), expectation: { invoice_id: "container-isolation",
    destination: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", expected_amount: "1", asset: { kind: "xrp" } } };
  const created = first.call(watches, first.operator, body);
  assert.equal(created.status, 200);
  const { id } = created.result;
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(first.call(watches, first.operator, body), created);
  assert.equal(first.call(watches, first.reader, body).status, 403);
  assert.equal(second.call(watches, first.operator).status, 401);
  assert.equal(second.call(`${watches}/${id}/history`, second.operator).status, 404);
  assert.deepEqual(second.call(watches, second.reader), { status: 200, result: { watches: [] } });
  assert.equal(first.call(watches, first.reader).result.watches[0].id, id);
  const cases = "/v1/protect/recovery/cases";
  const opened = first.call(cases, first.recoveryOperator, { kind: "missing_deposit", watchIds: [id] });
  assert.equal(opened.status, 200);
  assert.equal(opened.result.assessment.outcome, "HOLD");
  assert.equal(opened.result.authorizationGranted, false);
  const casePath = `${cases}/${opened.result.id}`;
  assert.equal(first.call(casePath, first.reader).status, 403);
  assert.deepEqual(first.call(casePath, first.recoveryReader), opened);
  assert.equal(second.call(casePath, first.recoveryReader).status, 401);
  assert.equal(second.call(casePath, second.recoveryReader).status, 404);
  console.log("Two nonroot containers passed institution credential, watch and recovery-case isolation, scope, and idempotency checks.");
} finally {
  for (const id of containers) docker(["rm", "--force", id], { stdio: "ignore" });
}
