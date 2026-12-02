export type Network = "mainnet" | "testnet";

export function selectNetwork(header: string | null, body: unknown, fallback: string | undefined): Network | null {
  if (header !== null && body !== undefined && header !== body) return null;
  const value = header ?? (body === undefined ? fallback ?? "mainnet" : body);
  return value === "mainnet" || value === "testnet" ? value : null;
}

export function simulate(scenario: unknown) {
  const cases = {
    freeze_review: { verdict: "hold", id: "ISSUER_FREEZE_AUTHORITY", severity: "warn" },
    global_freeze: { verdict: "no-go", id: "ISSUER_GLOBAL_FREEZE", severity: "block" },
    missing_credential: { verdict: "no-go", id: "REQUIRED_CREDENTIAL", severity: "block" },
  } as const;
  if (typeof scenario !== "string" || !Object.hasOwn(cases, scenario)) return null;
  const result = cases[scenario as keyof typeof cases];
  return { network: "testnet", synthetic: true, scenario, verdict: result.verdict,
    checks: [{ id: result.id, severity: result.severity, passed: false }] };
}
