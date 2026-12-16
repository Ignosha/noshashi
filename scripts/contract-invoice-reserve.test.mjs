import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { initialize,reserve } from './contract-invoice-reserve.mjs'

const db = new DatabaseSync(':memory:')
initialize(db)
const seed = (id,period,annual=false,customer='cus_Example') =>
  db.prepare('INSERT INTO approvals VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
    id,period,customer,annual?'institutional-year':'institutional-month',
    annual?4000000:400000,'usd',30,'a'.repeat(64),'a'.repeat(64),'signed',1,1)
const first = () => reserve(db,'AAA','2027-02')
assert.throws(first,/Missing/)
seed('AAA','2027-02')
db.exec('UPDATE approvals SET taxReviewed=0')
assert.throws(first,/tax/)
db.exec('UPDATE approvals SET taxReviewed=1')
assert.equal(first().created,true)
assert.equal(first().created,false)
db.exec('UPDATE approvals SET days=45')
assert.throws(first,/Terms changed/)
seed('BBB','2026-12',true)
assert.throws(()=>reserve(db,'BBB','2026-12'),/UNIQUE/)
assert.equal(db.prepare('SELECT count(*) AS n FROM coverage').get().n,1)
assert.equal(db.prepare('SELECT count(*) AS n FROM drafts').get().n,1)
seed('CCC','2027-03',true)
assert.equal(reserve(db,'CCC','2027-03').created,true)
seed('DDD','2028-02')
assert.throws(()=>reserve(db,'DDD','2028-02'),/UNIQUE/)
seed('EEE','2028-03')
assert.equal(reserve(db,'EEE','2028-03').created,true)
db.close()
