// The only cloud inputs are an approved case code and audience. Never pass
// chat history, reports, payment identifiers, numbers or uploaded exports.
export const cases = Object.freeze({
  duplicate: [
    "The supplied export shows more than one matching credit. Review those entries before closing the case; do not automatically reverse or resend.",
    "The ledger and the books answer different questions. Here the books show repeated matching credits. Confirm which entries belong to the deposit before taking action.",
  ],
  unknown: [
    "The available evidence does not establish whether the deposit was credited. Check a complete export before closing the case or considering a resend.",
    "Unknown does not mean missing. Gather the missing evidence and recheck before changing the books or sending funds again.",
  ],
  once: [
    "The supplied export shows one matching credit. Confirm the account and time window before recording the evidence.",
    "The on-chain delivery and the matching entry agree within this export. Verify the export covers the right account and period before closing the case.",
  ],
  mismatch: [
    "At least one matched entry differs from the verified delivery. Review the amount and asset before closing the case; do not resend.",
    "A matching reference alone is not enough. Investigate the difference between the delivery and accounting entry before deciding what to do.",
  ],
  unmatched: [
    "The supplied export contains no matching credit. Confirm it covers the deposit and inspect the posting workflow. Do not resend on this evidence alone.",
    "No matching entry in this export is not proof that funds are missing. Confirm the export scope before changing the books or resending.",
  ],
});
const byStatus = new Map([
  ["Duplicate credit", "duplicate"], ["Credit status unknown", "unknown"],
  ["Credited once", "once"], ["Credit mismatch", "mismatch"],
  ["No matching credit in export", "unmatched"],
]);
export const caseFromStatus = (status) => byStatus.get(status) ?? null;
export function validCloudInput(value) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === 2 && typeof value.caseCode === "string" &&
    Object.prototype.hasOwnProperty.call(cases, value.caseCode) &&
    (value.audience === "operator" || value.audience === "founder");
}
export async function explainCase(caseCode, audience, access, options = {}) {
  if (!validCloudInput({ caseCode, audience })) throw new Error("Invalid explanation case");
  if (!access) return { mode: "built-in", text: cases[caseCode][0] };
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 7000);
  options.signal?.addEventListener("abort", cancel, { once: true });
  try {
    if (options.signal?.aborted) return { mode: "built-in", text: cases[caseCode][0] };
    const endpoint = options.sameOrigin || globalThis.location?.origin === "https://www.noshashi.app" ||
      globalThis.location?.origin === "https://noshashi.app"
      ? "/api/noshx-explain" : "https://www.noshashi.app/api/noshx-explain";
    const reply = await fetch(endpoint, {
      method: "POST", credentials: "omit", redirect: "error", cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + access },
      body: JSON.stringify({ caseCode, audience }), signal: controller.signal,
    });
    if (!reply.ok) throw new Error("Cloud unavailable");
    const data = await reply.json();
    if (data.mode !== "hosted" || !cases[caseCode].includes(data.text)) throw new Error("Invalid explanation");
    return { mode: "hosted", text: data.text };
  } catch {
    return { mode: "built-in", text: cases[caseCode][0] };
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", cancel);
  }
}
