import assert from "node:assert/strict";
import { test } from "vitest";
import tools from "../api/tools.js";
import handler from "../api/_lib/routes/replay-check.js";

function request(path, method = "GET", route = handler) {
  const req = {
    method,
    url: path,
    // The local site's adapter flattens repeated query keys. The handler
    // still needs to catch duplicates in the original request URL.
    query: Object.fromEntries(new URL(path, "http://localhost").searchParams),
  };
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
    end() { return this; },
  };
  route(req, res);
  return res;
}

for (const [rail, currency] of [["ach", "USD"], ["xrpl", "XRP"]]) {
  test(`${rail}: incomplete data stays on HOLD even with valid identifiers elsewhere`, () => {
    const result = request(`/api/replay-check?rail=${rail}`);
    assert.equal(result.code, 200);
    assert.equal(result.headers["Cache-Control"], "no-store");
    const { body } = result;
    assert.equal(body.mode, "synthetic");
    assert.equal(body.scenario, "initial");
    assert.equal(body.rail, rail);
    assert.equal(body.currency, currency);
    assert.ok(body.reportCutoff < body.incidentCutoff);
    assert.match(body.disclaimer, /fictional evidence only/i);
    assert.deepEqual(body.records.map(row => row.decision), ["DO_NOT_RETRY", "OPERATOR_REVIEW", "HOLD"]);
    assert.ok(body.records[0].providerReference);
    assert.ok(body.records[0].bankPostingReference);
    assert.equal(body.records[2].providerReference, null);
    assert.equal(body.records[2].bankPostingReference, null);
    assert.match(body.records[2].nextEvidence, /definitive/);
    assert.deepEqual(body.summary, {
      paymentCount: 3,
      requestedRetryAmount: "2250.00",
      knownDuplicateRiskAmount: "750.00",
      unverifiedRiskAmount: "750.00",
      operatorReviewAmount: "750.00",
    });
  });

  test(`${rail}: later evidence converts only the held row to duplicate risk`, () => {
    const prior = request(`/api/replay-check?rail=${rail}`).body;
    const recheck = request(`/api/replay-check?rail=${rail}&scenario=recheck`).body;
    assert.ok(recheck.reportCutoff > recheck.incidentCutoff);
    assert.deepEqual(recheck.records.slice(0, 2), prior.records.slice(0, 2));
    assert.equal(recheck.records[2].paymentId, prior.records[2].paymentId);
    assert.ok(recheck.records[2].providerReference);
    assert.ok(recheck.records[2].bankPostingReference);
    assert.equal(recheck.records[2].decision, "DO_NOT_RETRY");
    assert.equal(recheck.summary.requestedRetryAmount, prior.summary.requestedRetryAmount);
    assert.equal(recheck.summary.knownDuplicateRiskAmount, "1500.00");
    assert.equal(recheck.summary.unverifiedRiskAmount, "0.00");
  });
}

test("the public route rejects write methods without running the demo", () => {
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
    const res = request("/api/replay-check?rail=ach", method);
    assert.equal(res.code, 405);
    assert.equal(res.headers.Allow, "GET, HEAD");
    assert.equal(res.body.records, undefined);
  }
});

test("HEAD reports status without a body", () => {
  assert.equal(request("/api/replay-check?rail=ach", "HEAD").code, 200);
  assert.equal(request("/api/replay-check?rail=ach", "HEAD").body, undefined);
  assert.equal(request("/api/replay-check?rail=", "HEAD").code, 400);
});

test("unknown, duplicated or production-shaped inputs are rejected without reflecting input", () => {
  for (const query of ["", "rail=swift", "rail=ach&rail=ach", "rail=ach&scenario=live", "rail=xrpl&scenario=initial&scenario=recheck", "rail=ach&account=123", "rail=xrpl&txHash=foo"]) {
    const res = request("/api/replay-check?" + query);
    assert.equal(res.code, 400);
    assert.equal(res.body.records, undefined);
    assert.equal(JSON.stringify(res.body).includes("123"), false);
    assert.equal(JSON.stringify(res.body).includes("foo"), false);
  }
});


test("the routed public URL cannot be redirected to another tool by the caller", () => {
  assert.equal(request("/api/replay-check?rail=ach", "GET", tools).body.mode, "synthetic");
  assert.equal(request("/api/tools?tool=replay-check&rail=xrpl", "GET", tools).body.mode, "synthetic");
  assert.equal(request("/api/replay-check?tool=book&rail=ach", "GET", tools).code, 400);
});
