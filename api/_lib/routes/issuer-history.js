/*
 * GET /api/issuer-history?issuer=r…
 *
 * What an issuer has done with its authority: every freeze, unfreeze,
 * clawback, key change, signer-list change and change of its own flags,
 * read from validated ledgers. See api/_lib/issuer-history.js for what
 * counts and how coverage is reported.
 *
 * Free and unauthenticated, one issuer per request, fifteen minutes at
 * the edge: authority changes are rare, and the reading is several
 * account_tx pages. The Listing review and History reports embed the
 * same reading.
 */

import { readIssuerHistory, issuerHistoryCsv, selectTrustlineHistory, validTrustlineScope, readTrustlineState } from "../issuer-history.js";
import { ADDRESS_RE } from "../authority.js";
import { queryOf } from "../query.js";

export default async function handler(req, res, deps = {}) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const query = queryOf(req);
  const format = query.format ?? "json";
  if (format !== "json" && format !== "csv") return res.status(400).json({ error: "format must be json or csv." });
  const issuer = String(query.issuer ?? "").trim();
  if (!ADDRESS_RE.test(issuer)) {
    return res.status(400).json({ error: "Pass ?issuer= an XRPL classic address. They begin with r." });
  }
  const holder = query.holder;
  const currency = query.currency;
  const scoped = holder !== undefined || currency !== undefined;
  if (scoped && !validTrustlineScope(issuer, holder, currency)) return res.status(400).json({ error: "Specify one valid holder classic address and raw issued currency code together." });
  if (query.view !== undefined && query.view !== "state") return res.status(400).json({ error: "view must be omitted or state." });
  if (query.view === "state" && (!scoped || format !== "json")) return res.status(400).json({ error: "State view requires holder and currency, with JSON format." });
  try {
    if (query.view === "state") {
      const state = await readTrustlineState(issuer, holder, currency, deps.stateRpc);
      res.setHeader("Access-Control-Allow-Origin", "*");
      return res.status(200).json({ schema: "noshashi.issuer-trustline-state.v1", ...state });
    }
    let history = await readIssuerHistory(issuer, deps.rpc ? { rpc: deps.rpc } : {});
    if (scoped) history = selectTrustlineHistory(history, holder, currency);
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=900, stale-while-revalidate=3600");
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (format === "csv") {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Disposition", "attachment; filename=issuer-authority-history.csv");
      return res.status(200).send(issuerHistoryCsv(history));
    }
    return res.status(200).json(history);
  } catch (error) {
    const code = error?.code;
    if (code === "actNotFound") return res.status(404).json({ error: "No account exists at that address on the XRP Ledger." });
    return res.status(502).json({
      error: "Could not read the XRP Ledger. Try again shortly.",
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}
