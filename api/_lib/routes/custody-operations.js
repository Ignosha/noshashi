import { rippleRpcWithSource, signerListOf } from "../authority.js";
import { isValidClassicAddress } from "../classic-address.js";
import { queryOf } from "../query.js";
import { begin, reply } from "../ledger-response.js";

function signerReport(result) {
  const { list, unreadable } = signerListOf(result);
  if (unreadable) throw new Error(unreadable);
  if (!list) return { status: "NO_SIGNER_LIST" };
  const quorum = list.SignerQuorum;
  const entries = list.SignerEntries?.map(({ SignerEntry }) => SignerEntry);
  if (!Number.isInteger(quorum) || quorum < 1 || !entries?.length ||
      !entries.every(e => isValidClassicAddress(e?.Account) && Number.isInteger(e.SignerWeight) && e.SignerWeight > 0) ||
      new Set(entries.map(e => e.Account)).size !== entries.length) throw new Error("Invalid signer list");
  entries.sort((a, b) => b.SignerWeight - a.SignerWeight);
  const total = entries.reduce((sum, e) => sum + e.SignerWeight, 0);
  if (total < quorum) throw new Error("Unreachable quorum");
  let weight = 0;
  let minimum = 0;
  while (weight < quorum) weight += entries[minimum++].SignerWeight;
  return {
    status: "SIGNER_LIST_PRESENT", quorum_weight: quorum, total_weight: total,
    signer_count: entries.length, minimum_signers: minimum,
    indispensable_signers: entries.filter(e => total - e.SignerWeight < quorum).map(e => e.Account),
    scope: "Signer-list weight only. Key availability, common ownership and other signing paths require separate review.",
  };
}

function accountCheck(route, summarize, validate = () => true) {
  return async (req, res) => {
    if (!begin(req, res, route)) return;
    const query = queryOf(req);
    const account = String(query.account ?? "").trim();
    if (!isValidClassicAddress(account)) return res.status(400).json({ error: "Enter a valid XRPL classic address." });
    if (!validate(query)) return res.status(400).json({ error: "Enter a batch size from 1 to 250." });
    try {
      const params = { account, ledger_index: "validated" };
      if (route === "signer-quorum") params.signer_lists = true;
      const { result, endpoint } = await rippleRpcWithSource("account_info", params, 6000);
      if (result.validated !== true || result.account_data?.Account !== account ||
          !Number.isSafeInteger(result.ledger_index) || result.ledger_index < 1) throw new Error("Invalid snapshot");
      return reply(res, { schema: `noshashi.${route}.v1`, network: "XRPL Mainnet", account,
        ledger_index: result.ledger_index, source: endpoint, ...summarize(result, query) });
    } catch (error) {
      if (error?.code === "actNotFound") return res.status(404).json({ error: "Account not found." });
      return res.status(503).json({ error: "A complete validated account snapshot was unavailable." });
    }
  };
}

export const signerQuorum = accountCheck("signer-quorum", signerReport);
export const ticketCapacity = accountCheck("ticket-capacity", (result, query) => {
  const available = result.account_data.TicketCount === undefined ? 0 : result.account_data.TicketCount;
  if (!Number.isInteger(available) || available < 0 || available > 250) throw new Error("Invalid ticket count");
  const planned = Number(query.batch);
  return { available_tickets: available, planned_transactions: planned, shortfall: Math.max(0, planned - available),
    status: available >= planned ? "BATCH_COVERED" : "MORE_TICKETS_NEEDED",
    scope: "Snapshot assuming one Ticket per transaction. Concurrent transactions can consume Tickets after this ledger." };
}, query => /^[1-9]\d{0,2}$/.test(String(query.batch)) && Number(query.batch) <= 250);
