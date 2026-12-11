import { comparePaymentAmounts } from "../../api/_lib/settlement-exceptions.js";
import { canonical, sha256 } from "./guard.ts";
import type { MonitorEvent, Payment } from "./monitor-store.ts";

export const uuidPattern = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}";
const uuid = new RegExp(`^${uuidPattern}$`);
const hash = /^[a-f0-9]{64}$/i;
const dispositions = ["internal_credit_confirmed", "separate_legitimate_payments", "resolved_externally", "invalid_request"] as const;
type Disposition = typeof dispositions[number];
export type Investigation = { kind: "suspected_duplicate" | "missing_deposit"; watchIds: string[] };
export type CaseUpdate = { revision: number } & ({ action: "review" | "refresh" } | { action: "close"; disposition: Disposition });
export class InvalidInvestigation extends Error {}
export class InvestigationConflict extends Error {}
export class InvestigationNotFound extends Error {}

type WatchedPayment = {
  id: string;
  payment: Payment;
  intervalMs: number;
  lastCheckedAt: number | null;
  active: boolean;
  event: MonitorEvent | null;
};

export function parseInvestigation(body: unknown): Investigation {
  const value = body as Partial<Investigation> | null;
  if (!value || !["suspected_duplicate", "missing_deposit"].includes(value.kind ?? "") ||
      !Array.isArray(value.watchIds) || value.watchIds.length > 8 ||
      (value.kind === "missing_deposit" ? value.watchIds.length !== 1 : value.watchIds.length < 2) ||
      value.watchIds.some(id => typeof id !== "string" || !uuid.test(id)) ||
      new Set(value.watchIds).size !== value.watchIds.length || Object.keys(value).some(key => key !== "kind" && key !== "watchIds")) {
    throw new InvalidInvestigation("Supply one watch for a missing deposit or two to eight distinct watches for a suspected duplicate");
  }
  return { kind: value.kind!, watchIds: [...value.watchIds].sort() };
}

export function parseCaseUpdate(body: unknown): CaseUpdate {
  const value = body as Partial<{ revision: number; action: string; disposition: Disposition }> | null;
  if (!value || typeof value.revision !== "number" || !Number.isSafeInteger(value.revision) || value.revision < 1 ||
      Object.keys(value).some(key => !["revision", "action", "disposition"].includes(key))) throw new InvalidInvestigation("A valid case revision is required");
  const { action, disposition, revision } = value;
  if (action === "close" && disposition && dispositions.includes(disposition)) return { action, disposition, revision };
  if ((action === "review" || action === "refresh") && disposition === undefined) return { action, revision };
  throw new InvalidInvestigation("Invalid recovery case action or disposition");
}

function sameExpectation(a: Payment["expectation"], b: Payment["expectation"]) {
  const { expected_amount: left, ...first } = a;
  const { expected_amount: right, ...second } = b;
  return canonical(first) === canonical(second) && comparePaymentAmounts(left, right) === 0;
}

function evidence(watch: WatchedPayment, networkId: number, now: number) {
  const { event, lastCheckedAt } = watch;
  const current = watch.active && lastCheckedAt !== null && lastCheckedAt <= now && now - lastCheckedAt <= Math.min(2 * watch.intervalMs, 1_800_000);
  const corroborated = !!event && lastCheckedAt !== null && event.observedAt <= lastCheckedAt && event.networkId === networkId && event.subscriptionId === watch.id &&
    event.status !== "UNRESOLVED" && [event.ledgerHash, event.observationHash, event.receiptHash].every(value => !!value && hash.test(value));
  return {
    watchId: watch.id,
    transactionHash: watch.payment.hash,
    lastCheckedAt,
    observationState: !watch.active ? "WATCH_INACTIVE" : !event || lastCheckedAt === null ? "AWAITING_OBSERVATION" :
      !current ? "STALE" : !corroborated ? "UNRESOLVED" : "CURRENT_CORROBORATED",
    observation: event,
  };
}

const nextActions = {
  HOLD: ["Keep the case under review and refresh the linked observations after the next poll."],
  POSSIBLE_DUPLICATE: ["Compare the distinct ledger transactions against the internal invoice and credit journal.", "Escalate through the institution's authorized operations channel before any further payment or refund."],
  LEDGER_MATCH_CREDIT_UNCONFIRMED: ["Trace the deposit through the internal credit journal and verify the destination and tag with the receiving institution."],
  LEDGER_EXCEPTION: ["Review the linked settlement findings and verify the expected amount, asset, destination and tag before taking action."],
} as const;

export function assessInvestigation(input: Investigation, watches: WatchedPayment[], networkId: number, now: number) {
  const expectation = watches[0].payment.expectation;
  if (!watches.every(watch => sameExpectation(watch.payment.expectation, expectation))) {
    throw new InvalidInvestigation("All watches must have the same asserted invoice, destination, tag, asset, amount and optional source");
  }
  const observations = watches.map(watch => evidence(watch, networkId, now));
  const groups = new Map<string, typeof observations>();
  for (const observation of observations) {
    const group = groups.get(observation.transactionHash) ?? [];
    group.push(observation);
    groups.set(observation.transactionHash, group);
  }
  const matchingHashes = [...groups].filter(([, group]) => group.every(item => item.observationState === "CURRENT_CORROBORATED" &&
    item.observation?.status === "MATCHED" && item.observation.ledgerHash === group[0].observation?.ledgerHash &&
    item.observation.observationHash === group[0].observation?.observationHash)).map(([id]) => id).sort();
  let outcome: keyof typeof nextActions = "HOLD";
  if (input.kind === "suspected_duplicate" && matchingHashes.length >= 2) outcome = "POSSIBLE_DUPLICATE";
  if (input.kind === "missing_deposit" && observations[0].observationState === "CURRENT_CORROBORATED") {
    outcome = matchingHashes.length ? "LEDGER_MATCH_CREDIT_UNCONFIRMED" : "LEDGER_EXCEPTION";
  }
  const assessment = {
    schema: "noshashi.protect.recovery-assessment/1", networkId, evaluatedAt: now, outcome,
    assertedExpectation: expectation, observations, matchingHashes, nextActions: nextActions[outcome], authorizationGranted: false as const,
    limitation: "Limited to the linked watches and caller-asserted invoice. Credit posting and recovery outcomes require separate institutional evidence.",
  };
  return { ...assessment, assessmentHash: sha256(canonical(assessment)) };
}

export type RecoveryCase = {
  schema: "noshashi.protect.recovery-case/1";
  id: string;
  revision: number;
  investigation: Investigation;
  state: "OPEN" | "UNDER_REVIEW" | "CLOSED";
  disposition: Disposition | null;
  update: { action: "open" | CaseUpdate["action"]; credentialId: string; at: number };
  assessment: ReturnType<typeof assessInvestigation>;
  authorizationGranted: false;
};
