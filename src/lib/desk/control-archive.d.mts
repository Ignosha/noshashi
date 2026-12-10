export function verifyControlArchiveFiles(archiveFile: Blob, publicKeyFile: Blob): Promise<{
  transactionHash: string;
  ledgerIndex: number;
  keyId: string;
} | null>;
