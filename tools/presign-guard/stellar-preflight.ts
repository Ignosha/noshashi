import { MAX_STELLAR_AMOUNT, STELLAR_USDC_ISSUER, stellarAmountUnits } from "../../api/_lib/stellar-payment.js";
import { canonical, sha256 } from "./guard.ts";
import { horizonJson, stellarNetworks, type parseStellarPaymentIntent, type stellarEndpoints } from "./stellar-reconcile.ts";

type Intent = ReturnType<typeof parseStellarPaymentIntent>;
type Horizon = ReturnType<typeof stellarEndpoints>;
type Json = Record<string, unknown>;
const ledgerHash = /^[a-f0-9]{64}$/;

class PreflightUnavailable extends Error {}

function amount(value: unknown) {
  const units = stellarAmountUnits(value);
  if (units === null || units > MAX_STELLAR_AMOUNT) throw new PreflightUnavailable("STELLAR_BALANCE_EVIDENCE_INCOMPLETE");
  return units;
}

function position(account: Json, id: string, head: number) {
  if (account.account_id !== id || !Array.isArray(account.balances) || typeof account.last_modified_ledger !== "number" ||
      !Number.isSafeInteger(account.last_modified_ledger) || account.last_modified_ledger < 1 || account.last_modified_ledger > head ||
      account.balances.some(line => !line || typeof line !== "object" || Array.isArray(line))) {
    throw new PreflightUnavailable("STELLAR_ACCOUNT_EVIDENCE_INCOMPLETE");
  }
  return account.balances as Json[];
}

function inspectAccount(account: Json, id: string, head: number, asset: Intent["asset"], source: boolean) {
  const lines = position(account, id, head);
  if (asset === "USDC" && id === STELLAR_USDC_ISSUER) throw new PreflightUnavailable("STELLAR_ISSUER_FLOW_UNSUPPORTED");
  if (!source && asset === "XLM") return { status: "AVAILABLE", capacity: null };
  const candidates = lines.filter(line => asset === "XLM" ? line.asset_type === "native" :
    line.asset_type === "credit_alphanum4" && line.asset_code === "USDC" && line.asset_issuer === STELLAR_USDC_ISSUER);
  if (candidates.length === 0 && asset === "USDC") return { status: "TRUSTLINE_MISSING", capacity: null };
  if (candidates.length !== 1) throw new PreflightUnavailable("STELLAR_BALANCE_EVIDENCE_INCOMPLETE");
  const [line] = candidates;
  if (asset === "USDC") {
    if (line.is_authorized === false) return { status: "TRUSTLINE_UNAUTHORIZED", capacity: null };
    if (line.is_authorized !== true) throw new PreflightUnavailable("STELLAR_AUTHORIZATION_UNCONFIRMED");
  }
  const balance = amount(line.balance);
  const capacity = source ? balance - amount(line.selling_liabilities) : amount(line.limit) - balance - amount(line.buying_liabilities);
  if (capacity < 0n) throw new PreflightUnavailable("STELLAR_BALANCE_EVIDENCE_INCOMPLETE");
  return { status: "AVAILABLE", capacity: capacity.toString() };
}

async function observe(base: URL, network: Horizon["network"], intent: Intent, now: number, signal: AbortSignal, fetchImpl: typeof fetch) {
  const get = (path: string) => horizonJson(base, path, signal, fetchImpl);
  const service = await get("");
  if (service.network_passphrase !== stellarNetworks[network]) throw new PreflightUnavailable("STELLAR_NETWORK_UNCONFIRMED");
  const head = service.history_latest_ledger;
  if (typeof head !== "number" || !Number.isSafeInteger(head) || head < 1) throw new PreflightUnavailable("STELLAR_LEDGER_UNCONFIRMED");
  const [ledger, destination, source] = await Promise.all([
    get(`ledgers/${head}`), get(`accounts/${intent.destination}`),
    intent.source ? get(`accounts/${intent.source}`) : Promise.resolve(null),
  ]);
  const after = await get("");
  if (after.history_latest_ledger !== head || after.network_passphrase !== stellarNetworks[network]) {
    throw new PreflightUnavailable("STELLAR_SNAPSHOT_CHANGED");
  }
  const age = typeof ledger.closed_at === "string" ? now - Date.parse(ledger.closed_at) : NaN;
  if (ledger.sequence !== head || typeof ledger.hash !== "string" || !ledgerHash.test(ledger.hash) ||
      !Number.isFinite(age) || age < -5000 || age > 120_000) throw new PreflightUnavailable("STELLAR_LEDGER_FRESHNESS_UNCONFIRMED");
  return { ledgerIndex: head, ledgerHash: ledger.hash,
    destination: inspectAccount(destination, intent.destination, head, intent.asset, false),
    source: source && intent.source ? inspectAccount(source, intent.source, head, intent.asset, true) : null };
}

export async function assessStellarPreflight(intent: Intent, config: Horizon, signal: AbortSignal, now = Date.now(), fetchImpl = fetch) {
  const { network, urls } = config;
  const results = await Promise.all(urls.map(async url => {
    try { return { origin: url.origin, evidence: await observe(url, network, intent, now, signal, fetchImpl), reason: null }; }
    catch (error) { return { origin: url.origin, evidence: null, reason: error instanceof PreflightUnavailable ? error.message : "STELLAR_HORIZON_UNAVAILABLE" }; }
  }));
  const [first, second] = results;
  const finish = (status: "READY_FOR_REVIEW" | "EXCEPTION" | "UNRESOLVED", findings: string[], observed: typeof first.evidence = null) => {
    const report = { schema: "noshashi.protect.stellar-preflight/1" as const, network, intent, evaluatedAt: new Date(now).toISOString(),
      assertedAsset: { code: intent.asset, issuer: intent.asset === "USDC" ? STELLAR_USDC_ISSUER : null },
      status, findings, observed, corroborated: observed !== null, authorizationGranted: false as const,
      sources: results.map(({ origin, reason }) => ({ origin, reason })),
      limitation: "This snapshot covers classic account and asset readiness. Verify recipient memo policy, fees, reserves, transaction fields and signing policy separately." };
    return { ...report, receiptHash: sha256(canonical(report)) };
  };
  if (!first.evidence || !second.evidence) return finish("UNRESOLVED", [...new Set(results.flatMap(result => result.reason ?? []))].sort());
  if (canonical(first.evidence) !== canonical(second.evidence)) return finish("UNRESOLVED", ["STELLAR_HORIZON_DISAGREEMENT"]);
  const findings: string[] = [];
  const expected = BigInt(intent.amountInBaseUnits);
  for (const [role, account] of [["DESTINATION", first.evidence.destination], ["SOURCE", first.evidence.source]] as const) {
    if (account?.status !== undefined && account.status !== "AVAILABLE") findings.push(`${role}_${account.status}`);
    else if (account?.capacity != null && BigInt(account.capacity) < expected) findings.push(`${role}_CAPACITY_INSUFFICIENT`);
  }
  return findings.length ? finish("EXCEPTION", findings, first.evidence) : finish("READY_FOR_REVIEW", ["MEMO_POLICY_REQUIRES_SEPARATE_VERIFICATION"], first.evidence);
}
