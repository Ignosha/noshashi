// node dossier.mjs observation.json > dossier.json
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const raw = readFileSync(process.argv[2], "utf8");
const observation = JSON.parse(raw);
for (const key of ["network", "issuer", "currency", "ledger_index", "ledger_hash", "observed_at", "source", "finding", "evidence"]) {
  if (observation[key] == null || observation[key] === "") throw new Error("Missing " + key);
}
if (observation.network !== "mainnet" || !Number.isSafeInteger(observation.ledger_index) || observation.ledger_index <= 0 ||
    !/^[A-F0-9]{64}$/i.test(observation.ledger_hash) || !Number.isFinite(Date.parse(observation.observed_at))) {
  throw new Error("A mainnet ledger index, hash and observation time are required");
}
// Hash the exact included UTF-8 string so reviewers can reproduce the digest.
const sha256 = createHash("sha256").update(raw, "utf8").digest("hex");
console.log(JSON.stringify({ schema: "noshashi.observation/1", sha256, observation_utf8: raw }, null, 2));
