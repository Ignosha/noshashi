/*
 * Server-side ledger provider routing. A commercial deployment may not
 * silently fall back to the non-commercial/public demo nodes.
 * Authenticated endpoints are never returned as evidence/source labels.
 */
export const PUBLIC_XRPL_SOURCES = Object.freeze([
  "https://xrplcluster.com",
  "https://s1.ripple.com:51234",
  "https://s2.ripple.com:51234",
]);
export const PUBLIC_HORIZON_SOURCE = "https://horizon.stellar.org";
export const XRPL_STREAM_SOURCE = "https://s1.xrpl.stream";
const STREAM_ENDPOINT = /^https:\/\/s1\.xrpl\.stream\/e\/xm_live_[A-Za-z0-9_-]{16,256}$/;
export const ANKR_XRPL_SOURCE = "https://rpc.ankr.com/xrp_mainnet";
export const ANKR_HORIZON_SOURCE = "https://rpc.ankr.com/premium-http/stellar_horizon";
export const ANKR_ETH_SOURCE = "https://rpc.ankr.com/eth";

export const commercialLedger = (env = process.env) =>
  env.NOSHASHI_COMMERCIAL_LEDGER_REQUIRED === "true";

// A pruned commercial provider's missing transaction/ledger is not proof
// of nonexistence or failure. Never substitute another unauthorized source.
export const commercialHistoryUnavailable = (error, env = process.env) =>
  commercialLedger(env) && ["txnNotFound", "lgrNotFound"].includes(error?.code);

export const HISTORY_UNAVAILABLE = "Requested history is unavailable from the configured ledger provider. This does not establish that the transaction or ledger did not exist, or that a payment failed.";

export function hasCommercialLedgerCredential(env = process.env) {
  return typeof env.NOSHASHI_ANKR_RPC_KEY === "string" &&
    /^[A-Za-z0-9_-]{20,256}$/.test(env.NOSHASHI_ANKR_RPC_KEY);
}

export function hasCommercialXrplCredential(env = process.env) {
  return env.NOSHASHI_XRPL_STREAM_ENABLED === "true"
    ? typeof env.NOSHASHI_XRPL_STREAM_ENDPOINT === "string" && STREAM_ENDPOINT.test(env.NOSHASHI_XRPL_STREAM_ENDPOINT)
    : hasCommercialLedgerCredential(env);
}

function credential(env) {
  if (!hasCommercialLedgerCredential(env)) {
    const e = new Error("Authorized ledger provider is not configured");
    e.code = "PROVIDER_UNAVAILABLE";
    throw e;
  }
  return env.NOSHASHI_ANKR_RPC_KEY;
}

export function xrplProviders(env = process.env) {
  if (!commercialLedger(env)) return PUBLIC_XRPL_SOURCES.map(source => ({ source, url: source }));
  if (env.NOSHASHI_XRPL_STREAM_ENABLED === "true") {
    if (!hasCommercialXrplCredential(env)) {
      const e = new Error("Authorized XRPL archive provider is not configured");
      e.code = "PROVIDER_UNAVAILABLE";
      throw e;
    }
    return [{ source: XRPL_STREAM_SOURCE, url: env.NOSHASHI_XRPL_STREAM_ENDPOINT }];
  }
  return [{ source: ANKR_XRPL_SOURCE, url: ANKR_XRPL_SOURCE + "/" + credential(env) }];
}

export function horizonProvider(env = process.env) {
  if (!commercialLedger(env)) return { source: PUBLIC_HORIZON_SOURCE, url: PUBLIC_HORIZON_SOURCE };
  return { source: ANKR_HORIZON_SOURCE, url: ANKR_HORIZON_SOURCE + "/" + credential(env) };
}

export function ethereumProvider(env = process.env) {
  const demo = "https://ethereum-rpc.publicnode.com";
  if (!commercialLedger(env)) return { source: demo, url: demo };
  return { source: ANKR_ETH_SOURCE, url: ANKR_ETH_SOURCE + "/" + credential(env) };
}

export const xrplSourceLabel = (env = process.env) =>
  commercialLedger(env) ? (env.NOSHASHI_XRPL_STREAM_ENABLED === "true" ? XRPL_STREAM_SOURCE : ANKR_XRPL_SOURCE) : PUBLIC_XRPL_SOURCES[0];
export const horizonSourceLabel = (env = process.env) =>
  commercialLedger(env) ? ANKR_HORIZON_SOURCE : PUBLIC_HORIZON_SOURCE;

export function xrplRequest(command, params, env = process.env) {
  return commercialLedger(env)
    ? { jsonrpc: "2.0", id: 1, method: command, params: [params ?? {}] }
    : { method: command, params: [params] };
}

// A Horizon gateway can echo its authenticated URL in _links, and error
// strings can include the request URL. Never relay the credential in any
// evidence or error string. The redaction affects provider links only if
// the exact secret occurs; ordinary ledger facts are unchanged.
export function redactProviderCredential(value, env = process.env) {
  if (!commercialLedger(env)) return value;
  const stream = typeof env.NOSHASHI_XRPL_STREAM_ENDPOINT === "string" && STREAM_ENDPOINT.test(env.NOSHASHI_XRPL_STREAM_ENDPOINT)
    ? env.NOSHASHI_XRPL_STREAM_ENDPOINT.split("/").at(-1) : null;
  const keys = [hasCommercialLedgerCredential(env) ? env.NOSHASHI_ANKR_RPC_KEY : null, stream].filter(Boolean);
  if (keys.length === 0) return value;
  // Serialized JSON results are bounded by the upstream response and
  // preserve key ordering while replacing exact secret occurrences.
  return JSON.parse(keys.reduce((text, key) => text.split(key).join("[redacted]"), JSON.stringify(value)));
}

export function sanitizeProviderError(error, env = process.env) {
  if (!commercialLedger(env)) return error;
  const limited = /(?:\b429\b|rate.?limit|quota|tooBusy|slowDown)/i.test(String(error?.message ?? ""));
  const safe = new Error(limited ? "Authorized ledger provider rate limit" : "Authorized ledger provider read failed");
  // Preserve the limited known ledger classifications, not upstream text.
  if (["actNotFound", "txnNotFound", "lgrNotFound", "tooBusy", "slowDown", "notFound", "PROVIDER_UNAVAILABLE"].includes(error?.code)) safe.code = error.code;
  return safe;
}
