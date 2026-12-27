import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {capture} from "./xrpl-obligation-history.mjs";

test("durable observations survive repeats, conflicts, stale and unavailable evidence",async t=>{
  const dir=mkdtempSync(join(tmpdir(),"obligation-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const db=join(dir,"history.sqlite");
  const run=(height,amount,c="A",symbol="GHUSD",file=db,threshold="1.5")=>capture(file,symbol,c.repeat(64),async (_,opts)=>{
    const {params:[{account}]}=JSON.parse(opts.body);
    return Response.json({result:{validated:true,ledger_index:height,ledger_hash:c.repeat(64),
      account,obligations:{USD:amount,EUR:amount}}});
  },threshold);
  const n="9007199254740993.0000000000000001";
  const first=await Promise.all([run(10,n),run(10,n)]);
  assert.deepEqual(first.map(x=>x.status).sort(),["CORROBORATED","DUPLICATE"]);
  assert.equal((await run(10,"1")).reason,"CONFLICT");
  assert.equal((await run(10,n,"B")).reason,"CONFLICT");
  assert.equal((await run(11,n)).reason,"CONFLICT");
  assert.equal((await run(9,n,"C")).reason,"REGRESSION");
  assert.equal((await run(11,null,"B")).status,"UNKNOWN");
  assert.equal((await run(11,"1","B","GHEUR")).delta,null);
  const small=await run(11,"9007199254740993","B");
  assert.equal(small.delta,"-0.0000000000000001");
  assert.equal(small.thresholdReached,false);
  const exact=await run(12,"9007199254740994.50","C");
  assert.equal(exact.delta,"1.5");
  assert.equal(exact.thresholdReached,true);
  assert.equal((await run(13,"1","D","GHUSD",db,"0")).reason,"INVALID_THRESHOLD");
  assert.equal((await run(13,"1","D")).thresholdReached,true);
  assert.equal((await run(13,"1","D","GHUSD",dir)).reason,"STORAGE_UNAVAILABLE");
});
