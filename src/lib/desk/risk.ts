import type { IssuerPosture, TrustLine, WalletTransaction } from "@/lib/xrpl/types";

/**
 * Institutional risk analysis.
 *
 * Three exposures that regulated holders on the XRP Ledger carry today
 * and that no console surfaces:
 *
 *   1. Issuer freeze rights — an issued balance is only an asset if the
 *      issuer cannot unilaterally immobilise it. XRPL exposes this in
 *      account flags that nothing reads.
 *   2. Travel Rule reach — FATF Recommendation 16 obliges a VASP to
 *      transmit originator and beneficiary data above a threshold. On
 *      XRPL there is no standard carrier, so the first question is
 *      simply: which transfers are in scope?
 *   3. Counterparty concentration — screening stops at the direct
 *      counterparty, so nobody measures how much of a book sits against
 *      a single unattested address.
 *
 * Everything here is derived from validated ledger state. Nothing is
 * estimated, and where a number depends on an input the operator must
 * supply — a fiat rate, a threshold — that dependency is explicit.
 */

export type Severity = "critical" | "warn" | "info" | "ok";

export type Finding = {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  /** What to actually do about it. */
  action?: string;
};

/* ── 1 · Issuer and freeze risk ──────────────────────────────────── */

export type IssuerExposure = {
  issuer: string;
  domain?: string;
  currencies: string[];
  /** Issuer overview only: unlike currencies must never be valued as one position. */
  balance: number;
  /** Actual quantities and freeze state per issued asset, for valuation. */
  assets?: Array<{ currency: string; balance: number; frozen: boolean }>;
  /** True when a per-asset position is individually frozen. */
  frozen?: boolean;
  posture: IssuerPosture;
  severity: Severity;
  headline: string;
};

export function analyseIssuers(
  lines: TrustLine[],
  postures: Map<string, IssuerPosture>
): IssuerExposure[] {
  const byIssuer = new Map<string, TrustLine[]>();
  for (const line of lines) {
    if (!Number.isFinite(line.balance) || line.balance <= 0) continue; // a zero line carries no exposure
    const bucket = byIssuer.get(line.issuer) ?? [];
    bucket.push(line);
    byIssuer.set(line.issuer, bucket);
  }

  const exposures: IssuerExposure[] = [];
  for (const [issuer, issuerLines] of byIssuer) {
    const posture =
      postures.get(issuer) ??
      ({
        address: issuer,
        noFreeze: false,
        globalFreeze: false,
        requireAuth: false,
        masterDisabled: false,
        transferRateBps: 0,
        unreadable: "Not read",
      } satisfies IssuerPosture);

    const balance = issuerLines.reduce((sum, line) => sum + line.balance, 0);
    const assets = new Map<string, { currency: string; balance: number; frozen: boolean }>();
    for (const line of issuerLines) {
      const asset = assets.get(line.currency) ?? { currency: line.currency, balance: 0, frozen: false };
      asset.balance += line.balance;
      asset.frozen ||= line.frozenByIssuer === true || line.deepFrozenByIssuer === true;
      assets.set(line.currency, asset);
    }
    const frozenHere = issuerLines.some((line) => line.frozenByIssuer);
    /*
     * XLS-77 deep freeze is a separate flag and a strictly worse position:
     * an ordinary freeze stops the holder sending, a deep freeze stops them
     * receiving as well. This module read only `frozenByIssuer`, so a line
     * the issuer had deep-frozen without an ordinary freeze was reported as
     * "issuer retains the right to freeze" at severity info — a present,
     * total immobilisation described as a future possibility.
     *
     * The free public check already read both flags. The paid exposure
     * analysis did not, which was exactly the wrong way round.
     */
    const deepFrozenHere = issuerLines.some((line) => line.deepFrozenByIssuer === true);

    let severity: Severity = "info";
    let headline = "Issuer retains the right to freeze this balance.";

    if (posture.globalFreeze) {
      severity = "critical";
      headline = "Global freeze is ACTIVE — market trading is blocked for every balance from this issuer; direct issuer redemption may remain possible.";
    } else if (deepFrozenHere) {
      severity = "critical";
      headline =
        "This issuer has DEEP-frozen your line. The balance can neither be sent nor added to.";
    } else if (frozenHere) {
      severity = "critical";
      headline = "This issuer has frozen your line specifically. Market trading is blocked; direct issuer redemption may remain possible.";
    } else if (posture.noFreeze) {
      severity = "info";
      headline = "NoFreeze prevents individual trust-line freezes. The issuer can still enable irreversible GlobalFreeze.";
    } else if (posture.requireAuth) {
      severity = "warn";
      headline = "Issuer requires per-holder authorisation and can still freeze.";
    } else if (posture.unreadable) {
      severity = "warn";
      headline = "Issuer account could not be read; freeze posture is unknown.";
    }

    exposures.push({
      issuer,
      domain: posture.domain,
      currencies: [...new Set(issuerLines.map((line) => line.currency))],
      balance,
      assets: [...assets.values()],
      posture,
      severity,
      headline,
    });
  }

  const rank: Record<Severity, number> = { critical: 0, warn: 1, info: 2, ok: 3 };
  return exposures.sort(
    (a, b) => rank[a.severity] - rank[b.severity] || b.balance - a.balance
  );
}

