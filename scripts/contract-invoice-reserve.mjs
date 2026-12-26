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

// A reservation is only as reliable as its retained draft coverage. Refuse
// to create another draft if a damaged or incompletely imported register has
// lost a previously reserved month. This checks internal consistency, not
// the authenticity or completeness of externally supplied billing history.
function assertCoverageIntegrity(db) {
  const entries = db.prepare('SELECT id,payload FROM drafts').all()
  const actual = db.prepare('SELECT customer,contract,month,draft FROM coverage').all()
  const expected = new Set()
  for (const row of entries) {
    let draft, line, invoice, metadata
    try {
      draft = JSON.parse(row.payload)
      ;({line,invoice} = draft)
      metadata = invoice.metadata
      if (draft.key !== row.id || draft.status !== 'local_draft') throw Error()
      const canonical = prepareDraft({
        contract:metadata.contract, customer:invoice.customer,
        signedDigest:metadata.signedDigest, approvedDigest:metadata.signedDigest,
        plan:metadata.plan, period:metadata.period, cents:line.amount,
        currency:line.currency, days:invoice.days_until_due,
        status:'signed', billingApproved:true
      },[])
      if (JSON.stringify(canonical) !== JSON.stringify(draft)) throw Error()
      const [year,month] = metadata.period.split('-').map(Number)
      const length = metadata.plan === 'institutional-year' ? 12 : 1
      for (let i=0; i<length; i++) {
        expected.add(JSON.stringify([invoice.customer,metadata.contract,year*12+month-1+i,row.id]))
      }
    } catch {
      throw Error('Draft coverage is incomplete or inconsistent; review the retained register')
    }
  }
  for (const row of actual) {
    if (!expected.delete(JSON.stringify([row.customer,row.contract,row.month,row.draft]))) {
      throw Error('Draft coverage is incomplete or inconsistent; review the retained register')
    }
  }
  if (expected.size) throw Error('Draft coverage is incomplete or inconsistent; review the retained register')
}

export function reserve(db, contract, period) {
  db.exec('BEGIN IMMEDIATE')
  try {
    assertCoverageIntegrity(db)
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
