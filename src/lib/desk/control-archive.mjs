import { assertReceiptEligibility, canonicalEvidence, CONTROLS_SCHEMA, controlEvidencePayload } from "../../../supabase/functions/_shared/control-evidence-contract.mjs";

const bytes = new TextEncoder();
const hex = (buffer) => Array.from(new Uint8Array(buffer), (n) => n.toString(16).padStart(2, "0")).join("");
const digest = async (data) => hex(await crypto.subtle.digest("SHA-256", data));
const decode = (value) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));

// Settings covered by the control signature. Older archives lack the last two.
const RECORDED = ["requireDestinationTag", "issuerGlobalFreeze", "issuerRequireAuth", "trustLineFrozen",
  "trustLineAuthorized", "issuerDeepFrozen", "holderDeepFrozen", "destinationDepositAuth", "issuerAllowClawback"];

export async function verifyControlArchiveFiles(archiveFile, publicKeyFile) {
  try {
    if (archiveFile.size > 65_536 || publicKeyFile.size > 16_384) return null;
    const archive = JSON.parse(await archiveFile.text());
    const pem = (await publicKeyFile.text()).trim();
    const match = /^-----BEGIN PUBLIC KEY-----\s+([A-Za-z0-9+/=\s]+)-----END PUBLIC KEY-----$/.exec(pem);
    if (!match || archive.schema !== "noshashi.case-ledger-controls.research.v0" ||
        archive.verdict !== "HOLD" || archive.authorizationGranted !== false ||
        archive.controlEvidenceAuthenticated !== false) return null;

    const { receipt, evidenceAttestation } = archive.caseReview;
    if (receipt.schema !== "noshashi.evidence-receipt.research.v0" ||
        receipt.digestAlgorithm !== "sha256" || receipt.signed !== false ||
        receipt.independentlyAuthenticated !== false) return null;
    assertReceiptEligibility(receipt.evidence);
    const transactionDigest = await digest(bytes.encode(canonicalEvidence(receipt.evidence)));
    if (transactionDigest !== receipt.evidenceDigest) return null;
    const controlDigest = await digest(bytes.encode(canonicalEvidence(controlEvidencePayload(receipt, archive.controls))));

    const body = match[1].replace(/\s/g, "");
    const spki = decode(body);
    if (btoa(String.fromCharCode(...spki)) !== body) return null;
    const key = await crypto.subtle.importKey("spki", spki, "Ed25519", false, ["verify"]);
    const keyId = await digest(spki);
    async function verify(envelope, schema, evidenceDigest) {
      if (!envelope || Object.keys(envelope).sort().join(",") !== "algorithm,keyId,schema,signature" ||
          envelope.schema !== schema || envelope.algorithm !== "Ed25519" || envelope.keyId !== keyId ||
          typeof envelope.signature !== "string" || !/^[A-Za-z0-9_-]{86}$/.test(envelope.signature)) return false;
      const signature = decode(envelope.signature.replace(/-/g, "+").replace(/_/g, "/"));
      const canonicalSignature = btoa(String.fromCharCode(...signature)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      if (canonicalSignature !== envelope.signature) return false;
      const payload = canonicalEvidence({ schema, algorithm: "Ed25519", keyId, evidenceDigest });
      return crypto.subtle.verify("Ed25519", key, signature, bytes.encode(payload));
    }
    if (!await verify(evidenceAttestation, "noshashi.evidence-attestation.research.v0", transactionDigest) ||
        !await verify(archive.controlAttestation, CONTROLS_SCHEMA, controlDigest)) return null;
    return { transactionHash: receipt.evidence.hash, ledgerIndex: receipt.evidence.ledgerIndex, keyId,
      controls: Object.fromEntries(RECORDED.map((name) =>
        [name, typeof archive.controls[name] === "boolean" ? archive.controls[name] : null])) };
  } catch {
    return null;
  }
}
