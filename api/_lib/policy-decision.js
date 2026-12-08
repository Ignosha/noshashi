import { evaluatePolicy, DOMAIN_REGISTRY } from './policy-engine.js';
import { receiptFor } from './asset-risk-receipt.js';
import { ADDRESS_RE } from './authority.js';
import { dropsToXrp } from './treasury.js';
export const LIMIT_PER_MINUTE = 10;
export const MAX_CREDENTIAL_PAGES = 3;
export const FEE_SETTINGS = '4BC50C9B0D8515D3EAAE1E74B29A95804346C491EE1A95BF25E4AAB854A6A651';
export const POLICY_API_VERSION = 1;
const U32_MAX = 0xffffffff;
export const uint32 = value => Number.isInteger(value) && value >= 0 && value <= U32_MAX;
export const ledgerIndexOf = value => {
  if (typeof value === 'string' && /^[1-9][0-9]{0,9}$/.test(value)) value = Number(value);
  return uint32(value) && value > 0 ? value : null;
};
export const hashOf = value => typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value) ? value.toUpperCase() : null;
const hexText = (value, maxBytes) => {
  if (typeof value !== 'string' || value.length > 2 * maxBytes || !/^(?:[0-9a-f]{2})+$/i.test(value)) return null;
  const bytes = Buffer.from(value, 'hex');
  const text = bytes.toString('utf8');
  return Buffer.from(text, 'utf8').equals(bytes) ? text : '0x' + value.toUpperCase();
};
const classic = value => typeof value === 'string' && ADDRESS_RE.test(value);
const drops = (value, allowNumber = false) => {
  if (typeof value === 'number' && (!allowNumber || !Number.isSafeInteger(value) || value < 0)) return null;
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^[0-9]{1,18}$/.test(value))) return null;
  return dropsToXrp(value);
};
const ledgerMatches = (reply, evidence) => reply?.validated === true &&
  hashOf(reply.ledger_hash) === hashOf(evidence.ledger_hash) && hashOf(evidence.ledger_hash) !== null &&
  ledgerIndexOf(reply.ledger_index) === evidence.ledger_index;


export function validatePolicyRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('A JSON object is required.');
  if (Object.keys(body).some(k => !['account', 'amount_xrp', 'profile', 'ledger_index'].includes(k))) throw Error('Only account, amount_xrp, profile and optional ledger_index are accepted.');
  if (typeof body.account !== 'string' || !ADDRESS_RE.test(body.account)) throw Error('account must be an XRPL classic address.');
  if (typeof body.amount_xrp !== 'number') throw Error('amount_xrp must be a positive XRP number with at most six decimal places.');
  const requestedDrops = Math.round(body.amount_xrp * 1e6);
  if (!Number.isSafeInteger(requestedDrops) || requestedDrops < 1 || requestedDrops / 1e6 !== body.amount_xrp) throw Error('amount_xrp must be a positive XRP number with at most six decimal places.');
  const domain = DOMAIN_REGISTRY.find(p => p.id === body.profile);
  if (!domain) throw Error('profile must name a documented reference profile: ' + DOMAIN_REGISTRY.map(p => p.id).join(', ') + '.');
  if (body.ledger_index !== undefined && (!uint32(body.ledger_index) || body.ledger_index < 1)) throw Error('ledger_index must be a positive integer.');
  return { account: body.account, amount_xrp: body.amount_xrp, profile: domain.id, ...(body.ledger_index ? { ledger_index: body.ledger_index } : {}) };
}

