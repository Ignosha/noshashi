import { renderPage, breadcrumb } from '../api/_lib/shell.js';

export async function buildWithdrawalRehearsal(write) {
  const page = renderPage({
    title: 'Withdrawal Rehearsal · NOSHASHI',
    description: 'Rehearse a signing change against approved intent, custody, finalized delivery and accounting. Read-only synthetic API samples.',
    path: '/withdrawal-rehearsal/',
    current: 'marketplace',
    head: '<link rel="stylesheet" href="/assets/withdrawal-rehearsal.css">',
    body: '<div class="wr">' +
    '<div class="wr-mast"><a href="/marketplace/">NOSHASHI LABS / API MARKETPLACE</a><span>CONTROL ROOM / 01</span></div>' +
    '<section class="wr-hero"><div><p class="wr-kicker">CUSTODY OPERATIONS / SIGNING CHANGE</p><h1>Withdrawal <em>Rehearsal.</em></h1><p class="wr-lead">Before you change a signer, find out what the rest of the withdrawal workflow depends on.</p></div>' +
    '<aside class="wr-scope"><p class="wr-kicker">PUBLIC SANDBOX</p><p>Synthetic NEAR-shaped records. No wallet connection, private keys, customer data, signing, or funds movement.</p><p>This is not live chain verification or a quantum-safe certification.</p></aside></section>' +
    '<section class="wr-panel" aria-labelledby="wr-case-title"><p class="wr-kicker">01 / SCENARIO</p><h2 id="wr-case-title">Run a controlled comparison</h2>' +
    '<p>Compare two sample withdrawals. Choose what happens after the signer changes.</p>' +
    '<fieldset id="wr-cases"><legend class="wr-mono">After the change</legend>' +
    '<label><input type="radio" name="wr-case" value="clean" checked><span>Clean match</span></label><label><input type="radio" name="wr-case" value="short-delivery"><span>Amount mismatch</span></label>' +
    '<label><input type="radio" name="wr-case" value="missing-journal"><span>Missing journal</span></label><label><input type="radio" name="wr-case" value="duplicate-journal"><span>Duplicate journal</span></label></fieldset>' +
    '<div class="wr-actions"><button type="button" id="wr-run" class="btn">Run rehearsal</button><button type="button" class="btn ghost" id="wr-download" disabled>Download evidence JSON</button></div>' +
    '<p id="wr-status" role="status" class="wr-mono"></p><noscript><p>JavaScript is required for the interactive sample. You can <a href="/api/v1/rehearsals/sample?case=clean">open the sample JSON</a> directly.</p></noscript></section>' +
    '<section class="wr-panel wr-result" id="wr-result" aria-labelledby="wr-result-title" hidden>' +
    '<p class="wr-kicker">02 / CONTROL READOUT</p><h2 id="wr-result-title">Rehearsal result</h2>' +
    '<div class="wr-decision"><div><p class="wr-mono">SAMPLE GATE</p><p id="wr-gate"></p></div><div><p class="wr-mono">NEXT OWNER</p><p id="wr-owner"></p></div><div><p class="wr-mono">ACTION</p><p id="wr-next"></p></div></div>' +
    '<dl class="wr-evidence"><div><dt class="wr-mono">SUPPLIED SIGNER SCHEMES</dt><dd id="wr-signer-transition"></dd></div><div><dt class="wr-mono">EXPECTED ATOMIC AMOUNT</dt><dd id="wr-expected"></dd></div><div><dt class="wr-mono">DELIVERED ATOMIC AMOUNT</dt><dd id="wr-delivered"></dd></div><div><dt class="wr-mono">POSTINGS SUPPLIED</dt><dd id="wr-posted"></dd></div></dl><div class="wr-cols"><div><h3>Before</h3><ul id="wr-before"></ul></div><div><h3>After</h3><ul id="wr-after"></ul></div></div>' +
    '<div class="wr-replay"><h3>Across both runs</h3><ul id="wr-comparison"></ul><p class="wr-mono">EVIDENCE DIGEST <code id="wr-digest"></code></p><p id="wr-limit"></p></div></section>' +
    '<section class="wr-panel" id="api" aria-labelledby="wr-api-title"><p class="wr-kicker">03 / API</p><h2 id="wr-api-title">Integrate the sample response</h2>' +
    '<pre><code>GET /api/v1/rehearsals/sample?case=clean</code></pre>' +
    '<p>Allowed cases: <code>clean</code>, <code>short-delivery</code>, <code>missing-journal</code>, <code>duplicate-journal</code>. The public API accepts no body, wallet address, or custom upload. A GO means the sample records agree. HOLD means evidence is missing or inconclusive. NO-GO means the records contradict one another.</p>' +
    '<p>To evaluate real workflows, <a href="/contact/?topic=institutions">request a scoped evaluation</a> with a separate local run using authorized redacted staging records. A hosted private endpoint is not enabled on this page.</p></section>' +
    '<section class="wr-panel" aria-labelledby="wr-timing-title"><p class="wr-kicker">04 / PILOT BASELINE</p><h2 id="wr-timing-title">Measure what actually gets faster</h2>' +
    '<ol><li>Time one operator from opening a case to assigning the correct next owner using the current process.</li>' +
    '<li>Repeat on comparable redacted cases with the rehearsal. Record time, incorrect decisions, and missing evidence.</li>' +
    '<li>Compare the results before proposing broader integration. No timing estimates are included in the synthetic demo.</li></ol></section></div>',
    structured: [breadcrumb('Withdrawal Rehearsal','/withdrawal-rehearsal/')],
    scripts: '<script src="/assets/withdrawal-rehearsal.js" defer></script>',
  });
  // Apply this before the shell's scripts and resources. A deployment's
  // global response CSP can still coexist with (and cannot relax) this policy.
  const charset = '<meta charset="utf-8">';
  if (!page.includes(charset)) throw new Error('Withdrawal rehearsal CSP insertion point missing');
  const csp = `<meta http-equiv="Content-Security-Policy" content="connect-src 'self'; form-action 'none'; base-uri 'none'; object-src 'none'">`;
  await write('withdrawal-rehearsal/index.html', page.replace(charset, charset + '\n' + csp));
}

