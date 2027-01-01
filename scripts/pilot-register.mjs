// Offline, one institution per private local database. No signing or payment authority.
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { closeSync, openSync, readFileSync, lstatSync } from "node:fs";
import { parsePilotJson, verifyDelivery } from "./pilot-verify.mjs";

function run([command, path, ...args]) {
  if (command === "init" && path && !args.length) {
    closeSync(openSync(path, "wx", 0o600));
    const db = new DatabaseSync(path);
    try {
      const id = randomUUID();
      db.exec("BEGIN IMMEDIATE; CREATE TABLE registry(id TEXT PRIMARY KEY) STRICT; " +
        "CREATE TABLE claims(hash TEXT PRIMARY KEY, delivery TEXT NOT NULL, key_id TEXT NOT NULL) STRICT");
      db.prepare("INSERT INTO registry VALUES (?)").run(id);
      db.exec("COMMIT");
      return {status:"INITIALIZED", id};
    } finally { db.close(); }
  }
  const checking = command === "check";
  if ((!checking && command !== "record") || !path || args.length !== 5) throw Error("INVALID_ARGUMENTS");
  const [id, folder, input, pem, fingerprint] = args;
  const instructions = parsePilotJson(readFileSync(input));
  const report = verifyDelivery(folder, instructions, readFileSync(pem, "utf8"), fingerprint);
  if (report.cases.some(c => !c.sourceRequired || c.outcome !== "MATCH" ||
      c.controlStatus === "UNKNOWN")) throw Error("REVIEW_REQUIRED");
  if (!lstatSync(path).isFile()) throw Error("INVALID_REGISTRY");
  const db = new DatabaseSync(path, {readOnly:checking});
  try {
    db.exec("PRAGMA busy_timeout=3000");
    db.exec(checking ? "BEGIN" : "PRAGMA synchronous=FULL; BEGIN IMMEDIATE");
    const ids = db.prepare("SELECT id FROM registry").all();
    if (ids.length !== 1 || ids[0].id !== id) throw Error("REGISTRY_MISMATCH");
    if (checking) {
      const find = db.prepare("SELECT delivery, key_id FROM claims WHERE hash = ?");
      for (const row of instructions.cases) {
        const claim = find.get(row.hash);
        if (!claim) throw Error("CLAIM_MISSING");
        if (claim.delivery !== report.deliveryId || claim.key_id !== report.keyId)
          throw Error("CLAIM_CONFLICT");
      }
      db.exec("COMMIT");
      return {status:"CLAIMS_CONFIRMED", count:report.cases.length};
    }
    const insert = db.prepare("INSERT INTO claims VALUES (?, ?, ?) ON CONFLICT(hash) DO NOTHING");
    for (const row of instructions.cases) {
      if (insert.run(row.hash, report.deliveryId, report.keyId).changes !== 1)
        throw Error("PAYMENT_ALREADY_RECORDED");
    }
    db.exec("COMMIT");
    return {status:"RECORDED", count:report.cases.length};
  } finally { db.close(); } // Closing rolls back any unfinished transaction.
}

try {
  console.log(JSON.stringify({...run(process.argv.slice(2)), authorizationGranted:false}));
} catch (error) {
  console.error(JSON.stringify({status:"HOLD", reason:error.code ?? error.message, authorizationGranted:false}));
  process.exitCode = 1;
}
