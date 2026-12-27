/**
 * The ledger reads behind one decision, from validated ledgers on public
 * XRPL servers (JSON-RPC over HTTPS), plus the free NOSHASHI sanctions and
 * scam-registry lookups. Every read has a deadline: the Co-signer waits 30
 * seconds at most, and an unread fact becomes RETRY, never a pass.
 */
import { isValidClassicAddress } from "../../api/_lib/classic-address.js";
import { activationOf, type FundingHop, type SanctionEntry, type ThreatEntry } from "../../supabase/functions/_shared/xrplEvents.ts";
import { accountsToRead, type Facts } from "./guard.ts";
import { recoverRead } from "./rapid-response.ts";

// deno-lint-ignore no-explicit-any
type Json = Record<string, any>;

/** Two operators, so one outage or one bad node cannot decide alone: Ripple's s1 and the community-run xrplcluster.com, both on port 443 (firewalls often block 51234). Point these at your own rippled nodes in production. */
export const DEFAULT_SERVERS = ["https://s1.ripple.com/", "https://xrplcluster.com/"];
/** Hostname comparison is a minimum separation check, not proof of separate
 * operators. URL normalizes case and IP literals; an FQDN trailing dot is
 * equivalent to the same spelling without it. Ports do not create a new host. */
export const ledgerHostname = (endpoint: string | URL) => new URL(endpoint).hostname.replace(/\.$/, "");
/** Do not accept TLS verification overrides for read-only financial evidence
 * or its delivery. The process must retain its own trusted certificate policy. */
export function requireTlsVerification() {
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") throw new Error("TLS certificate verification must remain enabled.");
}
function requireEvidenceEndpoint(endpoint: string) {
  requireTlsVerification();
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search) {
    throw new Error("Evidence endpoint must use HTTPS without embedded credentials, fragments or query parameters.");
  }
}
export const DEFAULT_NOSHASHI_API = "https://xiurbiwuwcfowqnpmwki.supabase.co/functions/v1";
const FUNDING_HOPS = 3;

export class RpcError extends Error {
  code: string;
  evidence?: Json;
  constructor(code: string, message: string, evidence?: Json) {
    super(message);
    this.code = code;
    this.evidence = evidence;
  }
}

export async function rpc(server: string, method: string, params: Json, signal: AbortSignal, redirect: RequestRedirect = "error"): Promise<Json> {
  requireEvidenceEndpoint(server);
  const response = await fetch(server, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ method, params: [params] }), signal, redirect });
  if (!response.ok) throw new RpcError("http", `${server} answered HTTP ${response.status} to ${method}`);
  const body = (await response.json()) as Json;
  const result = (body.result ?? {}) as Json;
  if (result.status === "error" || result.error) throw new RpcError(String(result.error ?? "error"), `${method}: ${result.error_message ?? result.error}`, result);
  return result;
}

/** Bounded failover for non-account-specific infrastructure reads only.
 * Preserve account-not-found semantics and independent simulation paths.
 * Shape checks here do not establish independent ledger consensus.
 */
export async function readInfrastructure(
  servers: string[], method: "ledger" | "server_info", params: Json, signal: AbortSignal,
): Promise<Json> {
  return recoverRead<Json>(method, servers, (server, attempt) => rpc(server, method, params, attempt), (result) => {
    if (method === "ledger") {
      const rawIndex = result.ledger_index ?? result.ledger?.ledger_index;
      const index = typeof rawIndex === "number" || (typeof rawIndex === "string" && /^[0-9]+$/.test(rawIndex)) ? Number(rawIndex) : NaN;
      const hash = result.ledger_hash ?? result.ledger?.ledger_hash;
      const close = result.ledger?.close_time;
      // XRPL timestamps use the Ripple epoch (2000-01-01 UTC).
      const age = Date.now() - (Number(close) + 946684800) * 1000;
      return result.validated === true && Number.isSafeInteger(index) && index > 0
        && typeof hash === "string" && /^[a-f0-9]{64}$/i.test(hash)
        && typeof close === "number" && Number.isFinite(age) && age >= -5000 && age <= 60000;
    }
    const ledger = result.info?.validated_ledger;
    return typeof ledger?.reserve_base_xrp === "number" && Number.isFinite(ledger.reserve_base_xrp) && ledger.reserve_base_xrp >= 0
      && typeof ledger.age === "number" && Number.isFinite(ledger.age) && ledger.age >= 0 && ledger.age <= 60
      && Number.isSafeInteger(ledger.seq) && ledger.seq > 0;
  }, { budgetMs: 5000, attemptMs: 2000, signal });
}

