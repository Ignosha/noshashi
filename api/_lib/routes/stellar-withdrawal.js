import { createHash } from "node:crypto";
import { HORIZON, horizonGet, isStellarAccountId } from "../stellar.js";

export const USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const MAX_AMOUNT = 9223372036854775807n;
const MAX_UINT64 = 18446744073709551615n;
const HASH = /^[a-f0-9]{64}$/;
const MAX_LEDGER_AGE_SECONDS = 120;

function units(value) {
  if (typeof value !== "string" || !/^\d{1,12}(?:\.\d{1,7})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 10000000n + BigInt(fraction.padEnd(7, "0"));
}

function isUint64(value) {
  return typeof value === "string" && /^(0|[1-9]\d{0,19})$/.test(value) && BigInt(value) <= MAX_UINT64;
}

function readIntent(body) {
  const { mode, destination, amount, memoId = null, operationId = null } = body ?? {};
  const amountUnits = units(amount);
  if (!["preflight", "reconcile"].includes(mode) || !isStellarAccountId(destination)
    || amountUnits === null || amountUnits <= 0n || amountUnits > MAX_AMOUNT
    || (memoId !== null && !isUint64(memoId))
    || (mode === "reconcile" ? !isUint64(operationId) || operationId === "0" : operationId !== null)) return null;

  return { mode, destination, amount, memoId, operationId };
}

async function readDestination(intent, get, now) {
  const [account, ledgerReply] = await Promise.all([
    get(`/accounts/${intent.destination}`).catch(error => {
      if (error.code === "notFound") return null;
      throw error;
    }),
    get("/ledgers?order=desc&limit=1"),
  ]);
  const ledger = ledgerReply?._embedded?.records?.[0];
  const ledgerAge = (now - Date.parse(ledger?.closed_at)) / 1000;
  if (!Number.isSafeInteger(ledger?.sequence) || ledger.sequence <= 0
    || !Number.isFinite(ledgerAge) || ledgerAge < -5 || ledgerAge > MAX_LEDGER_AGE_SECONDS) {
    return { verdict: "HOLD", reason: "ledger-freshness-unverified" };
  }
  if (account === null) return { verdict: "HOLD", reason: "destination-not-observed", ledgerIndex: ledger.sequence };
  if (account.account_id !== intent.destination || !Array.isArray(account.balances)) {
    return { verdict: "HOLD", reason: "destination-evidence-incomplete", ledgerIndex: ledger.sequence };
  }
  return stellarCapacity(account, intent, ledger.sequence);
}

export function stellarCapacity(account, intent, ledgerIndex, issuer = USDC_ISSUER, currency = "USDC") {
  const line = account.balances.find(balance => balance.asset_type === (currency.length <= 4 ? "credit_alphanum4" : "credit_alphanum12")
    && balance.asset_code === currency && balance.asset_issuer === issuer);
  if (!line) return { verdict: "NO-GO", reason: (currency === "USDC" ? "usdc-" : "asset-") + "trustline-missing", ledgerIndex };
  if (line.is_authorized === false) return { verdict: "NO-GO", reason: (currency === "USDC" ? "usdc-" : "asset-") + "trustline-not-authorized", ledgerIndex };
  const balance = units(line.balance);
  const limit = units(line.limit);
  const buying = units(line.buying_liabilities);
  if (line.is_authorized !== true || [balance, limit, buying].includes(null) || balance + buying > limit) {
    return { verdict: "HOLD", reason: "trustline-evidence-incomplete", ledgerIndex };
  }
  const capacity = limit - balance - buying;
  const enough = capacity >= units(intent.amount);
  return {
    verdict: enough ? "GO" : "NO-GO",
    reason: enough ? "destination-checks-passed" : "insufficient-trustline-capacity",
    ledgerIndex,
    availableCapacityInBaseUnits: capacity.toString(),
  };
}

async function reconcile(intent, get) {
  const operation = await get(`/operations/${intent.operationId}`);
  if (operation?.id !== intent.operationId || !HASH.test(operation.transaction_hash ?? "")) {
    return { verdict: "HOLD", reason: "operation-evidence-incomplete" };
  }
  const hash = operation.transaction_hash;
  const tx = await get(`/transactions/${hash}`);
  if (tx?.hash !== hash || !Number.isSafeInteger(tx.ledger) || tx.ledger <= 0
    || typeof tx.successful !== "boolean" || typeof operation.transaction_successful !== "boolean") {
    return { verdict: "HOLD", reason: "transaction-evidence-incomplete", transactionHash: hash };
  }
  const evidence = { transactionHash: hash, ledgerIndex: tx.ledger };
  if (!tx.successful || !operation.transaction_successful) {
    return { verdict: "NO-GO", reason: "transaction-failed", ...evidence };
  }
  if (operation.type !== "payment" || operation.to_muxed || operation.to_muxed_id) {
    return { verdict: "HOLD", reason: "unsupported-operation-or-routing", ...evidence };
  }
  const observedUnits = units(operation.amount);
  if (!isStellarAccountId(operation.to) || observedUnits === null || observedUnits <= 0n
    || typeof operation.asset_type !== "string"
    || !["none", "id", "text", "hash", "return"].includes(tx.memo_type)
    || (tx.memo_type === "id" && !isUint64(tx.memo))) {
    return { verdict: "HOLD", reason: "payment-evidence-incomplete", ...evidence };
  }
  const checks = {
    asset: operation.asset_type === "credit_alphanum4" && operation.asset_code === "USDC" && operation.asset_issuer === USDC_ISSUER,
    destination: operation.to === intent.destination,
    amount: observedUnits === units(intent.amount),
    memo: intent.memoId === null ? tx.memo_type === "none" : tx.memo_type === "id" && tx.memo === intent.memoId,
  };
  const match = Object.values(checks).every(Boolean);
  return { verdict: match ? "GO" : "NO-GO", reason: match ? "payment-matched" : "payment-mismatch", ...evidence, checks };
}

export default async function stellarWithdrawal(req, res, { fetchImpl = fetch, now = Date.now() } = {}) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const intent = readIntent(req.body);
  if (!intent) {
    return res.status(400).json({
      error: "Supply mode (preflight or reconcile), a G-address destination, and a positive decimal USDC amount as a string. An optional memoId must be a uint64 string. Reconcile requires a Stellar payment operationId string.",
    });
  }

  const get = path => horizonGet(path, { fetchImpl });
  let result;
  try {
    result = intent.mode === "preflight" ? await readDestination(intent, get, now) : await reconcile(intent, get);
  } catch {
    result = { verdict: "HOLD", reason: "horizon-evidence-unavailable" };
  }

  const receipt = {
    schema: "noshashi.stellar-withdrawal.v1",
    network: "stellar-pubnet",
    asset: { code: "USDC", issuer: USDC_ISSUER },
    source: HORIZON,
    evaluatedAt: new Date(now).toISOString(),
    intent,
    result,
  };
  const receiptJson = JSON.stringify(receipt);
  const digest = createHash("sha256").update(receiptJson).digest("hex");
  return res.status(200).json({ receipt, receiptJson, digest });
}
