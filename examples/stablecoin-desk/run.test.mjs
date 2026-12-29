import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('Desk job handles matches, exceptions, duplicates and failed reads', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'desk-'));
  try {
    const row = { hash: 'A'.repeat(64), amount: '12.50', destination: 'r' + '1'.repeat(26), tag: 0, privateNote: 'omit' };
    const batch = (payments) => writeFileSync(join(cwd, 'in.json'), JSON.stringify({ asset: 'rlusd', payments }));
    const run = (mode, args = ['--batch', 'in.json']) => spawnSync(process.execPath,
      ['--import', './mock.mjs', fileURLToPath(new URL('./run.mjs', import.meta.url)), ...args],
      { cwd, encoding: 'utf8', env: { mode, NOSHASHI_DESK_KEY: 'nsh_stc_fake' } });
    writeFileSync(join(cwd, 'mock.mjs'), `
      globalThis.fetch = async (_, options) => {
        const row = JSON.parse(options.body).payments[0];
        if ('privateNote' in row || row.tag !== 0) throw Error('unexpected payload');
        if (process.env.mode === 'down') return new Response('', {status:503});
        return Response.json({kind:'reconciliation',network:'XRPL Mainnet',asset:{id:'rlusd'},
          receipt:{digest:'a'.repeat(64)},payments:[{reference:'1',transaction_hash:row.hash,verdict:process.env.mode}]});
      };`);
    batch([row]);
    assert.equal(run('PAID_IN_FULL').status, 0);
    assert.equal(run('NOT_READ').status, 2);
    assert.equal(run('down').status, 1);
    batch([row, row]);
    assert.match(run('PAID_IN_FULL').stderr, /Duplicate transaction/);
    assert.deepEqual(JSON.parse(run('', ['--days','7']).stdout), { days:7, runs:2, checks:2, review:1 });
  } finally { rmSync(cwd, { recursive:true, force:true }); }
});