/** Compare two distinct configured endpoint origins at the same validated ledger.
 * This is an RPC cross-check, not proof of validator consensus or operator independence.
 * If the second endpoint cannot corroborate the anchor, the caller must retry.
 */
export async function corroborateLedger(servers: string[], anchor: Json, signal: AbortSignal): Promise<void> {
  const origins = new Map<string, string>();
  for (const server of servers) {
    const origin = ledgerHostname(server);
    if (!origins.has(origin)) origins.set(origin, server);
  }
  if (origins.size < 2) throw new Error("Two distinct ledger endpoints required; retry.");
  const index = Number(anchor.ledger_index ?? anchor.ledger?.ledger_index);
  const hash = String(anchor.ledger_hash ?? anchor.ledger?.ledger_hash).toUpperCase();
  if (!Number.isSafeInteger(index) || index <= 0 || !/^[0-9A-F]{64}$/.test(hash)) throw new Error("Invalid ledger anchor; retry.");
  const results = await Promise.all([...origins.values()].slice(0, 2).map(server =>
    recoverRead<Json>("ledger", [server], (endpoint, attempt) => rpc(endpoint, "ledger", { ledger_index: index }, attempt),
      result => result.validated === true
        && Number(result.ledger_index ?? result.ledger?.ledger_index) === index
        && typeof (result.ledger_hash ?? result.ledger?.ledger_hash) === "string",
      { budgetMs: 2000, attemptMs: 1500, signal })
  ));
  if (results.some(result => String(result.ledger_hash ?? result.ledger?.ledger_hash).toUpperCase() !== hash)) {
    throw new Error("Conflicting validated ledger hashes; retry.");
  }
}