/** Normalize only complete, pinned public replies. Never supply protocol defaults. */
export function engineEvidence(request, evidence) {
  const missing = [...(evidence.missing || [])];
  const hasLedger = ledgerIndexOf(evidence.ledger_index) === evidence.ledger_index &&
    hashOf(evidence.ledger_hash) !== null && uint32(evidence.close_time) &&
    (request.ledger_index === undefined || request.ledger_index === evidence.ledger_index);
  if (!hasLedger) missing.push('validated_ledger');

  const root = evidence.account?.account_data;
  let account = null;
  const balance = drops(root?.Balance);
  const domain = root?.Domain === undefined ? undefined : hexText(root.Domain, 256);
  if (!ledgerMatches(evidence.account, evidence) || root?.LedgerEntryType !== 'AccountRoot' ||
      root.Account !== request.account || balance === null || !uint32(root.Sequence) ||
      root.Sequence === 0 || !uint32(root.OwnerCount) || domain === null) missing.push('account');
  else account = { address: root.Account, balanceXrp: balance, sequence: root.Sequence, ownerCount: root.OwnerCount, ...(domain ? { domain } : {}) };

  const node = evidence.reserve?.node;
  const modern = node?.ReserveBaseDrops !== undefined || node?.ReserveIncrementDrops !== undefined;
  const legacy = node?.ReserveBase !== undefined || node?.ReserveIncrement !== undefined;
  const baseRaw = modern && !legacy ? node.ReserveBaseDrops : legacy && !modern ? node.ReserveBase : null;
  const incRaw = modern && !legacy ? node.ReserveIncrementDrops : legacy && !modern ? node.ReserveIncrement : null;
  const base = drops(baseRaw, legacy && !modern);
  const inc = drops(incRaw, legacy && !modern);
  const reserve = ledgerMatches(evidence.reserve, evidence) && node?.LedgerEntryType === 'FeeSettings' &&
    hashOf(evidence.reserve.index) === FEE_SETTINGS && (node.index === undefined || hashOf(node.index) === FEE_SETTINGS) &&
    base !== null && inc !== null ? { baseXrp: Number(base), incXrp: Number(inc) } : null;
  if (!reserve) missing.push('reserve');

  const credentials = [];
  if (!Array.isArray(evidence.credentials)) missing.push('credentials');
  else for (const r of evidence.credentials) {
    // The requested account can appear either as the subject or as the issuer.
    const type = hexText(r?.CredentialType, 64);
    if (r?.LedgerEntryType !== 'Credential' || !classic(r.Subject) || !classic(r.Issuer) ||
        (r.Subject !== request.account && r.Issuer !== request.account) || !type || !uint32(r.Flags) ||
        (r.Expiration !== undefined && !uint32(r.Expiration)) ||
        (r.Revoked !== undefined && typeof r.Revoked !== 'boolean')) {
      missing.push('credentials');
      continue;
    }
    if (r.Subject === request.account) credentials.push({
      subject: r.Subject, issuer: r.Issuer, credentialType: type,
      accepted: (r.Flags & 0x10000) !== 0,
      revoked: r.Revoked === true || (r.Expiration !== undefined && r.Expiration <= evidence.close_time),
    });
  }
  // The desktop rules use XRP numbers. At floating-point boundaries, do not
  // report a decision that differs from the exact arithmetic on ledger drops.
  if (account && reserve && !missing.length) {
    const amountDrops = Math.round(request.amount_xrp * 1e6);
    if (!Number.isSafeInteger(amountDrops) || amountDrops < 1) missing.push('numeric_precision');
    else {
      const balanceDrops = BigInt(root.Balance);
      const requiredDrops = BigInt(baseRaw) + BigInt(root.OwnerCount) * BigInt(incRaw);
      const requiredXrp = reserve.baseXrp + root.OwnerCount * reserve.incXrp;
      const balanceXrp = Number(balance);
      const spendableDrops = balanceDrops > requiredDrops ? balanceDrops - requiredDrops : 0n;
      if ((balanceDrops >= requiredDrops) !== (balanceXrp >= requiredXrp) ||
          (BigInt(amountDrops) <= spendableDrops) !== (request.amount_xrp <= Math.max(0, balanceXrp - requiredXrp))) {
        missing.push('numeric_precision');
      }
    }
  }
  return { missing: [...new Set(missing)].sort(), account, credentials, reserve, hasLedger };
}

export async function policyDecision(request, evidence) {
  const normalized = engineEvidence(request, evidence);
  const domain = DOMAIN_REGISTRY.find(p => p.id === request.profile);
  let checks = [], verdict = 'INSUFFICIENT DATA';
  // This API abstains before evaluating whenever any required evidence is missing.
  // Preserve the desktop engine's historical blocking-first verdict/receipt semantics.
  if (!normalized.missing.length) {
    const result = evaluatePolicy({ account: normalized.account, credentials: normalized.credentials, reserve: normalized.reserve, domain, amountXrp: request.amount_xrp });
    checks = result.checks;
    verdict = { go: 'GO', hold: 'HOLD', 'no-go': 'NO-GO', 'insufficient-data': 'INSUFFICIENT DATA' }[result.verdict];
  }
  const report = {
    verdict, reasons: checks.filter(c => !c.passed).map(c => ({ id: c.id, severity: c.severity, detail: c.detail })), missing: normalized.missing,
    ledger_index: normalized.hasLedger ? evidence.ledger_index : null, ledger_hash: normalized.hasLedger ? evidence.ledger_hash : null,
    ledger_closed_at: normalized.hasLedger ? new Date((evidence.close_time + 946684800) * 1000).toISOString() : null,
    evaluated_at: new Date().toISOString(), network: 'XRPL Mainnet', rules_version: POLICY_API_VERSION,
    request, profile: domain, checks, evidence: normalized.missing.length ? null : { account: normalized.account, credentials: normalized.credentials, reserve: normalized.reserve }, sources: evidence.sources || [],
    scope: 'Existing account, credential, reserve and reference-profile engine only. No destination, issuer-risk, delivered-payment or liquidity policy adapter is asserted by this endpoint.',
    limitation: 'Reference profiles are examples of configured rules, not on-ledger permissioned domains or legal standards. Credential type matching does not certify issuer identity or off-ledger KYC. Public nodes remain trusted. GO means these rules passed, not authorization to send. Receipt is a hash, not a signature or independent consensus proof.'
  };
  return { ...report, receipt: { algorithm: 'SHA-256', canonicalization: 'Sorted object keys recursively; undefined object fields dropped; UTF-8 JSON of the entire response without receipt.', digest: await receiptFor(report) } };
}
