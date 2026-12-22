// Requires local initdb and pg_ctl on PATH and the optional pg driver.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

const root = mkdtempSync(join(tmpdir(), "noshashi-claims-"));
const data = join(root, "data");
const secret = () => randomBytes(32).toString("hex");
const admin = secret(), reviewer = secret();
const config = {host:"127.0.0.1",port:55487,database:"postgres",ssl:false,connectionTimeoutMillis:3000};
const sql = name => readFileSync(new URL(name, import.meta.url), "utf8");
const ctl = (...args) => execFileSync("pg_ctl", ["-D",data,"-w",...args]);
let running = false;
async function connect(user,password,fn) {
  const client = new Client({...config,user,password});
  await client.connect();
  try { await fn(client); } finally { await client.end(); }
}
const insert = "INSERT INTO noshashi_review.instruction_claim(tenant,nonce) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING nonce";
const nonce = secret().slice(0,32);
try {
  const file = join(root,"pw");
  writeFileSync(file,admin,{mode:0o600});
  execFileSync("initdb",["-D",data,"-U","agent","--no-locale","--auth-host=scram-sha-256","--auth-local=trust","--pwfile="+file]);
  ctl("-o","-k '' -h 127.0.0.1 -p 55487","-l",join(root,"log"),"start");
  running = true;
  await connect("agent",admin, async db=>{
    await db.query(sql("instruction-claims.sql"));
    await db.query(sql("instruction-reviewer.sql"));
    await db.query(`ALTER ROLE "desk-a" PASSWORD '${reviewer}'`);
    await db.query(insert,["desk-b",nonce]);
  });
  await connect("desk-a",reviewer, async db=>{
    assert.equal((await db.query("SELECT nonce FROM noshashi_review.instruction_claim")).rowCount,0);
    await assert.rejects(db.query(insert,["desk-b",secret().slice(0,32)]),{code:"42501"});
    assert.equal((await db.query(insert,["desk-a",nonce])).rowCount,1);
    for (const statement of ["DELETE FROM","TRUNCATE","UPDATE"]) {
      const suffix = statement === "UPDATE" ? " SET nonce='changed'" : "";
      await assert.rejects(db.query(statement+" noshashi_review.instruction_claim"+suffix),{code:"42501"});
    }
  });
  execFileSync(process.execPath,["--test",fileURLToPath(new URL("institutional-case-review.test.mjs",import.meta.url))],
    {env:{...process.env,NOSHASHI_DISPOSABLE_PG_PASSWORD:reviewer},stdio:"inherit"});
  ctl("-m","immediate","-l",join(root,"log"),"restart");
  await connect("desk-a",reviewer,async db=>{
    assert.equal((await db.query(insert,["desk-a",nonce])).rowCount,0);
    assert.equal((await db.query("SELECT nonce FROM noshashi_review.instruction_claim")).rowCount,2);
  });
  console.log("Restricted claims, tenant isolation and restart replay checks passed.");
} finally {
  if (running) ctl("stop");
  rmSync(root,{recursive:true,force:true});
}
