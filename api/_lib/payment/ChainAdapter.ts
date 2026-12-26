export interface AssetControlReport {
  canonical: boolean | null;
  mintAuthority?: string | null;
  authorization?: boolean;
  freeze: boolean;
  clawback: boolean;
  blacklist: boolean;
  upgradeable: boolean;
  pausable?: boolean;
  paused: boolean;
  review: string[];
}
export interface DestinationReport {
  exists: boolean;
  ready: boolean;
  blockers: string[];
  review: string[];
}
export interface LiquidityReport {
  fillable: boolean;
  slippageBps: number | null;
}
export interface LedgerContext {
  chain: string;
  ledger_index_or_block: string;
  timestamp_utc: string;
  finality_status: "validated" | "finalized";
}
// Register implementations in adapters.js. Every method rejects when evidence
// is missing or inconsistent. The verifier turns a rejection into HOLD.
export interface ChainAdapter {
  readonly chainId: string;
  // Raw provider replies by read name. They are bound into the evidence hash.
  readonly readings: Record<string, unknown>;
  // Confirms the network and pins the ledger. Call before any other method.
  start(): Promise<LedgerContext>;
  getAssetControls(assetId: string): Promise<AssetControlReport>;
  getLiquidityDepth(assetId: string, amount: string): Promise<LiquidityReport>;
  verifyDestination(
    address: string,
    assetId: string,
  ): Promise<DestinationReport>;
}
