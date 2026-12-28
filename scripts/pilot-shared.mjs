// Server-side evaluation only. Supply a dedicated autocommit pool and trusted
// identity/key configuration, never a request-selected role or public key.
import {verifyDelivery} from "./pilot-verify.mjs";

export async function recordShared({folder, instructions}, {pool, institution, pem, fingerprint}) {
  const hold = reason => ({status:"HOLD", reason, authorizationGranted:false});
  try {
    const report = verifyDelivery(folder, instructions, pem, fingerprint);
    if (!institution || report.cases.some(c => !c.sourceRequired || c.outcome !== "MATCH" ||
        !["CORROBORATED", "NOT_APPLICABLE"].includes(c.controlStatus))) return hold("REVIEW_REQUIRED");
    const hashes = instructions.cases.map(row => row.hash).sort();
    // A unique violation aborts the entire statement, including earlier rows.
    const result = await pool.query(`
      INSERT INTO pilot_review.claims (hash, delivery, key_id)
      SELECT h, $2, $3 FROM unnest($1::text[]) AS t(h)
      WHERE current_user::text = $4 ORDER BY h
      RETURNING institution, hash, delivery, key_id`,
      [hashes, report.deliveryId, report.keyId, institution]);
    if (result?.command !== "INSERT" || result.rowCount !== hashes.length ||
        !Array.isArray(result.rows) || result.rows.length !== hashes.length ||
        result.rows.some(r => r.institution !== institution || r.delivery !== report.deliveryId ||
          r.key_id !== report.keyId) ||
        result.rows.map(r => r.hash).sort().some((hash, i) => hash !== hashes[i]))
      return hold("CLAIMS_UNCONFIRMED");
    return {status:"RECORDED", count:hashes.length, authorizationGranted:false};
  } catch (error) {
    return hold(error?.code === "23505" ? "PAYMENT_ALREADY_RECORDED" : "CLAIMS_UNCONFIRMED");
  }
}
