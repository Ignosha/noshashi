import { DatabaseSync } from 'node:sqlite'
import { initialize, reserve } from './contract-invoice-reserve.mjs'
import { existsSync } from 'node:fs'
import { isAbsolute } from 'node:path'

const [file,action,contract,period,...extra] = process.argv.slice(2)
if (!file || !isAbsolute(file) || extra.length ||
    !(action==='init' && !contract && !existsSync(file) ||
      action==='reserve' && contract && period && existsSync(file))) {
  throw Error('Usage: /absolute/private/register.sqlite init | reserve CONTRACT YYYY-MM')
}
process.umask(0o077)
const db = new DatabaseSync(file)
try {
  if (action==='init') initialize(db)
  else {
    const {created,draft}=reserve(db,contract,period)
    console.log(JSON.stringify({created,key:draft.key,status:draft.status}))
  }
} finally { db.close() }
