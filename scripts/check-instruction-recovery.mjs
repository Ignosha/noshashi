// Requires local initdb and pg_ctl on PATH and the optional pg driver.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
const replica = join(root,"replica");
const standby = (...args) => execFileSync("pg_ctl", ["-D",replica,"-w","-t","20",...args]);
let running = false, replicating = false;
async function connect(user,password,fn,port=config.port) {
  const client = new Client({...config,port,user,password});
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

  // Seed the standby from a consistent, stopped cluster.
  ctl("stop");
  running = false;
  cpSync(data,replica,{recursive:true});
  writeFileSync(join(replica,"standby.signal"),"");
  ctl("-o","-k '' -h 127.0.0.1 -p 55487 -c wal_keep_size=128MB","-l",join(root,"log"),"start");
  running = true;
  const recent = secret().slice(0,32);
  const claim = (db,key) => db.query(insert,["desk-a",key]);
  await connect("desk-a",reviewer,async db=>{
    assert.equal((await claim(db,recent)).rowCount,1);
  });
  standby("-o","-k '' -h 127.0.0.1 -p 55488","-l",join(root,"standby.log"),"start");
  replicating = true;
  await connect("desk-a",reviewer,async db=>{
    assert.equal((await db.query("SELECT pg_is_in_recovery() AS recovering")).rows[0].recovering,true);
    await assert.rejects(claim(db,recent),{code:"25006"});
    const snapshot = await db.query("SELECT nonce FROM noshashi_review.instruction_claim");
    assert.ok(snapshot.rows.some(row=>row.nonce===nonce));
    assert.ok(!snapshot.rows.some(row=>row.nonce===recent));
    // Prove the copy is stale before allowing it to stream.
    writeFileSync(join(replica,"postgresql.auto.conf"),
      `primary_conninfo = 'host=127.0.0.1 port=55487 user=agent password=${admin} sslmode=disable'\n`,
      {mode:0o600});
    standby("reload");
    const deadline = Date.now()+15000;
    while (true) {
      const rows = await db.query("SELECT nonce FROM noshashi_review.instruction_claim WHERE nonce IN ($1,$2)",[nonce,recent]);
      if (rows.rowCount === 2) break;
      assert.ok(Date.now()<deadline,"Missing restored or replicated claim, refusing promotion");
      await new Promise(resolve=>setTimeout(resolve,100));
    }
  },55488);
  ctl("stop");
  running = false;
  standby("promote");
  await connect("desk-a",reviewer,async db=>{
    for (const key of [nonce,recent]) assert.equal((await claim(db,key)).rowCount,0);
    assert.equal((await claim(db,secret().slice(0,32))).rowCount,1);
  },55488);
  console.log("Cold copy, streaming catch-up and promoted standby replay checks passed.");
} finally {
  try { if (replicating) standby("stop"); }
  finally { if (running) ctl("stop"); }
  rmSync(root,{recursive:true,force:true});
}
