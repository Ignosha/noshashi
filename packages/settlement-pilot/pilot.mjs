import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { Wallet, verifySignature, hashes } from 'xrpl';
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';

const XRPL = 'https://testnet.xrpl-labs.com/';
const HORIZON = 'https://horizon-testnet.stellar.org';

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} returned HTTP ${response.status}.`);
  return response.json();
}

async function rpc(method, params = {}) {
  const reply = await request(XRPL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, params: [params] }) });
  if (!reply.result || reply.result.error) throw new Error(`XRPL ${method}: ${reply.result?.error ?? 'no result'}`);
  return reply.result;
}

export function buildXrp(sender, receiver, sequence, ledger) {
  const transaction = { TransactionType: 'Payment', Account: sender.classicAddress, Destination: receiver,
    Amount: '1000000', Fee: '12', Sequence: sequence, LastLedgerSequence: ledger + 40 };
  const { tx_blob, hash } = sender.sign(transaction);
  if (!verifySignature(tx_blob)) throw new Error('XRPL signature verification failed.');
  return { rail: 'xrpl', source: sender.classicAddress, destination: receiver, amount: '1 XRP',
    hash, envelope: tx_blob };
}

export function buildStellar(sender, receiver, sequence) {
  const tx = new TransactionBuilder(new Account(sender.publicKey(), sequence), {
    fee: '100', networkPassphrase: Networks.TESTNET,
  }).addOperation(Operation.payment({ destination: receiver, asset: Asset.native(), amount: '1' }))
    .setTimeout(300).build();
  tx.sign(sender);
  if (!sender.verify(tx.hash(), tx.signatures[0].signature)) throw new Error('Stellar signature verification failed.');
  return { rail: 'stellar', source: sender.publicKey(), destination: receiver, amount: '1 XLM',
    hash: Buffer.from(tx.hash()).toString('hex'), envelope: tx.toXDR() };
}

async function fundXrp(wallet) {
  await request('https://faucet.altnet.rippletest.net/accounts', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ destination: wallet.classicAddress }) });
}

async function prepare(rail) {
  if (rail === 'xrpl') {
    const sender = Wallet.generate(), receiver = Wallet.generate();
    await fundXrp(sender);
    await fundXrp(receiver);
    const account = await rpc('account_info', { account: sender.classicAddress, ledger_index: 'validated' });
    return buildXrp(sender, receiver.classicAddress, account.account_data.Sequence, account.ledger_index);
  }
  const sender = Keypair.random(), receiver = Keypair.random();
  for (const key of [sender, receiver]) await request('https://friendbot.stellar.org/?addr=' + key.publicKey());
  const account = await request(HORIZON + '/accounts/' + sender.publicKey());
  return buildStellar(sender, receiver.publicKey(), account.sequence);
}

async function submit(payment) {
  if (payment.rail === 'xrpl') {
    const server = await rpc('server_info');
    if (server.info?.network_id !== 1) throw new Error('XRPL Testnet network ID is required.');
    if (hashes.hashSignedTx(payment.envelope) !== payment.hash) throw new Error('XRPL envelope hash mismatch.');
    const reply = await rpc('submit', { tx_blob: payment.envelope });
    return { submission: reply.engine_result, transactionHash: payment.hash };
  }
  const tx = TransactionBuilder.fromXDR(payment.envelope, Networks.TESTNET);
  if (Buffer.from(tx.hash()).toString('hex') !== payment.hash) throw new Error('Stellar envelope hash mismatch.');
  const reply = await request(HORIZON + '/transactions', { method: 'POST', body: new URLSearchParams({ tx: payment.envelope }) });
  if (reply.hash !== payment.hash) throw new Error('Horizon returned a different transaction hash.');
  return { submission: 'received', transactionHash: payment.hash };
}

async function observe(payment) {
  if (payment.rail === 'xrpl') {
    const tx = await rpc('tx', { transaction: payment.hash, binary: false });
    if (tx.hash !== payment.hash || tx.validated !== true || !Number.isSafeInteger(tx.ledger_index)
        || typeof tx.meta?.TransactionResult !== 'string') throw new Error('Validated result unavailable.');
    return { success: tx.meta.TransactionResult === 'tesSUCCESS', ledger: tx.ledger_index };
  }
  const tx = await request(HORIZON + '/transactions/' + payment.hash);
  if (tx.hash !== payment.hash || typeof tx.successful !== 'boolean' || !Number.isSafeInteger(tx.ledger)) {
    throw new Error('Confirmed transaction unavailable.');
  }
  return { success: tx.successful, ledger: tx.ledger };
}

export function openJournal(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY, rail TEXT NOT NULL, payment TEXT NOT NULL, ledger INTEGER, success INTEGER
    );
    CREATE TABLE IF NOT EXISTS instructions (id TEXT PRIMARY KEY, amount_minor TEXT NOT NULL, currency TEXT NOT NULL, recipient TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS payout_updates (
      id TEXT NOT NULL, reference TEXT NOT NULL, status TEXT NOT NULL, recorded_at TEXT NOT NULL, amount_minor TEXT NOT NULL, currency TEXT NOT NULL, recipient TEXT NOT NULL,
      PRIMARY KEY(id, reference, status)
    );`);
  // Earlier evaluation journals recorded only a payout status and reference.
  const columns = new Set(db.prepare('PRAGMA table_info(payout_updates)').all().map(column => column.name));
  for (const column of ['amount_minor', 'currency', 'recipient']) {
    if (!columns.has(column)) db.exec(`ALTER TABLE payout_updates ADD COLUMN ${column} TEXT`);
  }
  return db;
}

