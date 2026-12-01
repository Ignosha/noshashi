import { evaluatePolicy, DOMAIN_REGISTRY } from './policy-engine.js';
import { receiptFor } from './asset-risk-receipt.js';
import { ADDRESS_RE } from './authority.js';
import { dropsToXrp, reservesOf } from './treasury.js';
export const LIMIT_PER_MINUTE = 10;
export const MAX_CREDENTIAL_PAGES = 3;
export const FEE_SETTINGS = '4BC50C9B0D8515D3EAAE1E74B29A95804346C491EE1A95BF25E4AAB854A6A651';
export const POLICY_API_VERSION = 1;
const hexText = value => typeof value === 'string' && /^(?:[0-9a-f]{2})*$/i.test(value) ? Buffer.from(value, 'hex').toString('utf8') : null;

export function validatePolicyRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('A JSON object is required.');
  if (Object.keys(body).some(k => !['account', 'amount_xrp', 'profile', 'ledger_index'].includes(k))) throw Error('Only account, amount_xrp, profile and optional ledger_index are accepted.');
  if (typeof body.account !== 'string' || !ADDRESS_RE.test(body.account)) throw Error('account must be an XRPL classic address.');
  if (typeof body.amount_xrp !== 'number' || !Number.isFinite(body.amount_xrp) || body.amount_xrp <= 0 || body.amount_xrp > 100_000_000_000 || !Number.isSafeInteger(Math.round(body.amount_xrp * 1e6)) || Math.abs(body.amount_xrp * 1e6 - Math.round(body.amount_xrp * 1e6)) > 0.0001) throw Error('amount_xrp must be a positive XRP number with at most six decimal places.');
  const domain = DOMAIN_REGISTRY.find(p => p.id === body.profile);
  if (!domain) throw Error('profile must name a documented reference profile: ' + DOMAIN_REGISTRY.map(p => p.id).join(', ') + '.');
  if (body.ledger_index !== undefined && (!Number.isSafeInteger(body.ledger_index) || body.ledger_index < 1)) throw Error('ledger_index must be a positive integer.');
  return { account: body.account, amount_xrp: body.amount_xrp, profile: domain.id, ...(body.ledger_index ? { ledger_index: body.ledger_index } : {}) };
}

/** Normalize only complete, pinned public replies. Never supply protocol defaults. */
export function engineEvidence(request, evidence) {
  const missing = [...(evidence.missing || [])];
  const root = evidence.account?.account_data;
  let account = null;
  const balance = dropsToXrp(root?.Balance);
  if (!root || root.Account !== request.account || balance === null || !Number.isSafeInteger(root.Sequence) || root.Sequence < 1 || !Number.isSafeInteger(root.OwnerCount) || root.OwnerCount < 0) missing.push('account');
  else account = { address: root.Account, balanceXrp: balance, sequence: root.Sequence, ownerCount: root.OwnerCount, ...(root.Domain ? { domain: hexText(root.Domain) || '' } : {}) };
  const reserves = reservesOf(evidence.reserve);
  const base = reserves && dropsToXrp(reserves.baseDrops), inc = reserves && dropsToXrp(reserves.incrementDrops);
  if (base === null || inc === null || !reserves) missing.push('reserve');
  const credentials = [];
  if (!Array.isArray(evidence.credentials)) missing.push('credentials');
  else for (const r of evidence.credentials) {
    // account_objects may contain credentials issued by the account, too.
    if (r.Subject !== request.account) continue;
    const type = hexText(r.CredentialType);
    if (!ADDRESS_RE.test(String(r.Issuer || '')) || !type || !Number.isSafeInteger(r.Flags) || (r.Expiration !== undefined && !Number.isSafeInteger(r.Expiration))) { missing.push('credentials'); continue; }
    credentials.push({ subject: r.Subject, issuer: r.Issuer, credentialType: type, accepted: (r.Flags & 0x10000) !== 0, revoked: Boolean(r.Revoked) || (r.Expiration !== undefined && r.Expiration <= evidence.close_time) });
  }
  if (!Number.isSafeInteger(evidence.ledger_index) || !Number.isSafeInteger(evidence.close_time) || !/^[0-9A-F]{64}$/i.test(evidence.ledger_hash || '')) missing.push('validated_ledger');
  return { missing: [...new Set(missing)].sort(), account, credentials, reserve: reserves && base !== null && inc !== null ? { baseXrp: Number(base), incXrp: Number(inc) } : null };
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
    ledger_index: evidence.ledger_index || null, ledger_hash: evidence.ledger_hash || null,
    ledger_closed_at: Number.isSafeInteger(evidence.close_time) ? new Date((evidence.close_time + 946684800) * 1000).toISOString() : null,
    evaluated_at: new Date().toISOString(), network: 'XRPL Mainnet', rules_version: POLICY_API_VERSION,
    request, profile: domain, checks, evidence: normalized.missing.length ? null : { account: normalized.account, credentials: normalized.credentials, reserve: normalized.reserve }, sources: evidence.sources || [],
    scope: 'Existing account, credential, reserve and reference-profile engine only. No destination, issuer-risk, delivered-payment or liquidity policy adapter is asserted by this endpoint.',
    limitation: 'Reference profiles are examples of configured rules, not on-ledger permissioned domains or legal standards. Credential type matching does not certify issuer identity or off-ledger KYC. Public nodes remain trusted. GO means these rules passed, not authorization to send. Receipt is a hash, not a signature or independent consensus proof.'
  };
  return { ...report, receipt: { algorithm: 'SHA-256', canonicalization: 'Sorted object keys recursively; undefined object fields dropped; UTF-8 JSON of the entire response without receipt.', digest: await receiptFor(report) } };
}
