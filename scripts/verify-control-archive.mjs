#!/usr/bin/env node
import { createPublicKey } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  verifyControlEvidenceAttestation,
  verifyEvidenceAttestation,
} from "./evidence-receipt.mjs";

const MAX_ARCHIVE_BYTES = 65_536;
const MAX_KEY_BYTES = 16_384;

function verifiedResult(archive, receipt) {
  return {
    schema: "noshashi.control-archive-verification.research.v0",
    status: "VERIFIED_EVIDENCE",
    authorizationGranted: false,
    transactionHash: receipt.evidence.hash,
    ledgerHash: receipt.evidence.ledgerHash,
    ledgerIndex: receipt.evidence.ledgerIndex,
    evidenceDigest: receipt.evidenceDigest,
    keyId: archive.controlAttestation.keyId,
    notice:
      "Both detached signatures match the supplied trusted key and the archived transaction-bound controls. This authenticates evidence, not an approval, legal conclusion, or current ledger state.",
  };
}

/**
 * Verify an archived composed case result using a public key obtained through
 * an independent trust channel. The surrounding case snapshot is not signed,
 * so it must never be treated as an authenticated approval.
 */
export function verifyControlArchive(archive, trustedPublicKey) {
  try {
    if (
      !archive ||
      archive.schema !== "noshashi.case-ledger-controls.research.v0" ||
      archive.verdict !== "HOLD" ||
      archive.authorizationGranted !== false ||
      archive.controlEvidenceAuthenticated !== false ||
      !archive.caseReview ||
      !archive.controls ||
      !archive.controlAttestation
    )
      return null;
    const receipt = archive.caseReview.receipt;
    const transactionAttestation = archive.caseReview.evidenceAttestation;
    if (
      !verifyEvidenceAttestation(receipt, transactionAttestation, trustedPublicKey) ||
      !verifyControlEvidenceAttestation(
        receipt,
        archive.controls,
        archive.controlAttestation,
        trustedPublicKey,
      ) ||
      transactionAttestation.keyId !== archive.controlAttestation.keyId
    )
      return null;
    return verifiedResult(archive, receipt);
  } catch {
    return null;
  }
}

function parseArgs(args) {
  if (!args.length || args.includes("--help") || args.includes("help"))
    return { help: true };
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    const option = args[index];
    const value = args[index + 1];
    if (
      !["--input", "--public-key"].includes(option) ||
      !value ||
      value.startsWith("--") ||
      options[option]
    )
      throw new Error("Unknown, duplicate, or incomplete option. Use --help.");
    options[option] = value;
  }
  if (!options["--input"] || !options["--public-key"])
    throw new Error("Supply --input ARCHIVE.json and --public-key TRUSTED.pem.");
  return options;
}

async function boundedRead(path, limit, label) {
  const value = await readFile(path);
  if (value.byteLength > limit) throw new Error(`${label} is too large.`);
  return value;
}

export async function main(args) {
  const options = parseArgs(args);
  if (options.help)
    return {
      help:
        "node scripts/verify-control-archive.mjs --input ARCHIVE.json --public-key TRUSTED.pem\nThe PEM must come from an independent trusted channel. Verification is read-only and never grants approval.",
    };
  const [archiveBytes, keyBytes] = await Promise.all([
    boundedRead(options["--input"], MAX_ARCHIVE_BYTES, "Archive"),
    boundedRead(options["--public-key"], MAX_KEY_BYTES, "Public key"),
  ]);
  let archive;
  let trustedPublicKey;
  try {
    archive = JSON.parse(archiveBytes.toString("utf8"));
    const pem = keyBytes.toString("utf8").trim();
    const match = /^-----BEGIN PUBLIC KEY-----\s+([A-Za-z0-9+/=\s]+)-----END PUBLIC KEY-----$/.exec(pem);
    if (!match) throw new Error("Expected one public key.");
    const body = match[1].replace(/\s/g, "");
    trustedPublicKey = createPublicKey({
      key: Buffer.from(body, "base64"), format: "der", type: "spki",
    });
    if (trustedPublicKey.export({ format: "der", type: "spki" }).toString("base64") !== body)
      throw new Error("Noncanonical public key.");
  } catch {
    throw new Error("Archive JSON or trusted public key is invalid.");
  }
  if (trustedPublicKey.asymmetricKeyType !== "ed25519")
    throw new Error("Trusted public key must be Ed25519.");
  const result = verifyControlArchive(archive, trustedPublicKey);
  if (!result) throw new Error("Evidence verification failed closed.");
  return result;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main(process.argv.slice(2))
    .then((result) =>
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`),
    )
    .catch((error) => {
      process.stderr.write(`${String(error.message)}\n`);
      process.exitCode = 1;
    });
}