export function summary(db, id) {
  const row = db.prepare('SELECT * FROM payments WHERE id=?').get(id);
  if (!row) throw new Error('Unknown payment case.');
  const { envelope, ...payment } = JSON.parse(row.payment);
  const updates = db.prepare('SELECT reference,status,recorded_at,amount_minor,currency,recipient FROM payout_updates WHERE id=? ORDER BY rowid').all(id);
  const instruction = db.prepare('SELECT amount_minor,currency,recipient FROM instructions WHERE id=?').get(id) ?? null;
  const latest = updates.at(-1);
  let reconciliation = 'awaiting-provider-evidence';
  if (!instruction) reconciliation = 'awaiting-payout-instruction';
  else if (latest) {
    const matches = ['amount_minor', 'currency', 'recipient'].every(key => instruction[key] === latest[key]);
    reconciliation = matches ? latest.status : 'payout-details-mismatch';
  }
  return { caseId: id, instruction, reconciliation, network: 'testnet', ...payment,
    ledgerStatus: row.success === null ? 'unconfirmed' : row.success ? 'confirmed' : 'failed', ledger: row.ledger,
    payoutStatus: updates.at(-1)?.status ?? 'unconfirmed', payoutEvidence: updates };
}

function payoutFields(amount, currency, recipient) {
  if (typeof amount !== 'string' || !/^[1-9][0-9]{0,17}$/.test(amount)
      || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)
      || typeof recipient !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(recipient)) {
    throw new Error('Supply positive integer minor units, a three-letter currency and a redacted recipient reference.');
  }
  return [amount, currency, recipient];
}

export async function run(db, [action, id, argument, reference, ...details], services = { prepare, submit, observe }) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id ?? '')) throw new Error('Supply a case ID of 1–64 letters, digits, underscores or hyphens.');
  if (action === 'prepare') {
    if (!['xrpl', 'stellar'].includes(argument)) throw new Error('Choose xrpl or stellar.');
    const prior = db.prepare('SELECT rail FROM payments WHERE id=?').get(id);
    if (!prior) {
      const payment = await services.prepare(argument);
      db.prepare('INSERT OR IGNORE INTO payments(id,rail,payment) VALUES(?,?,?)').run(id, argument, JSON.stringify(payment));
    }
    if (summary(db, id).rail !== argument) throw new Error('Case ID already assigned to another rail.');
  } else if (action === 'status') {
    return summary(db,id);
  } else {
    const row = db.prepare('SELECT * FROM payments WHERE id=?').get(id);
    if (!row) throw new Error('Unknown payment case.');
    const payment = JSON.parse(row.payment);
    if (action === 'expect') {
      const fields = payoutFields(argument, reference, details[0]);
      db.prepare('INSERT OR IGNORE INTO instructions VALUES(?,?,?,?)').run(id,...fields);
      const recorded = summary(db,id).instruction;
      if ([recorded.amount_minor,recorded.currency,recorded.recipient].some((v,i) => v !== fields[i])) {
        throw new Error('Payout instruction already set. Use a new case for a different instruction.');
      }
    } else if (action === 'submit') {
      if (row.success === null) return { ...summary(db,id), ...await services.submit(payment) };
    } else if (action === 'confirm') {
      if (row.success === null) {
        const observed = await services.observe(payment);
        db.prepare('UPDATE payments SET ledger=?,success=? WHERE id=? AND success IS NULL').run(observed.ledger, Number(observed.success), id);
      }
    } else if (action === 'payout') {
      if (!['sent','provider-reported-delivered','returned'].includes(argument) || !/^[a-zA-Z0-9_-]{1,80}$/.test(reference ?? '')) {
        throw new Error('Supply a supported status and redacted provider reference.');
      }
      const fields = payoutFields(...details);
      db.exec('BEGIN IMMEDIATE');
      try {
        const previous = summary(db,id);
        const duplicate = previous.payoutEvidence.find(event => event.reference === reference && event.status === argument);
        if (duplicate && [duplicate.amount_minor,duplicate.currency,duplicate.recipient].some((v,i) => v !== fields[i])) throw new Error('Conflicting provider evidence for this event.');
        if (!duplicate) {
          if (!previous.instruction) throw new Error('Record the expected payout before adding provider evidence.');
          if (previous.ledgerStatus !== 'confirmed') throw new Error('Confirm the ledger transaction first.');
          if (previous.payoutStatus === 'returned' || (previous.payoutStatus === 'provider-reported-delivered' && argument === 'sent')) {
            throw new Error('Payout update would reverse a terminal status.');
          }
          db.prepare('INSERT INTO payout_updates VALUES(?,?,?,?,?,?,?)').run(id,reference,argument,new Date().toISOString(),...fields);
        }
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    } else throw new Error('Choose prepare, expect, submit, confirm, payout or status.');
  }
  return summary(db,id);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  const db = openJournal(process.env.NOSHASHI_PILOT_DB ?? 'pilot.sqlite');
  try { console.log(JSON.stringify(await run(db,process.argv.slice(2)),null,2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
  finally { db.close(); }
}
