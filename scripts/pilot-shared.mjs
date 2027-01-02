// Server-side evaluation only. Supply a dedicated autocommit pool and trusted
// identity/key configuration, never a request-selected role or public key.
import {isDeepStrictEqual} from "node:util";
import {reconcileCasePayment} from "../supabase/functions/_shared/verified-case-payment.mjs";
import {verifyDelivery} from "./pilot-verify.mjs";

export async function recordShared(entry, trust) {
  return record(entry, trust, null);
}

async function record({folder, instructions}, {pool, institution, pem, fingerprint}, verified, recheck, review) {
  const hold = reason => ({status:"HOLD", reason, authorizationGranted:false});
  try {
    const report = verifyDelivery(folder, instructions, pem, fingerprint);
    if (!institution || report.cases.some(c => !c.sourceRequired || c.outcome !== "MATCH" ||
        !["CORROBORATED", "NOT_APPLICABLE"].includes(c.controlStatus))) return hold("REVIEW_REQUIRED");
    if (verified && (report.cases.length !== 1 ||
        report.cases[0].reference !== verified.caseId ||
        report.cases[0].evidenceDigest !== verified.evidenceDigest ||
        instructions.cases[0].hash !== verified.transactionHash)) return hold("CASE_MISMATCH");
    const hashes = instructions.cases.map(row => row.hash).sort();
    if (verified) {
      try {
        if (await recheck() !== true) return hold("REVIEW_UNVERIFIED");
      } catch {
        return hold("REVIEW_UNVERIFIED");
      }
    }
    // A unique violation aborts the entire statement, including earlier rows.
    let result;
    try {
      result = verified ? await pool.query(
        "SELECT * FROM pilot_review.record_case($1,$2,$3,$4,$5,$6)",
        [hashes[0], report.deliveryId, report.keyId, institution, review.actor, review.snapshot]
      ) : await pool.query(`
        INSERT INTO pilot_review.claims (hash, delivery, key_id)
        SELECT h, $2, $3 FROM unnest($1::text[]) AS t(h)
        WHERE current_user::text = $4 ORDER BY h
        RETURNING institution, hash, delivery, key_id`,
        [hashes, report.deliveryId, report.keyId, institution]);
    } catch (error) {
      // A generic unique violation does not identify the payment that conflicted.
      const duplicate = error?.code === "23505" && error.schema === "pilot_review" &&
        error.table === "claims" && (error.constraint === "claims_pkey" ||
          (verified && error.constraint === "reviewed_payment_once"));
      return hold(duplicate ? "PAYMENT_ALREADY_RECORDED" : "CLAIMS_UNCONFIRMED");
    }
    if (verified && result?.rowCount === 0) return hold("REVIEW_UNVERIFIED");
    if (result?.command !== (verified ? "SELECT" : "INSERT") || result.rowCount !== hashes.length ||
        !Array.isArray(result.rows) || result.rows.length !== hashes.length ||
        // Array methods skip holes. Require a returned row for every expected hash.
        hashes.some((_, i) => !Object.hasOwn(result.rows, i)) ||
        result.rows.some(r => r.institution !== institution ||
          (verified && (r.organization_id !== review.snapshot.organization_id ||
            r.reviewer_id !== review.actor || r.exception_id !== review.snapshot.id ||
            r.evidence_digest !== verified.evidenceDigest)) ||
          r.delivery !== report.deliveryId ||
          r.key_id !== report.keyId) ||
        result.rows.map(r => r.hash).sort().some((hash, i) => hash !== hashes[i]))
      return hold("CLAIMS_UNCONFIRMED");
    return {status:"RECORDED", count:hashes.length, authorizationGranted:false};
  } catch {
    return hold("CLAIMS_UNCONFIRMED");
  }
}

// Only exceptionId comes from the request. The host constructs a request-scoped
// caller client and resolves membership, keys and local files independently.
export async function recordReviewedPayment(exceptionId, {asCaller, resolveReviewer}) {
  const denied = {status:"HOLD", reason:"REVIEW_UNVERIFIED", authorizationGranted:false};
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  try {
    if (typeof exceptionId !== "string" || !uuid.test(exceptionId)) return denied;
    const user = await asCaller.auth.getUser();
    const actor = user.data?.user?.id;
    if (user.error || typeof actor !== "string" || !uuid.test(actor)) return denied;
    const level = await asCaller.auth.mfa.getAuthenticatorAssuranceLevel();
    if (level.error || level.data?.currentLevel !== "aal2") return denied;
    const {data:row, error} = await asCaller.schema("public")
      .rpc("pilot_review_case", {exception_id:exceptionId});
    if (error || row?.reviewer_id !== actor || row.id !== exceptionId || typeof row.organization_id !== "string" || !uuid.test(row.organization_id) ||
        typeof row.requested_by !== "string" || !uuid.test(row.requested_by) ||
        row.requested_by === actor) return denied;
    const snapshot = structuredClone(row);
    const requester = snapshot.requested_by;
    const resolve = () => resolveReviewer({actor, organizationId:snapshot.organization_id, exceptionId});
    // Pin authority before loading files, even if the resolver reuses a mutable object.
    const grant = {...await resolve()};
    if (!isDeepStrictEqual(snapshot, row) || grant.canRecord !== true || grant.actor !== actor ||
        grant.organizationId !== snapshot.organization_id || grant.exceptionId !== exceptionId ||
        grant.requester !== requester) return denied;
    const verified = reconcileCasePayment(snapshot, grant.evidencePem, grant.instructionPem);
    if (!verified) return denied;
    const entry = await grant.loadDelivery();
    const recheck = async () => {
      const current = await asCaller.auth.getUser();
      if (current.error || current.data?.user?.id !== actor) return false;
      const assurance = await asCaller.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.error || assurance.data?.currentLevel !== "aal2") return false;
      const latest = await asCaller.schema("public")
        .rpc("pilot_review_case", {exception_id:exceptionId});
      if (latest.error || !isDeepStrictEqual(snapshot, latest.data)) return false;
      const currentGrant = await resolve();
      return ["canRecord","actor","organizationId","exceptionId","requester","institution",
        "pool","pem","fingerprint","evidencePem","instructionPem"]
        .every(key => currentGrant?.[key] === grant[key]);
    };
    return await record({folder:entry.folder, instructions:structuredClone(entry.instructions)}, grant, verified, recheck, {actor,snapshot});
  } catch {
    return denied;
  }
}