/** Scope market arithmetic to the original per-currency amounts. Never
 * duplicate a mixed-currency issuer total across every market. */
export function liquidityPositions(exposures: IssuerExposure[]): Array<{ exposure: IssuerExposure; currency: string }> {
  return exposures.flatMap((exposure) => {
    const assets = exposure.assets ?? (exposure.currencies.length === 1
      ? [{ currency: exposure.currencies[0], balance: exposure.balance, frozen: exposure.frozen === true }]
      : []);
    return assets.filter((asset) => Number.isFinite(asset.balance) && asset.balance > 0).map((asset) => ({
      currency: asset.currency,
      exposure: { ...exposure, currencies: [asset.currency], balance: asset.balance, assets: [asset], frozen: asset.frozen },
    }));
  });
}

export function issuerFindings(exposures: IssuerExposure[]): Finding[] {
  const findings: Finding[] = [];
  const frozen = exposures.filter((e) => e.severity === "critical");
  const freezable = exposures.filter(
    (e) => e.severity !== "ok" && !e.posture.noFreeze && !e.posture.globalFreeze
  );
  const fees = exposures.filter((e) => e.posture.transferRateBps > 0);

  if (frozen.length > 0) {
    findings.push({
      id: "frozen",
      severity: "critical",
      title: `${frozen.length} position${frozen.length === 1 ? "" : "s"} immobilised`,
      detail:
        "An issuer has frozen these balances. Normal market exits are blocked while the flag stands. Direct issuer redemption is separate and may remain possible, depending on the freeze type.",
      action: "Treat as unavailable in liquidity reporting and contact the issuer.",
    });
  }

  if (freezable.length > 0) {
    findings.push({
      id: "freezable",
      severity: "warn",
      title: `${freezable.length} issuer${freezable.length === 1 ? "" : "s"} retain freeze rights`,
      detail: "These issuers retain individual trust-line freeze rights. GlobalFreeze also remains possible, including for issuers that set NoFreeze.",
      action: "Assess individual and global freeze powers separately; do not aggregate unlike currencies as one value.",
    });
  }

  if (fees.length > 0) {
    findings.push({
      id: "transfer-fee",
      severity: "info",
      title: `${fees.length} issuer${fees.length === 1 ? "" : "s"} charge a transfer fee`,
      detail: fees
        .map((e) => `${e.currencies.join("/")}: ${(e.posture.transferRateBps / 100).toFixed(2)}%`)
        .join(" · "),
      action: "Model the fee into redemption cost; it applies on every hop.",
    });
  }

  if (findings.length === 0 && exposures.length > 0) {
    findings.push({
      id: "global-freeze-risk",
      severity: "info",
      title: "No individual freeze rights observed",
      detail: "NoFreeze does not prevent an issuer enabling irreversible GlobalFreeze. Existing balances still carry that risk.",
    });
  }

  return findings;
}

/* ── 2 · Travel Rule (FATF Recommendation 16) ────────────────────── */

export type TravelRuleConfig = {
  /** Fiat threshold above which originator/beneficiary data is required. */
  thresholdFiat: number;
  currency: string;
  /** Operator-supplied reference rate. There is no price feed here. */
  xrpRate: number;
};

export const TRAVEL_RULE_PRESETS = [
  { label: "FATF / EU", thresholdFiat: 1000, currency: "EUR" },
  { label: "United States", thresholdFiat: 3000, currency: "USD" },
  { label: "Singapore", thresholdFiat: 1500, currency: "SGD" },
  { label: "Switzerland", thresholdFiat: 1000, currency: "CHF" },
] as const;

export type TravelRuleHit = {
  hash: string;
  date: string;
  direction: WalletTransaction["direction"];
  counterparty: string;
  amountXrp: number;
  amountFiat: number;
  /**
   * Whether a counterparty record is held for this transfer.
   *
   * Three states, not a boolean, because "we looked and found nothing"
   * and "nobody gave us anything to look in" are different claims and
   * only one of them is a compliance finding.
   *
   * NOSHASHI holds no counterparty identity records of its own and
   * deliberately maintains no such list, so unless a caller supplies
   * one this is `not-evaluated`. Reporting that as `missing` would be
   * asserting a Travel Rule gap that was never assessed.
   */
  counterpartyRecord: "held" | "missing" | "not-evaluated";
};

export type TravelRuleReport = {
  threshold: TravelRuleConfig;
  thresholdXrp: number;
  inScope: TravelRuleHit[];
  totalConsidered: number;
  /**
   * In-scope transfers checked against supplied records and not found.
   * Zero when no records were supplied — an unchecked transfer is not
   * an unresolved one.
   */
  unresolved: number;
  /** In-scope transfers that could not be checked at all. */
  notEvaluated: number;
  /** Whether the caller supplied any counterparty records to check against. */
  recordsSupplied: boolean;
};

