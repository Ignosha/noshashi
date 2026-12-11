import { createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { request } from "node:http";
import { isAbsolute } from "node:path";
import type { EvidencePurpose, HybridEvidenceSigner } from "./hybrid-passport.ts";

export type ManagedSignerConfig = {
  socketPath: string;
  institution: string;
  keyPairRef: string;
  ed25519PublicKey: string;
  mlDsa65PublicKey: string;
  timeoutMs?: number;
};

const identifier = /^[A-Za-z0-9._-]{1,80}$/;

function signatureBytes(value: unknown, length: number) {
  if (typeof value !== "string" || value.length !== Math.ceil(length * 8 / 6) || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Invalid signer response");
  const bytes = Buffer.from(value, "base64url");
  if (bytes.length !== length || bytes.toString("base64url") !== value) throw new Error("Invalid signer response");
  return bytes;
}

/** Connector to an institution-operated broker with independent custody. The app verifies both results locally. */
export function managedHybridSigner(config: ManagedSignerConfig): HybridEvidenceSigner {
  const { socketPath, institution, keyPairRef, timeoutMs = 3000 } = config;
  if (typeof socketPath !== "string" || !isAbsolute(socketPath) || socketPath.includes("\0") ||
      typeof institution !== "string" || !identifier.test(institution) || typeof keyPairRef !== "string" || !identifier.test(keyPairRef) ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 5000) throw new Error("Invalid managed signer configuration");
  const publicKeys = {
    ed25519: createPublicKey(readFileSync(config.ed25519PublicKey)),
    mlDsa65: createPublicKey(readFileSync(config.mlDsa65PublicKey)),
  };
  if (publicKeys.ed25519.asymmetricKeyType !== "ed25519" || String(publicKeys.mlDsa65.asymmetricKeyType) !== "ml-dsa-65") {
    throw new Error("Managed signer requires Ed25519 and ML-DSA-65 public keys");
  }
  type Purpose = EvidencePurpose | "protection-passport-v2";
  async function sign(purpose: Purpose, input: Buffer) {
    if (purpose === "protection-passport-v2" ? input.length > 65_536 : input.length !== 64) throw new Error("Invalid managed signer input");
    const body = JSON.stringify({ schema: "noshashi.protect.signer/1", institution, keyPairRef, purpose, message: input.toString("base64url") });
    const raw = await new Promise<string>((resolve, reject) => {
      const fail = () => reject(new Error("Managed evidence signer unavailable"));
      const req = request({ socketPath, path: "/v1/hybrid-sign", method: "POST", agent: false,
        signal: AbortSignal.timeout(timeoutMs), headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, response => {
        if (response.statusCode !== 200) { fail(); response.destroy(); return; }
        const chunks: Buffer[] = [];
        let length = 0;
        response.on("data", (chunk: Buffer) => {
          length += chunk.length;
          if (length > 8192) { fail(); response.destroy(); }
          else chunks.push(chunk);
        });
        response.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        response.on("aborted", fail);
        response.on("error", fail);
      });
      req.on("error", fail);
      req.end(body);
    });
    const result = JSON.parse(raw);
    return { ed25519: signatureBytes(result.ed25519, 64), mlDsa65: signatureBytes(result.mlDsa65, 3309) };
  }
  return { publicKeys, signDigest: (digest, purpose) => sign(purpose, digest), signPassport: payload => sign("protection-passport-v2", payload) };
}
