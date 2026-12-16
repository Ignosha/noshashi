/** Sandbox wallet adapter boundary. No key custody, signing or submission. */
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { isValidClassicAddress } from "../../api/_lib/classic-address.js";
import { canonical, RECEIPT_VERSION, sha256, signingHash } from "./guard.ts";
import { verifyTrustedHybridEvidence, verifyTrustedHybridPassport,
  type HybridEvidenceProof, type HybridPassport, type TrustedHybridPair } from "./hybrid-passport.ts";
import { privateDatabase } from "./secure-files.ts";

type Payment = Record<string, unknown>;
type Beneficiary = {
  schema: "noshashi.protect.beneficiary/1";
  issuer: string;
  audience: string;
  reference: string;
  network: "xrpl-mainnet";
  destination: string;
  tag: number | null;
  claim: "provider_record_matches";
  issuedAt: number;
  expiresAt: number;
};
type Signed<T> = { value: T; proof: HybridEvidenceProof };
export type Intent = {
  schema: "noshashi.protect.xrpl-intent/1";
  id: string;
  audience: string;
  network: "xrpl-mainnet";
  payment: Payment;
  beneficiaryHash: string;
  policyHash: string;
  issuedAt: number;
  expiresAt: number;
};
export type Trial = {
  audience: string;
  issuer: string;
  policyHash: string;
  ledgerIndex: number;
  ledgerHash: string;
  intentKeys: TrustedHybridPair[];
  beneficiaryKeys: TrustedHybridPair[];
  guardKeys: TrustedHybridPair[];
  revoked: ReadonlySet<string>;
};
export type Bundle = { intent: Signed<Intent>; beneficiary: Signed<Beneficiary>; passport: HybridPassport };
const id = /^[A-Za-z0-9_-]{1,80}$/;
const identifier = (v: unknown) => typeof v === "string" && id.test(v);
const uint = (v: unknown, min = 0): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= 0xffffffff;
const validWindow = (v: Intent | Beneficiary, now: number, duration: number) =>
  Number.isSafeInteger(v.issuedAt) && Number.isSafeInteger(v.expiresAt) && v.issuedAt <= now &&
  now < v.expiresAt && v.expiresAt - v.issuedAt <= duration;
const active = (pairs: TrustedHybridPair[]) => pairs.filter(pair => pair.status === "active");
const allowed = new Set(["TransactionType", "Account", "Destination", "DestinationTag", "Amount", "Fee",
  "Sequence", "TicketSequence", "LastLedgerSequence", "Flags", "SigningPubKey"]);

function directPayment(tx: Payment, ledger: number) {
  const amount = tx.Amount;
  const xrp = typeof amount === "string" && /^[1-9][0-9]{0,17}$/.test(amount) && BigInt(amount) <= 100000000000000000n;
  const token = amount as Record<string, unknown> | null;
  const rlusd = token && typeof token === "object" && Object.keys(token).length === 3 &&
    token.currency === "524C555344000000000000000000000000000000" && token.issuer === "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De" &&
    typeof token.value === "string" && /^(0|[1-9][0-9]{0,15})(\.[0-9]{0,14}[1-9])?$/.test(token.value) &&
    token.value !== "0" && token.value.replace(".", "").length <= 16;
  return Object.keys(tx).every(key => allowed.has(key)) && tx.TransactionType === "Payment" &&
    isValidClassicAddress(tx.Account) && isValidClassicAddress(tx.Destination) && tx.Account !== tx.Destination &&
    (tx.DestinationTag === undefined || uint(tx.DestinationTag)) && (xrp || rlusd) &&
    typeof tx.Fee === "string" && /^[1-9][0-9]{0,5}$/.test(tx.Fee) &&
    (tx.Flags === undefined || tx.Flags === 0 || tx.Flags === 0x80000000) &&
    (tx.Sequence === 0 ? uint(tx.TicketSequence, 1) : uint(tx.Sequence, 1) && tx.TicketSequence === undefined) &&
    uint(tx.LastLedgerSequence, ledger + 1) && tx.LastLedgerSequence <= ledger + 20 &&
    typeof tx.SigningPubKey === "string" && /^(ED|02|03)[A-F0-9]{64}$/.test(tx.SigningPubKey);
}

/** Caller supplies independently trusted context. Treat every exception as a hold. */
export function inspectHandoff(bundle: Bundle, candidate: Payment, trial: Trial) {
  return inspectAt(bundle, candidate, trial, Date.now());
}

