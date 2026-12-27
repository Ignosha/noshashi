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

// Compare one organization's export against independently pinned public keys.
// This cannot detect omissions or replay outside the supplied export.
// Run: node scripts/verify-case-payment-archive.mjs array.json evidence.pem instruction.pem
export function verifyCasePaymentBatch(rows,evidencePem,instructionPem) {
  const unknown={status:"UNKNOWN",authorizationGranted:false};
  if (!Array.isArray(rows) || !rows.length || rows.length>1000) return unknown;
  const payments=new Set(), exceptions=new Set();
  let organization;
  for (const bundle of rows) {
    const result=verifyCasePaymentArchive(bundle,evidencePem,instructionPem);
    if (result.status!=="SIGNATURES_AND_REFERENCES_MATCH") return unknown;
    const {organization_id,id}=bundle.exception;
    organization ??= organization_id;
    if (organization!==organization_id || exceptions.has(id) ||
        payments.has(result.transactionHash)) return unknown;
    payments.add(result.transactionHash);
    exceptions.add(id);
  }
  return {...unknown,status:"DISTINCT_VERIFIED_RECORDS_IN_EXPORT",count:rows.length};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  let result={status:"UNKNOWN",authorizationGranted:false};
  try {
    const [bundle,evidence,instruction]=process.argv.slice(2).map(file=>readFileSync(file,"utf8"));
    const data=JSON.parse(bundle);
    const check=Array.isArray(data)?verifyCasePaymentBatch:verifyCasePaymentArchive;
    result=check(data,evidence,instruction);
  } catch { /* do not log archive or key contents */ }
  console.log(JSON.stringify(result));
  if (result.status==="UNKNOWN") process.exitCode=1;
}
