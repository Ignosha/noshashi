// Internal only. Inputs must come from the operator's reviewed contract register.
// This pure function has no Stripe credentials or payment side effects.
export function prepareDraft(record, existing) {
  if (!Array.isArray(existing)) throw Error('Invoice history required')
  const {contract, customer, signedDigest, approvedDigest, plan, period, cents, currency, days} = record
  if (record.status !== 'signed' || record.billingApproved !== true ||
      typeof signedDigest !== 'string' || !/^[a-f0-9]{64}$/.test(signedDigest) ||
      signedDigest !== approvedDigest) throw Error('Missing signed and approved agreement')
  if (typeof contract !== 'string' || !/^[A-Z0-9-]{3,64}$/.test(contract) ||
      typeof customer !== 'string' || !/^cus_[A-Za-z0-9]{4,64}$/.test(customer) ||
      typeof period !== 'string' || !/^20[0-9]{2}-(0[1-9]|1[012])$/.test(period)) throw Error('Invalid reference')
  const prices = new Map([['institutional-month',400000],['institutional-year',4000000]])
  if (!prices.has(plan) || prices.get(plan) !== cents || currency !== 'usd' ||
      !Number.isInteger(days) || days < 1 || days > 90) throw Error('Manual pricing review required')
  const key = 'noshashi-' + contract + '-' + period
  if (existing.some(x => typeof x !== 'string' || x === key)) throw Error('Duplicate or invalid history')
  return {
    key, status:'local_draft', invoice:{
      customer, collection_method:'send_invoice', auto_advance:false,
      pending_invoice_items_behavior:'exclude', days_until_due:days,
      metadata:{contract, period, plan, signedDigest}
    },
    line:{customer, amount:cents, currency, description:'NOSHASHI ' + plan + ' starting ' + period}
  }
}
