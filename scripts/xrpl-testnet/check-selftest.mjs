import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate } from './check.mjs';
const hash = 'A'.repeat(64);

test('fixtures are offline examples and cannot produce receipts', async () => {
  for (const s of ['freeze_review', 'global_freeze', 'missing_credential']) {
    const r = await evaluate('simulate', s, () => assert.fail('fixture called the network'));
    assert.equal(r.synthetic, true);
    assert.equal(r.network, 'none');
    assert.equal(r.verdict, s === 'freeze_review' ? 'HOLD' : 'NO-GO');
    assert.equal('receipt' in r, false);
  }
});
test('invalid modes and hashes do not make network calls', async () => {
  const offline = () => assert.fail('invalid input called the network');
  await assert.rejects(evaluate('mainnet', hash, offline));
  await assert.rejects(evaluate('observe', 'foo', offline));
  await assert.rejects(evaluate('simulate', '__proto__', offline));
});
test('uses only the fixed Testnet providers, reports unresolved reads without accepting payment', async () => {
  const hosts = [];
  const r = await evaluate('observe', hash, async (url, init) => {
    hosts.push(new URL(url).hostname);
    assert.deepEqual(JSON.parse(init.body), {method:'tx',params:[{transaction:hash,binary:false,api_version:2}]});
    assert.equal(init.redirect, 'manual');
    return Response.json({result:{error:'txnNotFound'}});
  });
  assert.deepEqual(hosts.sort(), ['s.altnet.rippletest.net', 'testnet.xrpl-labs.com']);
  assert.equal(r.status, 'UNVERIFIED');
  assert.equal(r.synthetic, false);
});
test('two agreeing Testnet observations do not approve a payment without invoice evidence', async () => {
  const r = await evaluate('observe', hash, async () => Response.json({result:{
    hash,validated:true,ledger_index:123,
    tx_json:{TransactionType:'Payment',Account:'rSender',Destination:'rReceiver',DeliverMax:'25000000'},
    meta:{TransactionResult:'tesSUCCESS',delivered_amount:'25000000'},
  }}));
  assert.equal(r.status, 'HOLD');
  assert.equal(r.reason, 'NO_INVOICE_POLICY');
  assert.equal(r.validated, true);
  assert.equal('receipt' in r, false);
});


test('uses the documented independent fallback only after a transport failure', async () => {
  const urls = [];
  const r = await evaluate('observe', hash, async url => {
    const host = new URL(url).hostname;
    urls.push(host);
    if (host === 's.altnet.rippletest.net') return new Response('', {status:503});
    return Response.json({result:{
      hash,validated:true,ledger_index:123,
      tx_json:{TransactionType:'Payment',Account:'rSender',Destination:'rReceiver',DeliverMax:'25000000'},
      meta:{TransactionResult:'tesSUCCESS',delivered_amount:'25000000'},
    }});
  });
  assert.equal(urls.at(-1), 'testnet.honeycluster.io');
  assert.equal(urls.length, 3);
  assert.equal(r.status, 'HOLD');
  assert.equal(r.reason, 'NO_INVOICE_POLICY');
});
