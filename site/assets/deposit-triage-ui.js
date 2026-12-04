import { replay } from './deposit-triage.mjs';

const form = document.querySelector('#dt-form');
const input = document.querySelector('#dt-input');
const file = document.querySelector('#dt-file');
const credit = document.querySelector('#dt-credit');
const output = document.querySelector('#dt-results');
const message = document.querySelector('#dt-message');
const download = document.querySelector('#dt-download');
const maxBytes = 2_000_000;
let result;
let revision = 0;

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function reset() {
  revision++;
  result = undefined;
  download.disabled = true;
  output.replaceChildren();
  message.textContent = '';
}

function render(report) {
  const m = report.metrics;
  const timed = m.paired_success_timed > 0
    ? `${m.median_seconds_saved} seconds median saved across ${m.paired_success_timed} cases correctly routed by both workflows. Negative savings means the assisted workflow took longer.`
    : 'Timing comparison requires paired measurements on cases both workflows routed correctly.';
  output.append(element('h2', 'Replay results'),
    element('p', `${m.cases} cases · ${m.correct} of ${m.scored} correctly routed among cases with a known outcome.`),
    element('p', m.compared ? `On the same ${m.compared} cases: ${m.baseline_correct} correct with the baseline and ${m.assisted_correct} correct with NOSHASHI.` : 'Add baseline routes to compare routing accuracy.'),
    element('p', timed));
  if (report.repeated_findings.length) {
    const list = element('ul', '');
    for (const finding of report.repeated_findings) list.append(element('li', `${finding.reason.replaceAll('_', ' ').toLowerCase()} · ${finding.count} cases`));
    output.append(element('h3', 'Recurring findings in this batch'), list);
  }
  for (const [index, row] of report.cases.entries()) {
    const details = element('details', '');
    details.className = 'sd-case';
    details.append(element('summary', `Case ${index + 1} · ${report.queue_labels[row.recommendation.route]} · ${row.transaction_hash.slice(0, 12)}…`),
      element('p', row.recommendation.action),
      element('p', `Reported credits: ${row.recommendation.credit_count ?? 'unknown'}`));
    const checks = element('ul', '');
    const value = field => field === null || field === undefined ? 'none or unavailable' : typeof field === 'object' ? JSON.stringify(field) : String(field);
    for (const check of row.checks) {
      if (typeof check?.field !== 'string' || !['MISMATCH', 'UNAVAILABLE'].includes(check.result)) continue;
      checks.append(element('li', `${check.field.replaceAll('_', ' ')} · expected ${value(check.asserted)} · observed ${value(check.observed)}`));
    }
    if (checks.children.length) details.append(checks);
    details.append(element('pre', JSON.stringify(row, null, 2)));
    output.append(details);
  }
}

input.addEventListener('input', reset);
credit.addEventListener('input', reset);
file.addEventListener('change', async () => {
  const selected = file.files[0];
  if (!selected) return;
  file.value = '';
  reset();
  const current = revision;
  input.value = '';
  if (selected.size > maxBytes) {
    message.textContent = 'Choose a JSON file smaller than 2 MB.';
    return;
  }
  try {
    const text = await selected.text();
    if (current === revision) input.value = text;
  } catch {
    if (current === revision) message.textContent = 'Could not read the selected file.';
  }
});
form.addEventListener('submit', event => {
  event.preventDefault();
  reset();
  try {
    if (input.value.length > maxBytes) throw new Error('Choose a smaller batch, up to 2 MB.');
    let pack = JSON.parse(input.value);
    if (credit.value !== '') {
      if (pack?.schema !== 'noshashi.settlement-review.v1') {
        throw new Error('For a replay batch, enter each credit count in its case record.');
      }
      pack = { cases: [{ evidence: pack, credit_count: Number(credit.value) }] };
    }
    result = replay(pack);
    render(result);
    message.textContent = 'Review the recommended routes below.';
    download.disabled = false;
  } catch (error) {
    message.textContent = error.message;
  }
});
download.addEventListener('click', () => {
  if (!result) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'noshashi-deposit-handoffs.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
