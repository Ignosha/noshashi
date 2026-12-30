/** Browser-hosted evaluation builds must not open unlicensed public RPC
 * connections. This compile-time flag is not used by desktop/local builds. */
export const hostedLedgerRestricted = import.meta.env.VITE_NOSHASHI_HOSTED_LEDGER_RESTRICTED === "true";
export const hostedLedgerUnavailable = "Hosted live ledger reading is unavailable until authorized independent sources are configured. Recorded and synthetic exercises remain available.";
