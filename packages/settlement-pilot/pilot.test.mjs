import test from 'node:test';
import assert from 'node:assert/strict';
import { Wallet, decode, verifySignature } from 'xrpl';
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';
import { buildStellar, buildXrp, openJournal, run } from './pilot.mjs';

test('XRPL signs a bounded one XRP direct payment', () => {
  const source = Wallet.generate(), dest = Wallet.generate().classicAddress;
  const p = buildXrp(source,dest,42,135);
  assert.equal(verifySignature(p.envelope),true);
  const tx = decode(p.envelope);
  assert.deepEqual([tx.Amount,tx.Destination,tx.Sequence,tx.LastLedgerSequence],['1000000',dest,42,175]);
});

test('Stellar signs one XLM under the testnet passphrase', () => {
  const source = Keypair.random(), dest = Keypair.random().publicKey();
  const p = buildStellar(source,dest,'13');
  const tx = TransactionBuilder.fromXDR(p.envelope,Networks.TESTNET);
  assert.equal(tx.operations.length,1);
  assert.deepEqual([tx.operations[0].destination,tx.operations[0].amount,tx.sequence],[dest,'1.0000000','14']);
  assert.equal(source.verify(tx.hash(),tx.signatures[0].signature),true);
  const wrongNetwork = TransactionBuilder.fromXDR(p.envelope,Networks.PUBLIC);
  assert.equal(source.verify(wrongNetwork.hash(),tx.signatures[0].signature),false);
});

test('retries use the same envelope and sent remains delivery unconfirmed', async () => {
  const db = openJournal(':memory:');
  const submissions = [];
  let prepared = 0;
  const service = {
    prepare: async rail => { prepared++; return {rail,hash:'example',envelope:'fixed'}; },
    submit: async p => { submissions.push(p.envelope); return {submission:'accepted'}; },
    observe: async () => ({success:true,ledger:4}),
  };
  try {
    for(let n=0;n<2;n++) await run(db,['prepare','A','stellar'],service);
    assert.equal(prepared,1);
    await assert.rejects(run(db,['prepare','A','xrpl'],service),/another rail/);
    await run(db,['expect','A','100','USD','recipient-1'],service);
    await assert.rejects(run(db,['payout','A','sent','R','100','USD','recipient-1'],service),/Confirm/);
    for(let n=0;n<2;n++) await run(db,['submit','A'],service);
    assert.deepEqual(submissions,['fixed','fixed']);
    const confirmed=await run(db,['confirm','A'],service);
    assert.equal(confirmed.payoutStatus,'unconfirmed');
    for(let n=0;n<2;n++) await run(db,['payout','A','sent','R','100','USD','recipient-1'],service);
    const sent=await run(db,['status','A'],service);
    assert.equal(sent.payoutStatus,'sent');
    assert.equal(sent.payoutEvidence.length,1);
    await assert.rejects(run(db,['payout','A','sent','R','90','USD','recipient-1'],service),/Conflicting/);
    const mismatch=await run(db,['payout','A','sent','revised','90','USD','recipient-1'],service);
    assert.equal(mismatch.reconciliation,'payout-details-mismatch');
    await run(db,['payout','A','provider-reported-delivered','D','100','USD','recipient-1'],service);
    await assert.rejects(run(db,['payout','A','sent','other','100','USD','recipient-1'],service),/terminal/);
    assert.equal((await run(db,['payout','A','returned','E','100','USD','recipient-1'],service)).payoutStatus,'returned');
  } finally { db.close(); }
});
