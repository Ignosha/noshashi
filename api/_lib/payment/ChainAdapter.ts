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
export interface ChainAdapter {
  readonly chainId: string;
  getAssetControls(assetId: string): Promise<AssetControlReport>;
  getLiquidityDepth(assetId: string, amount: string): Promise<LiquidityReport>;
  verifyDestination(
    address: string,
    assetId: string,
  ): Promise<DestinationReport>;
}