/** First server that answers. */
async function anyServer(servers: string[], method: string, params: Json, signal: AbortSignal): Promise<Json> {
  let last: unknown;
  for (const s of servers) {
    try {
      return await rpc(s, method, params, signal);
    } catch (e) {
      if (e instanceof RpcError && e.code !== "http" && e.code !== "error") throw e; // the ledger's own answer, e.g. actNotFound
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error(`No server answered ${method}.`);
}

// Pin the account facts to the same validated ledger as the receipt. Only
// compare the exact fields used in policy, since other RPC metadata may vary.
async function accountInfo(servers: string[], account: string, index: number, hash: string, signal: AbortSignal): Promise<Json | null> {
  const replies = await Promise.all(servers.map(async server => {
    let result: Json;
    let missing = false;
    try {
      result = await rpc(server, "account_info", { account, ledger_hash: hash }, signal);
    } catch (error) {
      if (!(error instanceof RpcError) || error.code !== "actNotFound" || !error.evidence) throw error;
      result = error.evidence;
      missing = true;
    }
    if (result.validated !== true || result.ledger_index !== index || result.ledger_hash?.toUpperCase() !== hash) {
      throw new Error("Account ledger could not be corroborated.");
    }
    if (missing) return null;
    const data = result.account_data;
    if (data?.Account !== account || !Number.isSafeInteger(data.Flags) || data.Flags < 0 || data.Flags > 0xffffffff) {
      throw new Error("Invalid account evidence.");
    }
    return result;
  }));
  if (replies[0]?.account_data.Flags !== replies[1]?.account_data.Flags) throw new Error("Account controls disagree.");
  return replies[0];
}

async function fundingChain(servers: string[], account: string, ledgerIndex: number, signal: AbortSignal) {
  const chain: FundingHop[] = [];
  let next: string | null = account;
  const seen = new Set<string>();
  while (next && chain.length < FUNDING_HOPS && !seen.has(next)) {
    seen.add(next);
    if (next === "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh") {
      chain.push({ account: next, fundedBy: null, activatedLedger: null });
      return { chain, historyLimited: false };
    }
    const r = await anyServer(servers, "account_tx", { account: next, ledger_index_min: -1, ledger_index_max: ledgerIndex, forward: true, limit: 1 }, signal);
    if (r.account !== next || !Array.isArray(r.transactions) || r.validated !== true ||
        r.transactions.length > 1 || (r.transactions.length && r.transactions[0]?.validated !== true)) {
      throw new Error("Funding history unavailable");
    }
    const hop: FundingHop = activationOf(next, r.transactions[0] ?? null);
    if (hop.fundedBy && (!isValidClassicAddress(hop.fundedBy) || !hop.activatedLedger || hop.activatedLedger > ledgerIndex)) {
      throw new Error("Invalid funding account");
    }
    chain.push(hop);
    next = hop.fundedBy;
  }
  return { chain, historyLimited: !next || seen.has(next) };
}

export async function sanctionsFor(api: string, addresses: string[], signal: AbortSignal): Promise<Record<string, SanctionEntry> | null> {
  if (!addresses.length) return {};
  try {
    requireEvidenceEndpoint(api);
    const r = await fetch(`${api}/noshashi-xrpl-watch/sanctions?addresses=${addresses.join(",")}`, { signal, redirect: "error" });
    if (!r.ok) return null;
    const body = (await r.json()) as { hits: SanctionEntry[]; list_as_of: string; list: string; listed: number };
    const age = Date.now() - Date.parse(body.list_as_of);
    if (body.list !== "OFAC SDN" || typeof body.list_as_of !== "string" || !Number.isFinite(age) ||
        age < -60000 || age > 48 * 3600000 || !Array.isArray(body.hits) || !Number.isSafeInteger(body.listed) ||
        body.listed < body.hits.length || body.hits.some(hit => !addresses.includes(hit.address) ||
          !hit.entityName?.trim() || !hit.list?.trim() || !hit.sourceUrl?.trim())) return null;
    const hits = Object.fromEntries(body.hits.map(hit => [hit.address, hit]));
    return Object.keys(hits).length === body.hits.length ? hits : null;
  } catch {
    return null;
  }
}

export async function threatsFor(api: string, addresses: string[], signal: AbortSignal): Promise<Record<string, ThreatEntry> | null> {
  if (!addresses.length) return {};
  try {
    requireEvidenceEndpoint(api);
    const r = await fetch(`${api}/noshashi-xrpl-watch/threats?addresses=${addresses.join(",")}`, { signal, redirect: "error" });
    if (!r.ok) return null;
    const body = (await r.json()) as { registry: string; hits?: Array<{ address: string; reports: number; categories: string[]; first_confirmed: string }> };
    if (!body.registry?.startsWith("NOSHASHI shared scam registry") || !Array.isArray(body.hits) || body.hits.some(hit => !addresses.includes(hit.address) ||
        !Number.isSafeInteger(hit.reports) || hit.reports < 1 || !Array.isArray(hit.categories) ||
        !hit.categories.length || hit.categories.some(category => typeof category !== "string" || !category.trim()) ||
        typeof hit.first_confirmed !== "string" || !Number.isFinite(Date.parse(hit.first_confirmed)))) return null;
    const hits = Object.fromEntries(body.hits.map(hit => [hit.address, {
      address: hit.address, reports: hit.reports, categories: hit.categories, firstConfirmed: hit.first_confirmed,
    }]));
    return Object.keys(hits).length === body.hits.length ? hits : null;
  } catch {
    return null;
  }
}

/** simulate's reply, as Facts records it. */
export function simulationFrom(server: string, result: Json): Facts["simulations"][number] {
  return { server, engineResult: typeof result.engine_result === "string" ? result.engine_result : "",
    message: typeof result.engine_result_message === "string" ? result.engine_result_message : undefined,
    ledgerIndex: Number.isSafeInteger(result.ledger_index) ? result.ledger_index : undefined };
}

/** The transaction as simulate takes it: unsigned. */
export function forSimulation(tx: Json): Json {
  const { TxnSignature: _sig, Signers: _signers, hash: _hash, ...rest } = tx;
  return rest;
}

/** Answers that mean "not at this fee, right now", given before the transaction itself is evaluated. */
export const FEE_ONLY = new Set(["telCAN_NOT_QUEUE", "telCAN_NOT_QUEUE_FEE", "telCAN_NOT_QUEUE_FULL", "telINSUF_FEE_P", "terQUEUED"]);

/**
 * simulate on one server. Under load a low fee is refused before the
 * transaction is looked at, so a fee-only answer is retried once with the
 * server's current open-ledger fee. Only the simulated copy changes; the
 * transaction being signed, and its hash, do not.
 */
export async function simulateOn(server: string, tx: Json, signal: AbortSignal): Promise<Facts["simulations"][number]> {
  try {
    const first = simulationFrom(server, await rpc(server, "simulate", { tx_json: forSimulation(tx) }, signal));
    if (!FEE_ONLY.has(String(first.engineResult))) return first;
    const fee = await rpc(server, "fee", {}, signal);
    const open = String(fee.drops?.open_ledger_fee ?? "");
    if (!/^\d+$/.test(open) || BigInt(open) <= BigInt(String(tx.Fee ?? "0") || "0")) return first;
    const again = simulationFrom(server, await rpc(server, "simulate", { tx_json: { ...forSimulation(tx), Fee: open } }, signal));
    return { ...again, feeRaised: { from: String(tx.Fee ?? ""), to: open, firstAnswer: String(first.engineResult) } };
  } catch {
    return { server, error: "Simulation unavailable" };
  }
}

export async function gather(tx: Json, opts: { servers?: string[]; noshashiApi?: string; deadlineMs: number }): Promise<Facts> {
  // XRPL Mainnet must omit NetworkID. A payment carrying it belongs to a
  // different protocol domain, or is noncanonical; do not simulate it.
  if (tx.NetworkID !== undefined) throw new Error("Mainnet transactions must omit NetworkID.");
  const servers = opts.servers?.length ? opts.servers : DEFAULT_SERVERS;
  const api = opts.noshashiApi ?? DEFAULT_NOSHASHI_API;
  servers.forEach(requireEvidenceEndpoint);
  requireEvidenceEndpoint(api);
  const signal = AbortSignal.timeout(opts.deadlineMs);
  const { destination, issuers } = accountsToRead(tx);

  const providers = [...new Map(servers.map(server => [ledgerHostname(server), server])).values()].slice(0, 2);
  if (providers.length !== 2) throw new Error("Two distinct ledger hosts required.");
  const [ledger, server, peer] = await Promise.all([
    readInfrastructure(servers, "ledger", { ledger_index: "validated" }, signal),
    ...providers.map(endpoint => readInfrastructure([endpoint], "server_info", {}, signal)),
  ]);
  const ledgerIndex = Number(ledger.ledger_index ?? ledger.ledger?.ledger_index);
  const reserveBaseXrp = Number(server.info?.validated_ledger?.reserve_base_xrp);
  if (!Number.isFinite(ledgerIndex) || !Number.isFinite(reserveBaseXrp)) throw new Error("The validated ledger could not be read.");
  const networkId = server.info.network_id;
  if (networkId !== 0 || peer.info.network_id !== 0 ||
      peer.info.validated_ledger.reserve_base_xrp !== reserveBaseXrp ||
      [server, peer].some(reply => Math.abs(ledgerIndex - reply.info.validated_ledger.seq) > 3)) {
    throw new Error("Infrastructure network, reserve or ledger views diverge; retry.");
  }
  const ledgerHash = String(ledger.ledger_hash ?? ledger.ledger?.ledger_hash).toUpperCase();
  await corroborateLedger(providers, ledger, signal);

  // Do not transmit transaction bytes for simulation before confirming the
  // selected hosts report the expected network and same validated anchor.
  const simulations = Promise.all(providers.map(server => simulateOn(server, tx, signal)));

  const issuerInfo = Object.fromEntries(
    await Promise.all(issuers.map(async (i) => [i, await accountInfo(providers, i, ledgerIndex, ledgerHash, signal).catch(() => null)] as const))
  );

  const facts: Facts = { ledgerIndex, ledgerHash, networkId, reserveBaseXrp, sanctions: {}, threats: {}, issuers: issuerInfo, simulations: [] };
  if (destination) {
    facts.destinationInfo = await accountInfo(providers, destination, ledgerIndex, ledgerHash, signal);
    const history = facts.destinationInfo ? await fundingChain(servers, destination, ledgerIndex, signal)
      : { chain: [{ account: destination, fundedBy: null, activatedLedger: null }], historyLimited: false };
    facts.chain = history.chain;
    facts.historyLimited = history.historyLimited;
    const accounts = facts.chain.map((h) => h.account);
    [facts.sanctions, facts.threats] = await Promise.all([sanctionsFor(api, accounts, signal), threatsFor(api, accounts, signal)]);
  }
  // Simulate targets the open ledger. Do not represent it as a pinned historical read.
  facts.simulations = (await simulations).map((reply, index) => {
    const server = new URL(providers[index]).origin;
    return reply.ledgerIndex && Math.abs(reply.ledgerIndex - ledgerIndex) <= 3
      ? { ...reply, server } : { server, error: "Simulation missing or outside ledger window" };
  });
  return facts;
}
