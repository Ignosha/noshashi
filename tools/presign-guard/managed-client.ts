import { randomUUID } from "node:crypto";
import { request } from "node:https";
import { ProtectRequestError, type Assessment, type Inventory, type Settlement, type SettlementInput, type Unsigned } from "./client.ts";
import type { Intent } from "./intent.ts";
import { canonical, extractDirect, sha256 } from "./guard.ts";
import { verifyTrustedHybridEvidence, verifyTrustedHybridPassport, type HybridPassport, type TrustedHybridPair } from "./hybrid-passport.ts";
import { assessCryptoInventory } from "./quantum-assurance.ts";

type Options = {
  baseUrl: string;
  ca: Buffer;
  cert: Buffer;
  key: Buffer;
  policyHash: string;
  pairs: readonly TrustedHybridPair[];
  revoked: ReadonlySet<string>;
  guardToken?: string;
  assuranceToken?: string;
  analystToken?: string;
};

function recent(timestamp: string, started: number) {
  const ms = Date.parse(timestamp);
  return Number.isFinite(ms) && ms >= started - 5000 && ms <= Date.now() + 5000 && Date.now() - ms < 60000;
}

/** Node-only mutual TLS transport. No redirects, token forwarding, or automatic retries. */
export function createManagedClient(options: Options) {
  const base = new URL(options.baseUrl);
  if (base.protocol !== "https:" || base.username || base.password || base.pathname !== "/" || base.hash || base.search ||
      !/^[a-f0-9]{64}$/.test(options.policyHash) || ![options.ca, options.cert, options.key].every(v => Buffer.isBuffer(v) && v.length)) {
    throw new Error("Managed origin, client identity, trust and policy pins required");
  }
  const active = () => options.pairs.filter(pair => pair.status === "active");
  function post(path: string, value: unknown, token?: string) {
    if (!token || !/^nshp_[A-Za-z0-9_-]{43}$/.test(token)) throw new Error("Evaluation token required");
    const body = Buffer.from(JSON.stringify(value));
    if (body.length > 1_000_000) throw new Error("Request exceeds Guard limit");
    return new Promise<unknown>((resolve, reject) => {
      const fail = () => reject(new Error("Managed Guard transport or response unavailable"));
      const req = request(new URL(path, base), {
        method: "POST", agent: false, signal: AbortSignal.timeout(25000), rejectUnauthorized: true,
        minVersion: "TLSv1.3", maxVersion: "TLSv1.3", ecdhCurve: "X25519MLKEM768",
        ca: options.ca, cert: options.cert, key: options.key,
        headers: { authorization: "Bearer " + token, "content-type": "application/json", "content-length": body.length },
      }, res => {
        if (res.statusCode !== 200) {
          const wait = res.headers["retry-after"];
          reject(new ProtectRequestError(res.statusCode ?? 0, wait && /^\d{1,6}$/.test(wait) ? Number(wait) : null));
          res.destroy();
          return;
        }
        const chunks: Buffer[] = [];
        let length = 0;
        res.on("error", fail);
        res.on("aborted", fail);
        res.on("data", (chunk: Buffer) => {
          length += chunk.length;
          if (length > 2_000_000) { fail(); res.destroy(); }
          else chunks.push(chunk);
        });
        res.on("end", () => {
          try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
          catch { fail(); }
        });
      });
      req.on("error", fail);
      req.end(body);
    });
  }
  async function diagnose(input: Unsigned, requestId: string): Promise<HybridPassport> {
    const { seen, findings } = extractDirect(input);
    if (!seen?.signingHash || findings.length || ("tx_blob" in input && "tx_json" in input)) throw new Error("One unsigned transaction required");
    const started = Date.now();
    const response = await post("/v1/protect/diagnose", { ...input, requestId }, options.guardToken) as { passport: HybridPassport };
    const { passport } = response;
    if (!verifyTrustedHybridPassport(passport, active(), options.revoked) || passport.receipt.requestId !== requestId ||
        passport.receipt.policyHash !== options.policyHash || passport.receipt.signingHash !== seen.signingHash ||
        !recent(passport.receipt.decidedAt, started)) throw new Error("Untrusted or mismatched passport");
    // Return only authenticated content. Unsigned outer remediation text is display-only.
    return passport;
  }
  return {
    async assess(inventory: Inventory): Promise<Assessment> {
      const input = structuredClone(inventory);
      const started = Date.now();
      const response = await post("/v1/protect/quantum/assess", input, options.assuranceToken) as Assessment;
      const { hybridEvidence, ...report } = response;
      if (!verifyTrustedHybridEvidence("quantum-assurance", report, hybridEvidence, active(), options.revoked) ||
          !recent(report.evaluatedAt, started) ||
          canonical(assessCryptoInventory(input, new Date(report.evaluatedAt))) !== canonical(report)) {
        throw new Error("Untrusted or mismatched inventory evidence");
      }
      return response;
    },
    // Separate scoped analyst credentials only. Evaluation tokens cannot reconcile.
    async reconcile(input: SettlementInput): Promise<Settlement> {
      const request = structuredClone(input);
      if (!request.expected_signing_hash || !request.expectation.source) throw new Error("Exact settlement binding required");
      const response = await post("/v1/protect/reconcile", request, options.analystToken) as Settlement;
      const { hybridEvidence, ...report } = response;
      const { receiptHash, ...body } = report;
      if (!hybridEvidence || !verifyTrustedHybridEvidence("settlement-reconciliation", report, hybridEvidence, active(), options.revoked) ||
          report.authorizationGranted !== false || receiptHash !== sha256(canonical(body)) ||
          report.schema !== "noshashi.protect.reconcile/1" || report.transaction_hash !== request.transaction_hash.toUpperCase() ||
          report.payment_binding?.network !== "xrpl-mainnet" ||
          report.payment_binding.expected_signing_hash !== request.expected_signing_hash.toUpperCase() ||
          canonical(report.expectation) !== canonical(request.expectation)) throw new Error("Untrusted or mismatched settlement");
      return response;
    },
    diagnose: (input: Unsigned) => diagnose(input, randomUUID()),
    diagnoseIntent: (intent: Intent) => diagnose({ tx_json: intent.payment }, sha256(canonical(intent))),
  };
}
