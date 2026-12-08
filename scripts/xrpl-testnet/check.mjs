import { pathToFileURL } from 'node:url';
import { normalizeHash, readSources, verify } from '../../supabase/functions/noshashi-verify/payment.ts';

const scenarios = new Map([
  ['freeze_review', { verdict: 'HOLD', reason: 'ISSUER_FREEZE_AUTHORITY' }],
  ['global_freeze', { verdict: 'NO-GO', reason: 'ISSUER_GLOBAL_FREEZE' }],
  ['missing_credential', { verdict: 'NO-GO', reason: 'REQUIRED_CREDENTIAL' }],
]);

export async function evaluate(mode, input, fetcher = fetch) {
  if (mode === 'simulate' && scenarios.has(input)) {
    return { mode: 'fixture', network: 'none', synthetic: true, scenario: input, ...scenarios.get(input) };
  }
  if (mode !== 'observe') throw new Error('Choose observe <testnet transaction hash> or simulate <freeze_review|global_freeze|missing_credential>.');
  const hash = normalizeHash(input ?? '');
  if (!hash) throw new Error('Use a 64-character hexadecimal transaction hash.');
  const { reads, stats } = await readSources(hash, 'testnet', true, {
    requestTimeoutMs: 8_000,
    maxBodyBytes: 1024 * 1024,
    maxAttempts: 1,
    baseBackoffMs: 0,
    maxRetryAfterMs: 0,
  }, fetcher);
  // The shared evidence engine treats a single reported observation as data.
  // This rehearsal requires two independent observations before evaluation.
  if (reads.length !== 2 || reads.some(r => r.status !== 'observed')) {
    return { mode: 'observation', network: 'testnet', synthetic: false, status: 'UNVERIFIED',
      reason: 'TWO_TESTNET_OBSERVATIONS_REQUIRED', sources: stats };
  }
  const report = await verify({ requestedHash: hash, network: 'testnet', reads, invoice: null,
    priorInvoice: null, evaluatedAt: new Date().toISOString() });
  return { mode: 'observation', network: 'testnet', synthetic: false, status: report.status,
    reason: report.reason_code, validated: report.validated, ledger_index: report.ledger_index,
    delivered_amount: report.delivered_amount, sources: stats };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 4) throw new Error('Pass exactly one mode and one value.');
    console.log(JSON.stringify(await evaluate(process.argv[2], process.argv[3]), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
