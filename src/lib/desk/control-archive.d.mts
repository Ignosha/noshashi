export type ControlName = "requireDestinationTag" | "issuerGlobalFreeze" | "issuerRequireAuth" |
  "trustLineFrozen" | "trustLineAuthorized" | "issuerDeepFrozen" | "holderDeepFrozen" |
  "destinationDepositAuth" | "issuerAllowClawback";

export function verifyControlArchiveFiles(archiveFile: Blob, publicKeyFile: Blob): Promise<{
  transactionHash: string;
  ledgerIndex: number;
  keyId: string;
  /** null means the archive did not record the setting. It never means off. */
  controls: Record<ControlName, boolean | null>;
} | null>;
