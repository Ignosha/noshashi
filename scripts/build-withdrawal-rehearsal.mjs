import { renderPage, breadcrumb } from '../api/_lib/shell.js';

export async function buildWithdrawalRehearsal(write) {
  const page = renderPage({
    title: 'Withdrawal Rehearsal · NOSHASHI Labs',
    description: 'A NOSHASHI Labs research preview for custody signing changes, with an interactive sample and a separate NEAR mainnet evidence note.',
    path: '/withdrawal-rehearsal/',
    current: 'marketplace',
    head: '<link rel="stylesheet" href="/assets/withdrawal-rehearsal.css">',
    body: '<div class="wr">' +
    '<div class="wr-mast"><a href="/marketplace/">NOSHASHI LABS / API MARKETPLACE</a><span>RESEARCH PREVIEW / 01</span></div>' +
    '<section class="wr-hero"><div><p class="wr-kicker">CUSTODY OPERATIONS / SIGNING CHANGE</p><h1>Withdrawal <em>Rehearsal.</em></h1><p class="wr-lead">Before you change a signer, find out what the rest of the withdrawal workflow depends on.</p></div>' +
    '<aside class="wr-scope"><p class="wr-kicker">NOSHASHI LABS / SIDE PROJECT</p><p>Explore a signing change with sample data. Read what public NEAR mainnet records can and cannot prove.</p><p><a href="#wr-case-title">Try the sample</a> · <a href="#api">Sample API</a></p><p><a href="/contact/?topic=institutions">Request a scoped evaluation</a></p><p><a href="#wr-public-evidence">Read the public evidence note</a></p></aside></section>' +
    '<section class="wr-panel" aria-labelledby="wr-case-title"><p class="wr-kicker">01 / SAMPLE DATA</p><h2 id="wr-case-title">Run a controlled comparison</h2>' +
    '<p>Compare two simulated withdrawals. These cases do not query a live chain and use no wallet connection, keys, private data, signing, or funds.</p>' +
    '<fieldset id="wr-cases"><legend class="wr-mono">After the change</legend>' +
    '<label><input type="radio" name="wr-case" value="clean" checked><span>Clean match</span></label><label><input type="radio" name="wr-case" value="short-delivery"><span>Amount mismatch</span></label>' +
    '<label><input type="radio" name="wr-case" value="missing-journal"><span>Missing accounting record</span></label><label><input type="radio" name="wr-case" value="duplicate-journal"><span>Duplicate accounting records</span></label></fieldset>' +
    '<div class="wr-actions"><button type="button" id="wr-run" class="btn">Run rehearsal</button><button type="button" class="btn ghost" id="wr-download" disabled>Download sample evidence JSON</button></div>' +
    '<p class="wr-case-links"><a id="wr-case-link" href="/withdrawal-rehearsal/?case=clean">Share this synthetic case</a> · <a id="wr-api-link" href="/api/v1/rehearsals/sample?case=clean">View sample API JSON</a></p><p id="wr-status" role="status" class="wr-mono"></p><noscript><p>JavaScript is required for the interactive sample. You can <a href="/api/v1/rehearsals/sample?case=clean">open the sample JSON</a> directly.</p></noscript></section>' +
    '<section class="wr-panel wr-result" id="wr-result" aria-labelledby="wr-result-title" hidden>' +
    '<p class="wr-kicker">02 / SAMPLE CONTROL READOUT</p><h2 id="wr-result-title">Rehearsal result</h2>' +
    '<div class="wr-decision"><div><p class="wr-mono">SAMPLE GATE</p><p id="wr-gate"></p><p id="wr-why" hidden></p><p class="wr-mono wr-refs" id="wr-blocker-refs" hidden></p></div><div><p class="wr-mono">NEXT OWNER</p><p id="wr-owner"></p></div><div><p class="wr-mono">ACTION</p><p id="wr-next"></p></div></div>' +
    '<dl class="wr-evidence"><div><dt class="wr-mono">SUPPLIED SIGNER SCHEMES</dt><dd id="wr-signer-transition"></dd></div><div><dt class="wr-mono">APPROVED AMOUNT</dt><dd><span id="wr-expected"></span><details class="wr-raw" id="wr-expected-details" hidden><summary>Raw amount</summary><code id="wr-expected-raw"></code></details></dd></div><div><dt class="wr-mono">DELIVERED AMOUNT</dt><dd><span id="wr-delivered"></span><details class="wr-raw" id="wr-delivered-details" hidden><summary>Raw amount</summary><code id="wr-delivered-raw"></code></details></dd></div><div><dt class="wr-mono">POSTED ACCOUNTING RECORDS SUPPLIED</dt><dd id="wr-posted"></dd></div></dl><div class="wr-cols"><div><h3>Before</h3><p class="wr-mono wr-refs" id="wr-before-refs"></p><ul id="wr-before"></ul></div><div><h3>After</h3><p class="wr-mono wr-refs" id="wr-after-refs"></p><ul id="wr-after"></ul></div></div>' +
    '<div class="wr-replay"><h3>Across both runs</h3><ul id="wr-comparison"></ul><p class="wr-mono">EVIDENCE DIGEST <code id="wr-digest"></code></p><p id="wr-limit"></p><p>NOT EVALUATED means an earlier mismatch blocks a dependent check. The downloaded report preserves the underlying UNKNOWN status.</p></div></section>' +
    '<section class="wr-panel" id="api" aria-labelledby="wr-api-title"><p class="wr-kicker">03 / API</p><h2 id="wr-api-title">Integrate the sample response</h2>' +
    '<pre><code>GET /api/v1/rehearsals/sample?case=clean</code></pre>' +
    '<p>Allowed cases: <code>clean</code>, <code>short-delivery</code>, <code>missing-journal</code>, <code>duplicate-journal</code>. The public API accepts no body, wallet address, or custom upload. A GO means the sample records agree. HOLD means evidence is missing or inconclusive. NO-GO means the records contradict one another.</p>' +
    '<p>To evaluate real workflows, <a href="/contact/?topic=institutions">request a scoped evaluation</a> with a separate local run using authorized redacted staging records. A hosted private endpoint is not enabled on this page. Try the <a href="/withdrawal-rehearsal/?case=missing-journal">missing accounting record case</a> directly.</p></section>' +
    '<section class="wr-panel" aria-labelledby="wr-timing-title"><p class="wr-kicker">04 / PILOT BASELINE</p><h2 id="wr-timing-title">Measure what actually gets faster</h2>' +
    '<ol><li>Time one operator from opening a case to assigning the correct next owner using the current process.</li>' +
    '<li>Repeat on comparable redacted cases with the rehearsal. Record time, incorrect decisions, and missing evidence.</li>' +
    '<li>Compare the results before proposing broader integration. No timing estimates are included in the synthetic demo.</li></ol></section>' +
    '<section class="wr-panel wr-public" id="wr-public-evidence" aria-labelledby="wr-public-title"><p class="wr-kicker">05 / PUBLIC MAINNET EVIDENCE / DEC 4, 2026</p><h2 id="wr-public-title">What the public receipts actually show</h2>' +
    '<p><a href="https://www.fireblocks.com/blog/post-quantum-key-rotation-ml-dsa-near">Fireblocks documented a change from Ed25519 to ML-DSA-65 on NEAR</a>. In a read-only check, two archival providers agreed that both historical transfers finalized. The amounts differed, so these were not a like-for-like before-and-after comparison.</p>' +
    '<dl class="wr-evidence"><div><dt class="wr-mono">PUBLIC RECEIPT LOOKUPS</dt><dd>5.58 s and 4.89 s end to end</dd></div><div><dt class="wr-mono">THIRD ATTEMPT</dt><dd>Rate limited; no result</dd></div><div><dt class="wr-mono">FULL REHEARSAL</dt><dd>HOLD / private records unavailable</dd></div></dl>' +
    '<p>Without the original approval, custody and accounting records, public receipts cannot establish that the approved withdrawal was executed and posted correctly. No new keys or transactions were created for this check. These timings measure public receipt lookups, not migration speed or time saved. The check is not a security certification or a claim of partnership.</p>' +
    '<ul class="wr-public-links"><li><a href="https://near.rocks/tx/D9NpuHWG9Rpn1p432RgnVRvvyuD2hgD4RSxCELykG1wA">View public transfer 1</a></li><li><a href="https://near.rocks/tx/BaR4UqHw3fe9nEcM2qTW15MheApALXsa1TeUvUUXQRG1">View public transfer 2</a></li></ul></section></div>',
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
