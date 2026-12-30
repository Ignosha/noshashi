import { commercialLedger, hasCommercialXrplCredential, xrplProviders, xrplRequest, xrplSourceLabel, XRPL_STREAM_SOURCE } from "./ledger-provider.js";

// A bounded, derived public display reading, never an RPC proxy. Provider
// credentials, transaction hashes, and raw upstream errors stay server-side.
export const SUMMARY_SCHEMA = "noshashi-ledger-summary-v1";
export const SUMMARY_TTL_MS = 20_000;
export const SUMMARY_MAX_AGE_MS = 75_000;
const FUTURE_TOLERANCE_MS = 15_000;
const RIPPLE_EPOCH_MS = 946684800000;
const MAX_BYTES = 1_048_576;
const MAX_TRANSACTIONS = 12_000;
const SOURCE = "Ankr XRPL";
const ARCHIVE_SOURCE = "XRPL Stream";
const sourceFor = env => xrplSourceLabel(env) === XRPL_STREAM_SOURCE ? ARCHIVE_SOURCE : SOURCE;
const UNAVAILABLE = Object.freeze({ schema: SUMMARY_SCHEMA, network: "XRPL", status: "unavailable" });

function integer(value) {
  if (typeof value === "string" && !/^\d+$/.test(value)) return NaN;
  return typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
}

export function parseValidatedSummary(payload, sampledAt = Date.now(), source = SOURCE) {
  if (![SOURCE, ARCHIVE_SOURCE].includes(source)) return null;
  const result = payload?.result, ledger = result?.ledger;
  if (payload?.error || result?.error || result?.status === "error" || result?.validated !== true || !ledger || ledger.closed === false) return null;
  const ledgerIndex = integer(ledger.ledger_index);
  if (!Number.isSafeInteger(ledgerIndex) || ledgerIndex < 1 ||
      (result.ledger_index !== undefined && integer(result.ledger_index) !== ledgerIndex)) return null;
  const closed = integer(ledger.close_time);
  if (!Number.isSafeInteger(closed) || closed < 0 || closed > 0xffffffff) return null;
  const closedAt = RIPPLE_EPOCH_MS + closed * 1000;
  if (!Number.isSafeInteger(sampledAt) || sampledAt - closedAt > SUMMARY_MAX_AGE_MS ||
      closedAt - sampledAt > FUTURE_TOLERANCE_MS) return null;
  const tx = ledger.transactions;
  // expand=false: accept only a bounded array of actual transaction hashes;
  // a missing list or expanded/partial response must not be shown as zero.
  if (!Array.isArray(tx) || tx.length > MAX_TRANSACTIONS ||
      !tx.every(hash => typeof hash === "string" && /^[a-f0-9]{64}$/i.test(hash))) return null;
  return { schema: SUMMARY_SCHEMA, network: "XRPL", status: "sampled", source,
    ledgerIndex, transactionCount: tx.length, closedAt, sampledAt };
}

export function isFreshSummary(value, now = Date.now(), expectedSource = SOURCE) {
  return value?.schema === SUMMARY_SCHEMA && value.network === "XRPL" && value.status === "sampled" &&
    value.source === expectedSource && [SOURCE, ARCHIVE_SOURCE].includes(expectedSource) && Number.isSafeInteger(value.ledgerIndex) && value.ledgerIndex > 0 &&
    Number.isSafeInteger(value.transactionCount) && value.transactionCount >= 0 && value.transactionCount <= MAX_TRANSACTIONS &&
    Number.isSafeInteger(value.sampledAt) && Number.isSafeInteger(value.closedAt) &&
    now - value.sampledAt >= 0 && now - value.sampledAt <= SUMMARY_TTL_MS &&
    now - value.closedAt <= SUMMARY_MAX_AGE_MS && value.closedAt - now <= FUTURE_TOLERANCE_MS;
}

async function boundedJson(response) {
  if (!response.ok || response.redirected || !response.body ||
      Number(response.headers.get("content-length") || 0) > MAX_BYTES) throw new Error("Unreadable provider result");
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let size = 0, body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error("Provider result too large"); }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } finally { reader.releaseLock(); }
  return JSON.parse(body);
}

