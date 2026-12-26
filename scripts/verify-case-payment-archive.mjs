// Offline only. Public keys must come from an independent trust channel.
import {reconcileCasePayment} from "../supabase/functions/_shared/verified-case-payment.mjs";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";

export function verifyCasePaymentArchive(bundle,evidencePem,instructionPem) {
  const unknown={status:"UNKNOWN",authorizationGranted:false};
  try {
    const {exception:row,audit}=bundle;
    const verified=reconcileCasePayment(row,evidencePem,instructionPem);
    if (!verified || typeof row.id!=="string" || !row.id ||
        audit.action!=="exception.xrpl_verified" || audit.entity_type!=="policy_exception" ||
        audit.entity_id!==row.id || audit.organization_id!==row.organization_id ||
        audit.new_state.policyReceiptDigest!==row.receipt_digest ||
        !Object.entries(verified).every(([key,value])=>audit.new_state[key]===value)) return unknown;
    return {...unknown,status:"SIGNATURES_AND_REFERENCES_MATCH",...verified};
  } catch { return unknown; }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  let result={status:"UNKNOWN",authorizationGranted:false};
  try {
    const [bundle,evidence,instruction]=process.argv.slice(2).map(file=>readFileSync(file,"utf8"));
    result=verifyCasePaymentArchive(JSON.parse(bundle),evidence,instruction);
  } catch { /* do not log archive or key contents */ }
  console.log(JSON.stringify(result));
  if (result.status==="UNKNOWN") process.exitCode=1;
}
