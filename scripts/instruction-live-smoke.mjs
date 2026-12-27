// Opt-in historical RPC replay with synthetic instruction and ephemeral test key.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, createHash, generateKeyPairSync } from "node:crypto";
import { UPSTREAMS, corroborateAutopsy } from "./autopsy-gateway.mjs";
import { reviewInstitutionalCase } from "./institutional-case-review.mjs";
import { canonicalEvidence, signAttestation } from "../supabase/functions/_shared/evidence-receipt.mjs";

const snapshot = {
  network:"xrpl-mainnet",
  transactionHash:"D2AE63967BC12BA53B9AC9C13886EF7CEFA7EBE90F9890AA664FED4D0F073CF5",
  ledgerIndex:107699222,
  ledgerHash:"9DC505EDD5B5D28376983B6A0B23BB9C538FB0C1EE3010A16F7F8CC5148D1703",
  destination:"rPBJGLCysYLSrfH6SttjoWkYW3Pvu2qPR",
  destinationTagRequired:false,
  issuerGlobalFreeze:false,
  trustLineFrozen:false,
  trustLineAuthorized:false,
  policyVersion:"smoke-fixture",
};
const {privateKey, publicKey} = generateKeyPairSync("ed25519");
const input = {
  hash:snapshot.transactionHash, approved:snapshot, current:snapshot,
  expectedPayment:{
    destinationTag:null, value:"92.7851455",
    asset:{issuer:"r9rRLst96Ue4YTDQkWWkX1ePB6p6Ye4FkA",currency:"58525061794E6574000000000000000000000000"},
  },
};
const {hash,approved,expectedPayment} = input;
const issuedAt = Date.now();
const validity = {tenant:"demo",nonce:randomBytes(16).toString("hex"),issuedAt,expiresAt:issuedAt+120000};
const digest = createHash("sha256").update(canonicalEvidence({hash,approved,expectedPayment,validity})).digest("hex");
const checker = generateKeyPairSync("ed25519");
const directory = await mkdtemp(join(tmpdir(),"instruction-smoke-"));
const instructionTrust = {
  validity,tenant:"demo",directory,
  maker:{principalId:"test-maker",publicKey,
    attestation:signAttestation("noshashi.payment-instruction.maker.research.v1",digest,privateKey)},
  checker:{principalId:"test-checker",publicKey:checker.publicKey,
    attestation:signAttestation("noshashi.payment-instruction.checker.research.v1",digest,checker.privateKey)},
};
const run = () => reviewInstitutionalCase(input,{
  instructionTrust,
  lookup: id => corroborateAutopsy(id,{
    servers:[UPSTREAMS[0],{name:"Tatum",url:"https://ripple-mainnet.gateway.tatum.io"}],
    fetchFn:(url,options)=>fetch(url,{...options,signal:AbortSignal.timeout(25000)}),
  }),
});
try {
  const result = await run();
  assert.equal(result.singleUseVerified,true);
  const replay = await run();
  assert.deepEqual(replay.reasonCodes,["INSTRUCTION_ATTESTATION_UNVERIFIED"]);
  assert.equal(replay.receipt,null);
  console.log(result.reasonCodes, result.transaction?.evidenceSources);
  assert.equal(result.instructionAuthenticated,true);
  assert.equal(result.dualInstructionVerified,true);
  assert.equal(result.paymentComparison,"MATCH");
  assert.equal(result.transaction.ledgerHash,snapshot.ledgerHash);
  assert.equal(result.transaction.ledgerIndex,snapshot.ledgerIndex);
  assert.equal(result.authorizationGranted,false);
  assert.equal(result.verdict,"HOLD");
} finally {
  await rm(directory,{recursive:true,force:true});
}
