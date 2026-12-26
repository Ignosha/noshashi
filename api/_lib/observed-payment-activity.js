/*
 * Secondary views of the existing bounded delivered-amount scan.
 * These are not another indexer, account risk score, or wallet balance.
 */
import { sumDecimals } from "./stablecoin.js";

const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const assetOf = (r) => ({
  // Normalize representations of the same hex bytes, not 3-character
  // ticker case or display names. The issuer stays part of the identity.
  currency_code: /^(?:[0-9a-f]{40}|MPT:[0-9a-f]{48})$/i.test(r.currency_code)
    ? r.currency_code.toUpperCase() : r.currency_code,
  issuer: r.issuer || null,
});
const known = r => r.amount_delivered !== "unavailable";
const scope = "Direct successful Payment transactions observed in the bounded account scan. Delivered amounts are recipient amounts, not source debits or net balance changes; self-payments are conversions, not external transfers. Unknown delivered amounts are not valued. No internal accounting or identity evidence.";

export function observedPaymentProfile(rows) {
  const counterparties = new Map();
  const assets = new Map();
  const directions = { in: 0, out: 0, self: 0 };
  let missing = 0;
  for (const row of rows) {
    directions[row.direction]++;
    if (row.direction !== "self") {
      const cp = counterparties.get(row.counterparty) || { account: row.counterparty, observed_payments: 0, inbound: 0, outbound: 0 };
      cp.observed_payments++;
      cp[row.direction === "in" ? "inbound" : "outbound"]++;
      counterparties.set(row.counterparty, cp);
    }
    if (!known(row)) { missing++; continue; }
    const asset = assetOf(row);
    const key = JSON.stringify([asset.currency_code, asset.issuer]);
    const group = assets.get(key) || { asset, in: [], out: [], self: [] };
    group[row.direction].push(row.amount_delivered);
    assets.set(key, group);
  }
  const byCount = [...counterparties.values()].sort((a, b) => b.observed_payments - a.observed_payments || compareText(a.account, b.account));
  return {
    schema: "noshashi.xrpl.observed-payment-profile/1",
    scope,
    observed_payments: rows.length,
    payment_counts: directions,
    unknown_delivered_payments: missing,
    distinct_external_counterparties_observed: byCount.length,
    top_counterparties_by_observed_payment_count: byCount.slice(0, 5),
    assets_with_known_delivery: [...assets.entries()].sort(([a], [b]) => compareText(a, b)).map(([, group]) => ({
      ...group.asset,
      known_inbound_delivered: sumDecimals(group.in),
      known_outbound_recipient_delivered: sumDecimals(group.out),
      known_self_conversion_delivered: sumDecimals(group.self),
      known_payment_count: group.in.length + group.out.length + group.self.length,
    })),
  };
}

export function observedPaymentFlow(account, rows) {
  const nodes = new Set([account]);
  const edges = rows.map(row => {
    const source = row.direction === "in" ? row.counterparty : account;
    const destination = row.direction === "out" ? row.counterparty : account;
    nodes.add(source);
    nodes.add(destination);
    return {
      source, destination,
      tx_hash: row.tx_hash,
      ledger_index: row.ledger_index,
      date_utc: row.date_utc,
      delivered_asset: known(row) ? assetOf(row) : null,
      delivered_amount: known(row) ? row.amount_delivered : null,
      source_fee_xrp: row.fee_xrp || null,
      destination_tag: row.destination_tag === "" ? null : row.destination_tag,
      is_self_conversion: row.direction === "self",
    };
  });
  return {
    schema: "noshashi.xrpl.observed-payment-edges/1",
    scope: scope + " Edges describe transaction endpoints only; path intermediaries and ledger-wide flows are not represented.",
    nodes: [...nodes].sort(compareText),
    edges,
    unresolved_edges: edges.filter(edge => edge.delivered_amount === null).length,
  };
}

// Counts describe distinct records returned by account_tx in the requested
// bounded scan. Non-Payment and failed records are included, even when
// the subject is affected but not the sender. Never fill unobserved days.
export function observedAccountActivity(transactions, dateOf) {
  const types = new Map(), days = new Map();
  for (const entry of transactions) {
    const tx = entry.tx_json ?? entry.tx;
    const meta = entry.meta ?? entry.metaData;
    const day = new Date(dateOf(entry)).toISOString().slice(0, 10);
    const type = tx.TransactionType;
    types.set(type, (types.get(type) ?? 0) + 1);
    const tally = days.get(day) ?? { date_utc: day, observed_records: 0, successful_records: 0 };
    tally.observed_records++;
    if (meta.TransactionResult === "tesSUCCESS") tally.successful_records++;
    days.set(day, tally);
  }
  return {
    scope: "Observed distinct account_tx records, including failed and non-Payment records and transactions that merely affected this account. Missing days are not zero activity. Coverage is the enclosing bounded scan.",
    observed_records: transactions.length,
    transaction_types: [...types.entries()].sort(([a], [b]) => compareText(a,b)).map(([transaction_type, observed_records]) => ({ transaction_type, observed_records })),
    observed_days: [...days.values()].sort((a,b) => compareText(a.date_utc,b.date_utc)),
  };
}
