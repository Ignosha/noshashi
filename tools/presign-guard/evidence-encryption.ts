/** Authenticated encryption of individual evidence records; keys supplied by the operator. */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { canonical } from "./guard.ts";
export type EvidenceEnvelope = {version:"noshashi.evidence/1";algorithm:"AES-256-GCM";keyId:string;nonce:string;ciphertext:string;tag:string};
const header=(keyId:string,context:string)=>({version:"noshashi.evidence/1" as const,algorithm:"AES-256-GCM" as const,keyId,context});
function validate(key:Buffer,keyId:string,context:string) {
  if(key.length!==32 || !/^[A-Za-z0-9._-]{1,80}$/.test(keyId) || !context || context.length>256) throw new Error("Invalid evidence key or context");
}
export function encryptEvidence(value:unknown,key:Buffer,keyId:string,context:string):EvidenceEnvelope {
  validate(key,keyId,context);
  const data=Buffer.from(canonical(value));
  if(data.length>1_000_000) throw new Error("Evidence too large");
  const nonce=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key,nonce,{authTagLength:16});
  cipher.setAAD(Buffer.from(canonical(header(keyId,context))));
  const ciphertext=Buffer.concat([cipher.update(data),cipher.final()]);
  return {version:"noshashi.evidence/1",algorithm:"AES-256-GCM",keyId,nonce:nonce.toString("base64url"),ciphertext:ciphertext.toString("base64url"),tag:cipher.getAuthTag().toString("base64url")};
}
function decode(s:string,max:number) {
  if(typeof s!=="string" || s.length>Math.ceil(max*8/6) || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("Invalid envelope");
  const b=Buffer.from(s,"base64url");
  if(b.length>max || b.toString("base64url")!==s) throw new Error("Invalid envelope");
  return b;
}
export function decryptEvidence(envelope:EvidenceEnvelope,key:Buffer,expectedKeyId:string,context:string):unknown {
  validate(key,expectedKeyId,context);
  if(envelope.version!=="noshashi.evidence/1" || envelope.algorithm!=="AES-256-GCM" || envelope.keyId!==expectedKeyId) throw new Error("Invalid evidence header");
  const nonce=decode(envelope.nonce,12),tag=decode(envelope.tag,16);
  if(nonce.length!==12 || tag.length!==16) throw new Error("Invalid evidence header");
  const decipher=createDecipheriv("aes-256-gcm",key,nonce,{authTagLength:16});
  decipher.setAAD(Buffer.from(canonical(header(expectedKeyId,context))));
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(decode(envelope.ciphertext,1_000_000)),decipher.final()]).toString("utf8"));
}
