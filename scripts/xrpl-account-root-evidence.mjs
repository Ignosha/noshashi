import { consistentObjectIds, consistentLedgerPayload, evidenceResult } from "./xrpl-rpc-result.mjs";
/**
 * XRPL account-root control evidence research parser.
 * Interprets destination-tag, global-freeze, RequireAuth, DepositAuth and clawback flags from
 * AccountRoot at a requested validated ledger hash.
 * Callers must corroborate responses from independent providers separately.
 */
const HEX64=/^[A-F0-9]{64}$/i;
export const ACCOUNT_ROOT_CORROBORATED_SCHEMA = "noshashi.xrpl.account-root.corroborated.v0";
const ADDRESS=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const LSF_REQUIRE_DEST_TAG=0x00020000;
const LSF_GLOBAL_FREEZE=0x00400000;
const LSF_REQUIRE_AUTH=0x00040000;
const LSF_DEPOSIT_AUTH=0x01000000;
const LSF_ALLOW_CLAWBACK=0x80000000;
const decodedFlags = Object.entries({
  requireDestinationTag:LSF_REQUIRE_DEST_TAG, requireAuthorization:LSF_REQUIRE_AUTH,
  globalFreeze:LSF_GLOBAL_FREEZE, depositAuth:LSF_DEPOSIT_AUTH,
  allowTrustLineClawback:LSF_ALLOW_CLAWBACK,
});
export function parsePinnedAccountRoot(raw,{account,ledgerHash}={}) {
  const base={schema:"noshashi.xrpl.account-root.research.v0",status:"UNKNOWN",
    account:typeof account==="string"?account:null,
    ledgerHash:typeof ledgerHash==="string"?ledgerHash.toUpperCase():null,
    requireDestinationTag:null,globalFreeze:null,requireAuth:null,depositAuth:null,allowClawback:null,ledgerIndex:null,reasonCodes:[]};
  if(typeof account!=="string"||!ADDRESS.test(account)||
     typeof ledgerHash!=="string"||!HEX64.test(ledgerHash))
    return {...base,reasonCodes:["INVALID_PINNED_REQUEST"]};
  const r=evidenceResult(raw);
  if(!r)
    return {...base,reasonCodes:["ACCOUNT_ROOT_UNAVAILABLE"]};
  // A provider must explicitly report the requested ledger hash; no latest
  // ledger fallback and no assumption that a response is validated.
  if(r.validated!==true||typeof r.ledger_hash!=="string"||
     r.ledger_hash.toUpperCase()!==ledgerHash.toUpperCase())
    return {...base,reasonCodes:["PINNED_LEDGER_UNVERIFIED"]};
  if(!Number.isSafeInteger(r.ledger_index)||r.ledger_index<=0)
    return {...base,reasonCodes:["LEDGER_INDEX_INVALID"]};
  const root=r.account_data;
  if(!consistentLedgerPayload(r,root)||!consistentObjectIds(root)||root.LedgerEntryType!=="AccountRoot"||
     root.Account!==account||!Number.isSafeInteger(root.Flags)||
     root.Flags<0||root.Flags>0xffffffff)
    return {...base,reasonCodes:["ACCOUNT_ROOT_INVALID"]};
  // account_flags is an optional decoding of Flags, never a fallback source.
  if(Object.hasOwn(r,"account_flags")){
    const flags=r.account_flags;
    if(!flags || typeof flags!=="object" || Array.isArray(flags) ||
       decodedFlags.some(([key,mask])=>Object.hasOwn(flags,key) &&
         flags[key]!==((root.Flags&mask)!==0)))
      return {...base,reasonCodes:["ACCOUNT_FLAGS_INCONSISTENT"]};
  }
  return {...base,status:"OBSERVED",ledgerIndex:r.ledger_index,
    requireDestinationTag:(root.Flags&LSF_REQUIRE_DEST_TAG)!==0,
    globalFreeze:(root.Flags&LSF_GLOBAL_FREEZE)!==0,
    requireAuth:(root.Flags&LSF_REQUIRE_AUTH)!==0,
    depositAuth:(root.Flags&LSF_DEPOSIT_AUTH)!==0,
    allowClawback:(root.Flags&LSF_ALLOW_CLAWBACK)!==0,
    reasonCodes:[]};
}
export function corroboratePinnedAccountRoot(a,b,request){
  const left=parsePinnedAccountRoot(a,request),right=parsePinnedAccountRoot(b,request);
  const base={schema:ACCOUNT_ROOT_CORROBORATED_SCHEMA,
    status:"UNKNOWN",account:request?.account??null,
    ledgerHash:request?.ledgerHash?.toUpperCase?.()??null,
    requireDestinationTag:null,globalFreeze:null,requireAuth:null,depositAuth:null,allowClawback:null,ledgerIndex:null,reasonCodes:[],
    sourceCount:2,independentlyAuthenticated:false};
  if(left.status!=="OBSERVED"||right.status!=="OBSERVED")
    return {...base,reasonCodes:["PINNED_ACCOUNT_EVIDENCE_UNAVAILABLE"]};
  if(left.ledgerIndex!==right.ledgerIndex)
    return {...base,reasonCodes:["ACCOUNT_ROOT_LEDGER_INDEX_DISAGREEMENT"]};
  const first=evidenceResult(a).account_data, second=evidenceResult(b).account_data;
  if(!consistentObjectIds(first,second)||first.Flags!==second.Flags)
    return {...base,reasonCodes:["ACCOUNT_ROOT_PROVIDER_DISAGREEMENT"]};
  return {...base,status:"CORROBORATED",ledgerIndex:left.ledgerIndex,
    requireDestinationTag:left.requireDestinationTag,globalFreeze:left.globalFreeze,requireAuth:left.requireAuth,
    depositAuth:left.depositAuth,allowClawback:left.allowClawback};
}
