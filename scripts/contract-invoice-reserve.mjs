import { prepareDraft } from './contract-invoice-draft.mjs'

// Operator-only local register. Populate approvals separately from reviewed agreements.
// One durable database per business. Never populate from incoming email.
export function initialize(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS approvals (
    contract TEXT NOT NULL, period TEXT NOT NULL, customer TEXT NOT NULL,
    plan TEXT NOT NULL, cents INTEGER NOT NULL, currency TEXT NOT NULL,
    days INTEGER NOT NULL, signedDigest TEXT NOT NULL, approvedDigest TEXT NOT NULL,
    status TEXT NOT NULL, billingApproved INTEGER NOT NULL, taxReviewed INTEGER NOT NULL,
    PRIMARY KEY(contract, period)) STRICT;
    CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, payload TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS coverage (
      customer TEXT NOT NULL, contract TEXT NOT NULL, month INTEGER NOT NULL,
      draft TEXT NOT NULL REFERENCES drafts(id),
      UNIQUE(customer, month), UNIQUE(contract, month)) STRICT;`)
}

export function reserve(db, contract, period) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const row = db.prepare('SELECT * FROM approvals WHERE contract=? AND period=?').get(contract,period)
    if (!row || row.taxReviewed !== 1) throw Error('Missing approval or tax review')
    const draft = prepareDraft({...row,billingApproved:row.billingApproved===1},[])
    const prior = db.prepare('SELECT payload FROM drafts WHERE id=?').get(draft.key)
    if (prior) {
      if (prior.payload !== JSON.stringify(draft)) throw Error('Terms changed after reservation')
    } else {
      db.prepare('INSERT INTO drafts VALUES (?,?)').run(draft.key, JSON.stringify(draft))
      const add = db.prepare('INSERT INTO coverage VALUES (?,?,?,?)')
      const [year,month] = period.split('-').map(Number)
      const length = row.plan === 'institutional-year' ? 12 : 1
      for (let i=0; i<length; i++) add.run(row.customer,contract,year*12+month-1+i,draft.key)
    }
    db.exec('COMMIT')
    return {created:!prior,draft}
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