export function createLedgerSummaryReader({ fetcher = fetch, now = Date.now } = {}) {
  let retained = null, retryAt = 0, pending = null;
  async function load(env) {
    try {
      const [provider] = xrplProviders(env); // called only after commercial/key check
      const response = await fetcher(provider.url, {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        redirect: "manual", signal: AbortSignal.timeout(8000),
        body: JSON.stringify(xrplRequest("ledger", { ledger_index: "validated", transactions: true, expand: false }, env)),
      });
      const data = parseValidatedSummary(await boundedJson(response), now(), sourceFor(env));
      if (!data) throw new Error("No fresh validated sample");
      if (retained && retained.source === data.source && (data.ledgerIndex < retained.ledgerIndex || data.closedAt < retained.closedAt ||
          (data.ledgerIndex === retained.ledgerIndex &&
           (data.closedAt !== retained.closedAt || data.transactionCount !== retained.transactionCount)))) throw new Error("Conflicting or regressed sample");
      retained = data; retryAt = 0;
      return data;
    } catch {
      // No stale substitute, no alternative provider, no secret-bearing exception.
      retryAt = now() + SUMMARY_TTL_MS;
      return UNAVAILABLE;
    }
  }
  return async function read(env) {
    if (!commercialLedger(env) || !hasCommercialXrplCredential(env)) return UNAVAILABLE;
    const t = now();
    if (retryAt > t) return UNAVAILABLE;
    if (isFreshSummary(retained, t, sourceFor(env))) return retained;
    if (!pending) pending = load(env).finally(() => { pending = null; });
    return pending;
  };
}
const readSummary = createLedgerSummaryReader();

export async function summaryResponse(request, env, { cache = undefined, read = readSummary } = {}) {
  const url = new URL(request.url);
  const respond = (body, status, headers={}) => Response.json(body, {status,headers});
  const noStore = {"Cache-Control":"no-store"};
  if (request.method !== "GET") return respond(UNAVAILABLE, 405, {...noStore,Allow:"GET"});
  if (url.search || request.headers.get("Sec-Fetch-Site")==="cross-site") return respond(UNAVAILABLE, 400, noStore);
  if (!commercialLedger(env) || !hasCommercialXrplCredential(env)) return respond(UNAVAILABLE, 503,{...noStore,"Retry-After":"20"});
  // Cloudflare cache is per-colo (not a global quota). Canonical anonymous
  // fixed key prevents caller query/cookie cache amplification.
  const key = new Request(url.origin + "/api/ledger-summary", {method:"GET"});
  const currentResponse = value => {
    const remaining = Math.max(0, Math.floor((SUMMARY_TTL_MS - (Date.now() - value.sampledAt)) / 1000));
    return respond(value,200,{"Cache-Control":`public, max-age=${remaining}, s-maxage=${remaining}`});
  };
  const unavailableResponse = () => respond(UNAVAILABLE,503,{...noStore,"Retry-After":"20"});
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) {
        const saved = await hit.json();
        if (isFreshSummary(saved, Date.now(), sourceFor(env))) return currentResponse(saved);
        const retryUntil = Number(hit.headers.get("X-Noshashi-Summary-Retry-Until"));
        if (hit.status === 503 && saved?.status === "unavailable" &&
            retryUntil > Date.now() && retryUntil - Date.now() <= SUMMARY_TTL_MS) return unavailableResponse();
      }
    } catch { /* isolation cache remains available */ }
  }
  let value = await read(env);
  if (!isFreshSummary(value, Date.now(), sourceFor(env))) value = UNAVAILABLE;
  const good = value.status === "sampled", response = good ? currentResponse(value) : unavailableResponse();
  // Internal per-colo failure backoff avoids retry storms. External failures
  // remain no-store, and neither cache contains any caller or provider secret.
  if (cache) {
    try {
      const stored = good ? response.clone() : respond(UNAVAILABLE,503,{
        "Cache-Control":"public, max-age=20, s-maxage=20",
        "X-Noshashi-Summary-Retry-Until":String(Date.now()+SUMMARY_TTL_MS),
      });
      await cache.put(key,stored);
    } catch { /* no cache support */ }
  }
  return response;
}