function inspectAt(bundle: Bundle, candidate: Payment, trial: Trial, now: number) {
  const { intent, beneficiary, passport } = bundle;
  const i = intent.value, b = beneficiary.value, r = passport.receipt;
  if (!identifier(trial.audience) || !identifier(trial.issuer) || !uint(trial.ledgerIndex, 1) ||
      !/^[a-f0-9]{64}$/.test(trial.policyHash) || !/^[A-F0-9]{64}$/.test(trial.ledgerHash) ||
      !verifyTrustedHybridEvidence("xrpl-payment-intent", i, intent.proof, active(trial.intentKeys), trial.revoked) ||
      !verifyTrustedHybridEvidence("beneficiary-binding", b, beneficiary.proof, active(trial.beneficiaryKeys), trial.revoked) ||
      !verifyTrustedHybridPassport(passport, active(trial.guardKeys), trial.revoked)) throw new Error("HOLD: untrusted evidence");
  const identities = [intent.proof.keyIds, beneficiary.proof.keyIds, passport.keyIds];
  if (new Set(identities.flatMap(pair => [pair.ed25519, pair.mlDsa65])).size !== 6) throw new Error("HOLD: independent evidence keys required");
  if (i.schema !== "noshashi.protect.xrpl-intent/1" || i.network !== "xrpl-mainnet" || !identifier(i.id) ||
      i.audience !== trial.audience || i.policyHash !== trial.policyHash || !validWindow(i, now, 120000) ||
      !directPayment(candidate, trial.ledgerIndex) || canonical(candidate) !== canonical(i.payment)) throw new Error("HOLD: intent drift or expiry");
  if (b.schema !== "noshashi.protect.beneficiary/1" || b.network !== i.network || b.audience !== i.audience ||
      b.issuer !== trial.issuer || !identifier(b.reference) || b.claim !== "provider_record_matches" ||
      b.destination !== candidate.Destination || b.tag !== (candidate.DestinationTag ?? null) ||
      !validWindow(b, now, 86400000) || b.issuedAt > i.issuedAt || i.beneficiaryHash !== sha256(canonical(b))) {
    throw new Error("HOLD: beneficiary record unavailable or changed");
  }
  const time = Date.parse(r.decidedAt);
  if (r.version !== RECEIPT_VERSION || r.networkId !== 0 || r.mode !== "enforce" || r.action !== "APPROVE" || passport.assessedAction !== "APPROVE" ||
      !Number.isFinite(time) || time < i.issuedAt || time > now || now - time > 30000 ||
      r.requestId !== sha256(canonical(i)) || r.policyHash !== trial.policyHash || r.ledgerHash !== trial.ledgerHash || r.ledgerIndex !== trial.ledgerIndex ||
      r.account !== candidate.Account || r.destination !== candidate.Destination || r.transactionType !== "Payment" ||
      r.signingHash !== signingHash(candidate)) throw new Error("HOLD: passport mismatch or stale observation");
  return { status: "EVIDENCE_MATCH" as const, authorizationGranted: false as const, intentId: i.id,
    signingHash: r.signingHash as string, receiptHash: passport.receiptHash };
}

// Provision once. Never initialize on the request path. Reuse is denied even
// after process restart. A lost store requires operator recovery.
export function initializeHandoffStore(path: string) {
  if (existsSync(path)) throw new Error("Handoff store already exists");
  const db = new DatabaseSync(privateDatabase(path, false));
  try { db.exec("CREATE TABLE consumed (intent TEXT PRIMARY KEY, payment TEXT UNIQUE NOT NULL) STRICT"); }
  finally { db.close(); }
}

export function recordShadowHandoff(path: string, bundle: Bundle, candidate: Payment, trial: Trial) {
  const db = new DatabaseSync(privateDatabase(path, true));
  try {
    db.exec(`PRAGMA synchronous=FULL;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS recorded (intent TEXT PRIMARY KEY REFERENCES consumed(intent),
        evidence TEXT NOT NULL, recorded_at INTEGER NOT NULL) STRICT;`);
    const now = Date.now();
    const result = inspectAt(bundle, candidate, trial, now);
    const identity = sha256(canonical([trial.audience, result.intentId]));
    const inserted = db.prepare("INSERT OR IGNORE INTO consumed VALUES (?, ?)").run(
      identity, sha256(result.signingHash));
    if (inserted.changes !== 1) throw new Error("HOLD: duplicate handoff");
    db.prepare("INSERT INTO recorded VALUES (?, ?, ?)").run(identity, sha256(canonical(bundle)), now);
    db.exec("COMMIT");
    return result;
  } finally { db.close(); }
}

/** Historical observations never refresh the original handoff or permit replay.
 * The local timestamp is operational evidence, not a trusted timestamp service.
 */
export function readRecordedHandoff(path: string, bundle: Bundle, trial: Trial) {
  const db = new DatabaseSync(privateDatabase(path, true), { readOnly: true });
  try {
    const key = sha256(canonical([trial.audience, bundle.intent.value.id]));
    const row = db.prepare(`SELECT payment, evidence, recorded_at FROM consumed
      JOIN recorded USING(intent) WHERE intent=?`).get(key);
    if (!row || row.evidence !== sha256(canonical(bundle)) || typeof row.recorded_at !== "number" ||
        !Number.isSafeInteger(row.recorded_at) || row.recorded_at > Date.now()) throw new Error("HOLD: no matching recorded handoff");
    const result = inspectAt(bundle, bundle.intent.value.payment, trial, row.recorded_at);
    if (row.payment !== sha256(result.signingHash)) throw new Error("HOLD: inconsistent handoff record");
    return { ...result, recordedAt: row.recorded_at };
  } finally { db.close(); }
}
