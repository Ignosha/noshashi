/*
 * Was this account allowed in this permissioned domain, at this ledger?
 *
 * The rule is the ledger's own (rippled accountInDomain): the domain's owner
 * is always in; anyone else is in while they hold a credential the domain
 * accepts, that they have accepted, and that has not expired. Expiry is
 * judged against the PARENT ledger's close time, because that is the clock
 * a transaction sees while it runs: a credential is expired once that time
 * is later than its Expiration.
 *
 * A public node gives the state after a whole ledger, not between two of its
 * transactions. So the state is read twice, before the ledger (its parent)
 * and after it. If both agree and nothing relied on was touched in between,
 * the answer holds for every transaction in that ledger. If not, the answer
 * is UNDETERMINED. It is never a guess.
 *
 * This file decides and does no I/O. routes/domain-proof.js does the reading.
 */

const RIPPLE_EPOCH = 946_684_800;
const LSF_ACCEPTED = 0x00010000;

export const iso = (seconds) => new Date((seconds + RIPPLE_EPOCH) * 1000).toISOString();

/** Printable text from hex, or null when the bytes were never meant as text. */
export function hexText(hex) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(hex, "hex"));
    return text && !/[\x00-\x1F\x7F]/.test(text) ? text : null;
  } catch {
    return null;
  }
}

/** The pairs a PermissionedDomain entry accepts. */
export const acceptedBy = (domain) =>
  (domain?.AcceptedCredentials ?? []).map(({ Credential: c }) => ({ issuer: c.Issuer, type: c.CredentialType.toUpperCase() }));

/** One credential entry (or null) as a status at `clock`, in XRPL seconds. */
export function credentialStatus(entry, clock) {
  if (!entry) return "NOT_HELD";
  if (entry.Expiration !== undefined && clock > entry.Expiration) return "EXPIRED";
  return entry.Flags & LSF_ACCEPTED ? "VALID" : "NOT_ACCEPTED";
}

/** `held` lines up with acceptedBy(domain): the matching entry, or null. */
function membership(domain, account, held, clock) {
  if (!domain) return { in: false, basis: "NO_SUCH_DOMAIN", lines: [] };
  const lines = acceptedBy(domain).map((want, n) => ({ ...want, entry: held[n] ?? null, status: credentialStatus(held[n], clock) }));
  if (domain.Owner === account) return { in: true, basis: "DOMAIN_OWNER", lines };
  const ok = lines.some((l) => l.status === "VALID");
  return { in: ok, basis: ok ? "CREDENTIAL" : "NO_VALID_CREDENTIAL", lines };
}

const same = (a, b) => a?.PreviousTxnID === b?.PreviousTxnID;

/**
 * One account's answer for every transaction in the ledger.
 * `before` and `after` are { domain, held }, read at the parent and at the
 * ledger itself.
 */
export function judge(account, before, after, clock) {
  const start = membership(before.domain, account, before.held, clock);
  const end = membership(after.domain, account, after.held, clock);
  let verdict = "UNDETERMINED";
  if (!start.in && !end.in) verdict = "NOT_IN_DOMAIN";
  else if (start.in && end.in) {
    // Ownership cannot change hands. A credential or the domain's list can be
    // edited away and back inside one ledger, so both must be untouched.
    const steady = start.basis === "DOMAIN_OWNER" || (same(before.domain, after.domain) &&
      start.lines.some((l, n) => l.status === "VALID" && end.lines[n]?.status === "VALID" && same(l.entry, end.lines[n].entry)));
    if (steady) verdict = "IN_DOMAIN";
  }
  const shown = before.domain ? start : end;
  return {
    account,
    verdict,
    basis: verdict === "UNDETERMINED" ? "CHANGED_IN_THIS_LEDGER" : shown.basis,
    credentials: shown.lines.map(({ issuer, type, entry, status }) => ({
      issuer,
      credential_type: hexText(type),
      credential_type_hex: type,
      status,
      credential_id: entry?.index ?? null,
      expires_at: entry?.Expiration === undefined ? null : iso(entry.Expiration),
      last_changed_by: entry?.PreviousTxnID ?? null,
    })),
  };
}

/** Any NO makes the whole answer NO. A YES needs every account to be a YES. */
export function overall(accounts, complete = true) {
  if (accounts.some((a) => a.verdict === "NOT_IN_DOMAIN")) return "NOT_IN_DOMAIN";
  return complete && accounts.length && accounts.every((a) => a.verdict === "IN_DOMAIN") ? "IN_DOMAIN" : "UNDETERMINED";
}

/**
 * Who took part in a domain transaction: its sender, a payment's receiver,
 * and the owner of each domain offer it actually filled. An offer that was
 * only removed (unfunded, or its owner lost access) was not traded with.
 */
export function partiesOf(tx, meta) {
  const roles = new Map();
  const add = (account, role) => {
    if (!account) return;
    if (!roles.has(account)) roles.set(account, new Set());
    roles.get(account).add(role);
  };
  add(tx.Account, "SENDER");
  if (tx.TransactionType === "Payment") add(tx.Destination, "RECEIVER");
  for (const wrapper of meta?.AffectedNodes ?? []) {
    const node = wrapper.ModifiedNode ?? wrapper.DeletedNode;
    if (node?.LedgerEntryType !== "Offer" || node.FinalFields?.DomainID !== tx.DomainID) continue;
    if (node.PreviousFields?.TakerGets === undefined && node.PreviousFields?.TakerPays === undefined) continue;
    add(node.FinalFields.Account, "FILLED_OFFER_OWNER");
  }
  return [...roles].map(([account, set]) => ({ account, roles: [...set] }));
}
