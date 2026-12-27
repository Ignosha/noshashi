import { createHash } from "node:crypto";

export const roleScopes = {
  signer: ["check"],
  analyst: ["diagnose", "reconcile"],
  assurance: ["assess"],
  monitor_reader: ["monitor:read"],
  monitor_operator: ["monitor:read", "monitor:write"],
  recovery_reader: ["recovery:read"],
  recovery_operator: ["recovery:read", "recovery:write"],
} as const;

export type Scope = typeof roleScopes[keyof typeof roleScopes][number];
type Role = keyof typeof roleScopes;
const identifier = /^[A-Za-z0-9._-]{1,80}$/;
const tokenPattern = /^nshp_[A-Za-z0-9_-]{43}$/;

export type AccessConfig = {
  institution: string;
  keys: { id: string; role: Role; digest: string; expiresAt: string }[];
  requestsPerMinute?: number;
};

export function accessDigest(institution: string, token: string) {
  if (!identifier.test(institution) || !tokenPattern.test(token)) throw new Error("Invalid API credential format");
  return createHash("sha256").update(`noshashi.protect.api-key/1\n${institution}\n${token}`).digest("hex");
}

export function loadApiAccess(config: AccessConfig) {
  const limit = config?.requestsPerMinute ?? 60;
  if (typeof config?.institution !== "string" || !identifier.test(config.institution) ||
      !Array.isArray(config.keys) || !config.keys.length || config.keys.length > 250 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100_000) {
    throw new Error("Invalid scoped API access configuration");
  }
  const institution = config.institution;
  const entries = new Map<string, { id: string; scopes: readonly Scope[]; expiry: number; reset: number; used: number }>();
  const ids = new Set<string>();
  const capabilities = new Set<Scope>();
  for (const entry of config.keys) {
    if (!entry || typeof entry.id !== "string" || !identifier.test(entry.id) || ids.has(entry.id) ||
        !Object.hasOwn(roleScopes, entry.role) || typeof entry.digest !== "string" || !/^[a-f0-9]{64}$/.test(entry.digest) ||
        entries.has(entry.digest) || typeof entry.expiresAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(entry.expiresAt)) {
      throw new Error("Invalid or duplicate scoped credential");
    }
    const expiry = Date.parse(entry.expiresAt);
    if (!Number.isFinite(expiry) || new Date(expiry).toISOString() !== entry.expiresAt) throw new Error("Invalid credential expiry");
    const scopes = roleScopes[entry.role];
    for (const scope of scopes) capabilities.add(scope);
    entries.set(entry.digest, { id: entry.id, scopes, expiry, reset: 0, used: 0 });
    ids.add(entry.id);
  }
  return { institution, capabilities, authorize(header: string | undefined, scope: Scope, now = Date.now()) {
    const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
    const entry = tokenPattern.test(token) ? entries.get(accessDigest(institution, token)) : undefined;
    if (!entry || now >= entry.expiry) return { status: 401 as const };
    if (!entry.scopes.includes(scope)) return { status: 403 as const };
    const monotonic = performance.now();
    if (monotonic >= entry.reset) {
      entry.reset = monotonic + 60_000;
      entry.used = 0;
    }
    if (entry.used >= limit) return { status: 429 as const, retryAfter: Math.ceil((entry.reset - monotonic) / 1000) };
    entry.used++;
    return { status: 200 as const, id: entry.id, institution };
  } };
}

export type ApiAccess = ReturnType<typeof loadApiAccess>;

export function requireScopedTransport(listen: { host: string }, tls: unknown) {
  if (!tls && !["127.0.0.1", "::1"].includes(listen.host)) throw new Error("Scoped API requires TLS or a literal loopback listener");
}