export function analyseTravelRule(
  transactions: WalletTransaction[],
  config: TravelRuleConfig,
  knownCounterparties: Set<string> = new Set()
): TravelRuleReport {
  const thresholdXrp = config.xrpRate > 0 ? config.thresholdFiat / config.xrpRate : Infinity;
  // An empty set is the default and means the caller supplied nothing,
  // not that they supplied an empty register.
  const recordsSupplied = knownCounterparties.size > 0;

  const inScope: TravelRuleHit[] = [];
  let considered = 0;

  for (const entry of transactions) {
    if (entry.amountXrp === undefined || entry.amountXrp <= 0) continue;
    // Only value transfers between parties are in scope.
    if (entry.direction === "cross") continue;
    considered += 1;
    if (entry.amountXrp < thresholdXrp) continue;

    inScope.push({
      hash: entry.hash,
      date: entry.date,
      direction: entry.direction,
      counterparty: entry.counterparty,
      amountXrp: entry.amountXrp,
      amountFiat: entry.amountXrp * config.xrpRate,
      counterpartyRecord: !recordsSupplied
        ? "not-evaluated"
        : knownCounterparties.has(entry.counterparty)
          ? "held"
          : "missing",
    });
  }

  inScope.sort((a, b) => b.amountXrp - a.amountXrp);

  return {
    threshold: config,
    thresholdXrp,
    inScope,
    totalConsidered: considered,
    unresolved: inScope.filter((hit) => hit.counterpartyRecord === "missing").length,
    notEvaluated: inScope.filter((hit) => hit.counterpartyRecord === "not-evaluated").length,
    recordsSupplied,
  };
}

/* ── 3 · Counterparty concentration ──────────────────────────────── */

export type Counterparty = {
  address: string;
  transfers: number;
  volumeXrp: number;
  /** Share of total transferred volume, 0–100. */
  sharePct: number;
  inbound: number;
  outbound: number;
};

export type ConcentrationReport = {
  counterparties: Counterparty[];
  totalVolumeXrp: number;
  /** Share held by the single largest counterparty. */
  topSharePct: number;
  /** Herfindahl-Hirschman Index, 0–10,000. Above 2,500 is concentrated. */
  hhi: number;
};

export function analyseConcentration(
  transactions: WalletTransaction[]
): ConcentrationReport {
  const byParty = new Map<string, Counterparty>();
  let total = 0;

  for (const entry of transactions) {
    const amount = entry.amountXrp ?? 0;
    if (amount <= 0 || !entry.counterparty || entry.counterparty === "—") continue;

    total += amount;
    const existing = byParty.get(entry.counterparty) ?? {
      address: entry.counterparty,
      transfers: 0,
      volumeXrp: 0,
      sharePct: 0,
      inbound: 0,
      outbound: 0,
    };
    existing.transfers += 1;
    existing.volumeXrp += amount;
    if (entry.direction === "in") existing.inbound += amount;
    if (entry.direction === "out") existing.outbound += amount;
    byParty.set(entry.counterparty, existing);
  }

  const counterparties = [...byParty.values()];
  for (const party of counterparties) {
    party.sharePct = total > 0 ? (party.volumeXrp / total) * 100 : 0;
  }
  counterparties.sort((a, b) => b.volumeXrp - a.volumeXrp);

  // HHI is the standard regulatory measure of concentration.
  const hhi = counterparties.reduce(
    (sum, party) => sum + party.sharePct * party.sharePct,
    0
  );

  return {
    counterparties,
    totalVolumeXrp: total,
    topSharePct: counterparties[0]?.sharePct ?? 0,
    hhi: Math.round(hhi),
  };
}

export function concentrationFindings(report: ConcentrationReport): Finding[] {
  if (report.counterparties.length === 0) return [];
  const findings: Finding[] = [];

  if (report.hhi > 2500) {
    findings.push({
      id: "hhi",
      severity: report.hhi > 5000 ? "critical" : "warn",
      title: `Concentrated counterparty book (HHI ${report.hhi.toLocaleString()})`,
      detail: `Above 2,500 is treated as concentrated under standard competition analysis; above 5,000 is highly concentrated. The largest single counterparty carries ${report.topSharePct.toFixed(1)}% of transferred volume.`,
      action: "Diversify settlement counterparties or document the concentration as accepted risk.",
    });
  }

  const dominant = report.counterparties.filter((party) => party.sharePct >= 25);
  if (dominant.length > 0) {
    findings.push({
      id: "dominant",
      severity: "warn",
      title: `${dominant.length} counterparty at or above 25% of volume`,
      detail:
        "A counterparty failure, freeze or sanctions designation at this share would be a material event for the book rather than an inconvenience.",
      action: "Confirm each dominant counterparty is attested and screened.",
    });
  }

  return findings;
}
