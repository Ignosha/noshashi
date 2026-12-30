/*
 * One function for the free public reads:
 *
 *   /api/badge         -> api/_lib/routes/badge.js
 *   /api/book          -> api/_lib/routes/book.js
 *   /api/delivered     -> api/_lib/routes/delivered.js
 *   /api/issuer-state  -> api/_lib/routes/issuer-state.js
 *   /api/treasury      -> api/_lib/routes/treasury.js
 *   /api/book-health   -> api/_lib/routes/book-health.js
 *   /api/v1/asset-risk -> api/_lib/routes/asset-risk.js
 *   /api/stellar/authority -> api/_lib/routes/stellar-authority.js
 *   /api/issuer-history -> api/_lib/routes/issuer-history.js
 *   /api/mpt-authority -> api/_lib/routes/mpt-authority.js
 *   /api/v1/rippling   -> api/_lib/routes/rippling.js
 *   /api/v1/rippling/batch, /api/v1/rippling/issuer -> api/_lib/routes/rippling-pro.js
 *   /api/v1/stablecoin/{controls,depth,payment,reconcile,report,supply-log,lookalikes,preflight,statement,compare,events,crosschain} -> api/_lib/routes/stablecoin.js
 *
 *   /api/v1/domain-proof -> api/_lib/routes/domain-proof.js
 *
 *   /mcp               -> api/_lib/routes/mcp.js
 *
 * They share one function, not six, because the Hobby plan deploys at most
 * twelve and the site already used eleven (a deployment over the limit
 * fails outright). The public URLs are unchanged: vercel.json rewrites each
 * to /api/tools?tool=<name>, keeping the caller's own query string.
 * tests/function-count.test.js keeps the total at or under twelve.
 */

import accountTrustlines from "./_lib/routes/account-trustlines.js";
import ledgerSummary from "./_lib/routes/ledger-summary.js";
import protectSandbox from "./_lib/routes/protect-sandbox.js";
import domainProof from "./_lib/routes/domain-proof.js";
import mcp from "./_lib/routes/mcp.js";
import replayCheck from "./_lib/routes/replay-check.js";
import terminal from "./_lib/routes/terminal.js";
import rlusd from "./_lib/routes/rlusd.js";
import settlementCheck, { depositTriage } from "./_lib/routes/settlement-check.js";
import badge from "./_lib/routes/badge.js";
import book from "./_lib/routes/book.js";
import delivered from "./_lib/routes/delivered.js";
import issuerState from "./_lib/routes/issuer-state.js";
import treasury from "./_lib/routes/treasury.js";
import bookHealth from "./_lib/routes/book-health.js";
import assetRisk from "./_lib/routes/asset-risk.js";
import stellarWithdrawal from "./_lib/routes/stellar-withdrawal.js";
import stellarAuthority from "./_lib/routes/stellar-authority.js";
import issuerHistory from "./_lib/routes/issuer-history.js";
import mptAuthority from "./_lib/routes/mpt-authority.js";
import rippling from "./_lib/routes/rippling.js";
import { batch as ripplingBatch, issuerScan as ripplingIssuer } from "./_lib/routes/rippling-pro.js";
import { destinationPreflight, paymentReceipt } from "./_lib/routes/payment-evidence.js";
import { signerQuorum, ticketCapacity } from "./_lib/routes/custody-operations.js";
import { controls as stablecoinControls, depth as stablecoinDepth, payment as stablecoinPayment, reconcile as stablecoinReconcile, report as stablecoinReport, supplyLog as stablecoin_supplyLog, lookalikes as stablecoin_lookalikes, preflight as stablecoin_preflight, statement as stablecoin_statement, compare as stablecoin_compare, events as stablecoin_events, crosschain as stablecoin_crosschain } from "./_lib/routes/stablecoin.js";
import { queryOf } from "./_lib/query.js";
import withdrawalRehearsalSample from "./_lib/routes/withdrawal-rehearsal-sample.js";

import xrpCorridor from "./_lib/routes/xrp-corridor.js";

import verifyPayment from "./_lib/routes/verify-payment.js";
const ROUTES = { "v1/account-trustlines": accountTrustlines, "ledger-summary": ledgerSummary, "v1/protect/sandbox": protectSandbox, "v1/verify-payment": verifyPayment, mcp, "v1/domain-proof": domainProof, "replay-check": replayCheck, "v1/xrp-corridor/readiness": xrpCorridor, "stellar/withdrawal": stellarWithdrawal, "v1/rehearsals/sample": withdrawalRehearsalSample, "v1/stablecoin/controls": stablecoinControls, "v1/stablecoin/depth": stablecoinDepth, "v1/stablecoin/payment": stablecoinPayment, "v1/stablecoin/reconcile": stablecoinReconcile, "v1/stablecoin/report": stablecoinReport, "v1/stablecoin/supply-log": stablecoin_supplyLog, "v1/stablecoin/lookalikes": stablecoin_lookalikes, "v1/stablecoin/preflight": stablecoin_preflight, "v1/stablecoin/statement": stablecoin_statement, "v1/stablecoin/compare": stablecoin_compare, "v1/stablecoin/events": stablecoin_events, "v1/stablecoin/crosschain": stablecoin_crosschain, "v1/signer-quorum": signerQuorum, "v1/ticket-capacity": ticketCapacity, "v1/destination-preflight": destinationPreflight, "v1/payment-receipt": paymentReceipt, terminal, rlusd, "settlement-check": settlementCheck, "v1/deposit-triage": depositTriage, badge, book, delivered, "issuer-state": issuerState, treasury, "book-health": bookHealth, "asset-risk": assetRisk, "v1/asset-risk": assetRisk, "stellar-authority": stellarAuthority, "stellar/authority": stellarAuthority, "issuer-history": issuerHistory, "mpt-authority": mptAuthority, rippling, "v1/rippling": rippling, "rippling-batch": ripplingBatch, "v1/rippling/batch": ripplingBatch, "rippling-issuer": ripplingIssuer, "v1/rippling/issuer": ripplingIssuer };

export default function handler(req, res) {
  // vercel.json adds ?tool=; the public path (/api/book) names it too, in
  // case the rewritten query is not what reaches the function.
  const q = queryOf(req);
  const requested = String(q.tool ?? "");
  const path = String(q.__path ?? "").replace(/^\/api\//, "").replace(/\/$/, "");
  const name = path === "replay-check" ? path : (Object.hasOwn(ROUTES, requested) ? requested : path);
  const route = Object.hasOwn(ROUTES, name) ? ROUTES[name] : null;
  if (!route) return res.status(404).json({ error: "Not found", routes: Object.keys(ROUTES).filter((r) => r !== "asset-risk" && r !== "stellar-authority" && r !== "v1/protect/sandbox").map((r) => `/api/${r}`) });
  return route(req, res);
}
