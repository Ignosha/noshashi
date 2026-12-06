export type CloudCase = "duplicate" | "unknown" | "once" | "mismatch" | "unmatched";
export type CloudAudience = "operator" | "founder";
export const cases: Readonly<Record<CloudCase, readonly string[]>>;
export function caseFromStatus(status: string): CloudCase | null;
export function validCloudInput(value: unknown): boolean;
export function explainCase(caseCode: CloudCase, audience: CloudAudience, access: string, options?: { signal?: AbortSignal; sameOrigin?: boolean }): Promise<{mode: "hosted" | "built-in", text: string}>;
