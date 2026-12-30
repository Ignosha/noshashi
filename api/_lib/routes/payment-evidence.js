import { commercialHistoryUnavailable, HISTORY_UNAVAILABLE } from "../ledger-provider.js";
import { rippleRpcWithSource } from "../authority.js";
import { begin, reply } from "../ledger-response.js";
import { isValidClassicAddress } from "../classic-address.js";
import { queryOf } from "../query.js";

import { parseAmount, compareDecimal, plainDecimal } from "../delivered.js";

const REQUIRE_TAG = 0x00020000;
const DEPOSIT_AUTH = 0x01000000;
const DISALLOW_XRP = 0x00080000;
const HASH = /^[A-Fa-f0-9]{64}$/;

export async function destinationPreflight(req, res) {
  if (!begin(req, res, "destination-preflight")) return;
  const q = queryOf(req);
  const address = String(q.account ?? "").trim();
  const tag = q.tag;
  if (!isValidClassicAddress(address)) return res.status(400).json({ error: "Enter a valid XRPL classic address." });
  if (tag !== undefined && (!/^\d{1,10}$/.test(String(tag)) || Number(tag) > 4294967295)) {
    return res.status(400).json({ error: "Use a destination tag from 0 to 4294967295." });
  }
  const report = {
    schema: "noshashi.destination-preflight.v1",
    network: "XRPL Mainnet",
    destination: address,
    supplied_tag: tag === undefined ? null : Number(tag),
    scope: "Recipient settings for direct XRP payments. Tag ownership, funding, sender authorization and transaction execution are outside this check.",
  };
  try {
    const { result, endpoint } = await rippleRpcWithSource("account_info", { account: address, ledger_index: "validated" }, 6000);
    const flags = result.account_data?.Flags;
    const index = Number(result.ledger_index);
    if (result.validated !== true || !Number.isSafeInteger(index) || index < 1 ||
        result.account_data?.Account !== address || !Number.isInteger(flags) || flags < 0 || flags > 0xffffffff) {
      return res.status(502).json({ error: "Could not verify the destination against a validated ledger." });
    }
    const checks = {
      requires_destination_tag: Boolean(flags & REQUIRE_TAG),
      deposit_authorization: Boolean(flags & DEPOSIT_AUTH),
      prefers_no_xrp: Boolean(flags & DISALLOW_XRP),
    };
    const findings = [];
    if (checks.requires_destination_tag && tag === undefined) findings.push("DESTINATION_TAG_REQUIRED");
    if (checks.deposit_authorization) findings.push("DEPOSIT_AUTHORIZATION_NEEDS_REVIEW");
    if (checks.prefers_no_xrp) findings.push("RECIPIENT_PREFERS_NO_XRP");
    return reply(res, { ...report, verdict: findings.length ? "REVIEW" : "NO_SETTING_ISSUE_FOUND", checks, findings, ledger_index: index, source: endpoint });
  } catch (error) {
    if (error?.code === "actNotFound") return reply(res, { ...report, verdict: "REVIEW", findings: ["ACCOUNT_NOT_FOUND"], ledger_index: null });
    return res.status(503).json({ error: "XRPL account data is temporarily unavailable." });
  }
}

function receiptAmount(raw) {
  const amount = parseAmount(raw);
  if (!amount) return null;
  if (typeof raw === "string") return { currency: "XRP", drops: raw };
  if (raw.mpt_issuance_id) return { mpt_issuance_id: raw.mpt_issuance_id, value: amount.value };
  return amount;
}
function amountComparison(a, b) {
  if (!a || !b) return "UNKNOWN";
  if (a.currency !== b.currency || a.issuer !== b.issuer ||
      (a.mpt_issuance_id ?? "").toUpperCase() !== (b.mpt_issuance_id ?? "").toUpperCase()) return "INCOMPARABLE";
  const result = compareDecimal(plainDecimal(a.drops ?? a.value), plainDecimal(b.drops ?? b.value));
  return result < 0 ? "LESS" : result > 0 ? "GREATER" : "EXACT";
}

export async function paymentReceipt(req, res) {
  if (!begin(req, res, "payment-receipt")) return;
  const hash = String(queryOf(req).hash ?? "").trim().toUpperCase();
  if (!HASH.test(hash)) return res.status(400).json({ error: "Enter a 64-character transaction hash." });
  try {
    const { result, endpoint } = await rippleRpcWithSource("tx", { transaction: hash, binary: false }, 6000, { maxBytes: 1_048_576 });
    const tx = result.tx_json ?? result;
    const index = Number(result.ledger_index ?? tx.ledger_index);
    const meta = result.meta;
    if (result.validated !== true || !Number.isSafeInteger(index) || index < 1 ||
        String(result.hash ?? tx.hash).toUpperCase() !== hash ||
        (tx.hash !== undefined && String(tx.hash).toUpperCase() !== hash) ||
        (tx.ledger_index !== undefined && Number(tx.ledger_index) !== index)) {
      return res.status(409).json({ error: "The transaction could not be confirmed in a validated ledger." });
    }
    if (tx.TransactionType !== "Payment") return res.status(422).json({ error: "This transaction is not an XRPL Payment." });
    if (!/^(?:tesSUCCESS|tec[A-Z0-9_]+)$/.test(meta?.TransactionResult ?? "")) return res.status(502).json({ error: "Payment metadata was unavailable." });
    const success = meta.TransactionResult === "tesSUCCESS";
    const delivered = receiptAmount(meta.delivered_amount);
    const requested = receiptAmount(tx.DeliverMax ?? tx.Amount);
    // v1 and v2 aliases must not silently disagree when both are returned.
    const consistent = tx.DeliverMax === undefined || tx.Amount === undefined ||
      amountComparison(receiptAmount(tx.DeliverMax), receiptAmount(tx.Amount)) === "EXACT";
    const requestedAmount = consistent ? requested : null;
    const flags = Number.isInteger(tx.Flags) && tx.Flags >= 0 && tx.Flags <= 0xffffffff
      ? Boolean(tx.Flags & 0x00020000) : null;
    return reply(res, {
      schema: "noshashi.payment-receipt.v1", network: "XRPL Mainnet", transaction_hash: hash,
      ledger_index: index, source: endpoint, sender: isValidClassicAddress(tx.Account) ? tx.Account : null, destination: isValidClassicAddress(tx.Destination) ? tx.Destination : null,
      destination_tag: Number.isInteger(tx.DestinationTag) && tx.DestinationTag >= 0 && tx.DestinationTag <= 0xffffffff ? tx.DestinationTag : null, transaction_result: meta.TransactionResult,
      status: !success ? "FAILED" : delivered ? "DELIVERED" : "AMOUNT_UNAVAILABLE",
      delivered_amount: success ? delivered : null,
      requested_amount: requestedAmount, partial_payment_flag: flags,
      amount_comparison: success ? amountComparison(delivered, requestedAmount) : "UNKNOWN",
      requested_amount_scope: "Requested maximum from the transaction, never a substitute for delivered metadata.",
      scope: "One configured ledger source; not independent corroboration or proof of internal credit.",
    });
  } catch (error) {
    if (commercialHistoryUnavailable(error)) return res.status(503).json({ status: "UNRESOLVED", code: "HISTORY_UNAVAILABLE", error: HISTORY_UNAVAILABLE });
    if (error?.code === "txnNotFound") return res.status(404).json({ error: "Transaction not found on the queried XRPL node." });
    return res.status(503).json({ error: "XRPL transaction data is temporarily unavailable." });
  }
}
