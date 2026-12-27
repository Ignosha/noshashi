import {prepareDraft} from './contract-invoice-draft.mjs'
const sample = {contract:'TEST-001',customer:'cus_Example',status:'signed',billingApproved:true,
  signedDigest:'a'.repeat(64), approvedDigest:'a'.repeat(64), currency:'usd',days:30,
  period:'2026-12',plan:'institutional-month',cents:400000}
const draft = prepareDraft(sample, [])
if (draft.invoice.auto_advance !== false || draft.line.amount !== 400000 ||
    prepareDraft({...sample,plan:'institutional-year',cents:4000000},[]).line.amount !== 4000000)
  throw Error('Unexpected terms')
for (const [change, history] of [
  [{status:'pending'},[]],[{approvedDigest:'b'.repeat(64)},[]],[{billingApproved:false},[]],
  [{plan:'protect'},[]],[{plan:'enterprise'},[]],[{currency:'eur'},[]],[{cents:1},[]],
  [{days:0},[]],[{customer:'bad'},[]],[{period:'2026-13'},[]],[{},[draft.key]],[{},null]
]) {
  let blocked=false
  try { prepareDraft({...sample,...change},history) } catch { blocked=true }
  if (!blocked) throw Error('Accepted invalid request')
}
