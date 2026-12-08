import { rippleRpcWithSource } from '../authority.js';
import { clientKey, take } from '../rate-limit.js';
import { validatePolicyRequest, policyDecision, LIMIT_PER_MINUTE, MAX_CREDENTIAL_PAGES, FEE_SETTINGS, uint32, ledgerIndexOf, hashOf } from '../policy-decision.js';
export { LIMIT_PER_MINUTE } from '../policy-decision.js';

/** All evidence is public, read-only and pinned to one validated ledger hash. */
export async function readPolicyEvidence(input, rpc = rippleRpcWithSource) {
  const evidence = { missing: [], sources: [] };
  try {
    const read = await rpc('ledger', { ledger_index: input.ledger_index || 'validated', transactions: false, expand: false }, 3000);
    const head = read.result;
    const indices = [head.ledger_index, head.ledger?.ledger_index].filter(v => v !== undefined).map(ledgerIndexOf);
    const hashes = [head.ledger_hash, head.ledger?.ledger_hash, head.ledger?.hash].filter(v => v !== undefined).map(hashOf);
    const [index] = indices, [hash] = hashes;
    if (head.validated !== true || !index || !hash || !uint32(head.ledger?.close_time) ||
        indices.some(v => v !== index) || hashes.some(v => v !== hash)) throw Error('Incomplete or inconsistent ledger.');
    if (input.ledger_index && index !== input.ledger_index) throw Error('Wrong ledger.');
    Object.assign(evidence, { ledger_index: index, ledger_hash: hash, close_time: head.ledger.close_time });
    evidence.sources.push({ kind: 'ledger', endpoint: read.endpoint });
  } catch { evidence.missing.push('validated_ledger'); return evidence; }
  async function read(kind, command, params) {
    try {
      const reply = await rpc(command, { ...params, ledger_hash: evidence.ledger_hash }, 3000), r = reply.result;
      if (r?.validated !== true || hashOf(r.ledger_hash) !== evidence.ledger_hash || ledgerIndexOf(r.ledger_index) !== evidence.ledger_index) throw Error('Unpinned evidence.');
      evidence.sources.push({ kind, endpoint: reply.endpoint }); return reply;
    } catch { evidence.missing.push(kind); return null; }
  }
  const [account, reserve, credentials] = await Promise.all([
    read('account', 'account_info', { account: input.account, strict: true }),
    read('reserve', 'ledger_entry', { index: FEE_SETTINGS, binary: false }),
    (async () => {
      const all = [], seenMarkers = new Set();
      let marker, endpoint;
      for (let page = 0; page < MAX_CREDENTIAL_PAGES; page++) {
        const reply = await read('credentials', 'account_objects', {
          account: input.account, type: 'credential', limit: 100, ...(marker !== undefined ? { marker } : {}),
        });
        const r = reply?.result;
        if (!r || r.account !== input.account || !Array.isArray(r.account_objects)) { evidence.missing.push('credentials'); return null; }
        // Continuations are opaque and not assumed portable across providers.
        if (page && reply.endpoint !== endpoint) { evidence.missing.push('credentials_pagination'); return null; }
        endpoint = reply.endpoint;
        all.push(...r.account_objects);
        if (!Object.hasOwn(r, 'marker')) return all;
        marker = r.marker;
        const key = JSON.stringify(marker);
        if (marker == null || marker === false || marker === '' || key === undefined || seenMarkers.has(key)) {
          evidence.missing.push('credentials_pagination'); return null;
        }
        seenMarkers.add(key);
      }
      evidence.missing.push('credentials_pagination'); return null;
    })(),
  ]);
  Object.assign(evidence, { account: account?.result, reserve: reserve?.result, credentials });
  return evidence;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow','POST'); return res.status(405).json({error:'POST required',code:'METHOD_NOT_ALLOWED'}); }
  if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) return res.status(415).json({error:'JSON required',code:'JSON_REQUIRED'});
  const allowance = take(`policy-decide:${clientKey(req)}`, {limit:LIMIT_PER_MINUTE});
  if (!allowance.ok) {res.setHeader('Retry-After',String(allowance.retryAfter));return res.status(429).json({error:'Please wait before checking again.',code:'RATE_LIMITED'});}
  let input;
  try {
    if (Number(req.headers['content-length'] || 0)>4096 || Buffer.byteLength(JSON.stringify(req.body)||'')>4096) return res.status(413).json({error:'Request too large',code:'BODY_TOO_LARGE'});
    input=validatePolicyRequest(typeof req.body==='string'?JSON.parse(req.body):req.body);
  }catch(error){return res.status(400).json({error:error instanceof SyntaxError?'Invalid JSON.':error.message,code:'INVALID_INPUT'});}
  const evidence=await readPolicyEvidence(input);
  return res.status(200).json(await policyDecision(input,evidence));
}
