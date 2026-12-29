// Node 22+. Run from a private working directory. See README.md.
import { readFile, mkdir, writeFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { strict as assert } from 'node:assert';

const { values } = parseArgs({ options: {
  batch: { type: 'string' }, days: { type: 'string' }
}});
assert(Boolean(values.batch) !== Boolean(values.days), 'Choose --batch FILE or --days 7');
const dir = './desk-history';
await mkdir(dir, { recursive: true, mode: 0o700 });
if (values.days) {
  const days = Number(values.days);
  assert(Number.isInteger(days) && days >= 1 && days <= 366);
  const cutoff = Date.now() - days * 86400000;
  const counts = { runs: 0, checks: 0, review: 0 };
  for (const file of await readdir(dir)) {
    if (!/^\d+-[a-f0-9-]+\.json$/.test(file) || Number(file.split('-')[0]) < cutoff) continue;
    const record = JSON.parse(await readFile(dir + '/' + file, 'utf8'));
    counts.runs++;
    counts.checks += record.report.payments.length;
    counts.review += record.review.length;
  }
  console.log(JSON.stringify({ days, ...counts }));
} else {
  const { asset, payments } = JSON.parse(await readFile(values.batch, 'utf8'));
  assert(['rlusd', 'usdc'].includes(asset), 'Use rlusd or usdc');
  assert(Array.isArray(payments) && payments.length > 0 && payments.length <= 25, 'Use 1–25 payments');
  const hashes = new Set();
  const rows = payments.map(({ hash, amount, destination, tag }, i) => {
    assert(typeof hash === 'string' && /^[a-f0-9]{64}$/i.test(hash), 'Invalid transaction hash');
    hash = hash.toUpperCase();
    assert(!hashes.has(hash), 'Duplicate transaction');
    hashes.add(hash);
    assert(typeof amount === 'string' && /^\d{1,24}(\.\d{1,15})?$/.test(amount) && /[1-9]/.test(amount), 'Use a positive decimal string');
    assert(typeof destination === 'string' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(destination), 'Expected classic address');
    assert(tag === undefined || (Number.isInteger(tag) && tag >= 0 && tag <= 4294967295), 'Invalid destination tag');
    return { hash, amount, destination, tag, reference: String(i + 1) };
  });
  const key = process.env.NOSHASHI_DESK_KEY;
  assert(key?.startsWith('nsh_stc_'), 'Set NOSHASHI_DESK_KEY in the job environment');
  const response = await fetch('https://www.noshashi.app/api/v1/stablecoin/reconcile', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ asset, payments: rows })
  });
  if (!response.ok) throw Error('Desk HTTP ' + response.status);
  const report = await response.json();
  assert(report.kind === 'reconciliation' && report.network === 'XRPL Mainnet' &&
    report.asset?.id === asset && Array.isArray(report.payments) &&
    report.payments.length === rows.length && /^[0-9a-f]{64}$/i.test(report.receipt?.digest),
    'Incomplete or unexpected report');
  const review = [];
  rows.forEach((row, i) => {
    const result = report.payments[i];
    if (result?.reference !== row.reference || result.transaction_hash !== row.hash ||
        result.verdict !== 'PAID_IN_FULL') review.push(i + 1);
  });
  const file = dir + '/' + Date.now() + '-' + randomUUID() + '.json';
  await writeFile(file, JSON.stringify({ report, review }), { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ file, checks: rows.length, review }));
  if (review.length) {
    console.error('Review required on rows ' + review.join(', '));
    process.exitCode = 2;
  }
}
