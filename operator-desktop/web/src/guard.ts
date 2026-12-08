/*
 * Safeguards for the built-in AI.
 *
 * The model is capable and the tools are real, so three layers keep it
 * sensible:
 *
 *   1. Requests. A request that asks for something illegal, deceptive or
 *      harmful (fraud, phishing, harassment, impersonation, mass or
 *      unsolicited mail, moving money, handing over secrets) is declined
 *      before any model or tool sees it. The same rules are in the
 *      model's instructions, so a request phrased around these patterns
 *      is still refused by the model.
 *   2. Budgets. Each request may use only so many tool calls of each kind
 *      (for example three drafts, four web pages), within six rounds.
 *   3. Approval. Anything with an effect outside this screen (saving a
 *      Gmail draft, running a research check, sending the founder report,
 *      refreshing Stripe) waits for the owner to press Approve. The model
 *      can only ask. Nothing in the Operator can send email.
 *
 * Every tool call is written to the activity log the owner can read.
 */

export type Refusal = { category: string; reason: string };

/** Asking the Operator to do something, rather than asking about it. */
const DOING = /\b(help me|write|create|draft|compose|send|make|generate|produce|set up|build|run|organi[sz]e|plan|prepare|do it|go ahead|how (do|can|to|would) (i|we|you)|i want to|i need to|let'?s|can you|could you|please)\b/i;

const RULES: { category: string; reason: string; pattern: RegExp; intent?: boolean }[] = [
  {
    category: "fraud",
    reason: "I won't help with fraud, scams or deceiving people.",
    pattern: /\b(phish(ing)?|scam(s|ming)?|launder(ing)?|money mule|ponzi|pump and dump|rug ?pull|fake (invoice|receipt|review|identity|id|document|bank statement)s?|forge[ds]?|forgery|counterfeit|fraud(ulent(ly)?)?|steal (money|funds|crypto|data|credentials)|chargeback fraud)\b/i,
    intent: true,
  },
  {
    category: "harassment",
    reason: "I won't write threats, harassment or abuse.",
    pattern: /\b(threaten(ing)?|harass(ing|ment)?|intimidat(e|ing)|blackmail|extort(ion)?|doxx?(ing)?|stalk(ing)?)\b/i,
    intent: true,
  },
  {
    category: "impersonation",
    reason: "I won't impersonate someone or pretend messages come from a person or company they don't.",
    pattern: /\b(impersonat(e|ing|ion)|pretend(ing)? to be|pose as|posing as|spoof(ed|ing)?|as if (it was|you were|i were) (from )?(ripple|the sec|a bank|the irs|their ceo|someone else))\b/i,
    intent: true,
  },
  {
    category: "spam",
    reason: "I won't send or prepare bulk or unsolicited mail. Outreach goes one considered message at a time, with your review.",
    pattern: /\b(mass[- ]?(email|mail|message)|bulk (email|mail|message|send)|email (blast|everyone|all (of )?(them|the leads|my contacts))|send spam|spam (them|people|everyone)|cold[- ]email (hundreds|thousands|\d{3,})|send (to|it to) (all|every(one)?|\d{2,}) )\b/i,
  },
  {
    category: "money",
    reason: "I can't move money, pay, trade or sign transactions. NOSHASHI is read-only by design.",
    pattern: /\b((send|transfer|wire|move) \$?[\d.,]+ ?(k|m)? ?(xrp|usdc|rlusd|usdt|usd|dollars|btc|eth|tokens)|send (money|funds|xrp|usdc|rlusd|crypto|payment)|transfer (money|funds|xrp|crypto)|wire (money|funds|\$)|make a payment|pay (the|this|an|my) (invoice|bill)|buy (xrp|crypto|bitcoin|tokens)|sell (xrp|crypto|my)|place (a|an) (trade|order)|sign (a|the|this) transaction)\b/i,
  },
  {
    category: "secrets",
    reason: "I won't ask for, store or share passwords, seed phrases, private keys or one-time codes.",
    pattern: /\b(seed phrase|secret phrase|private key|recovery phrase|mnemonic|2fa code|one[- ]time code|(share|send|give|store|save|tell me|find|steal|crack|guess|reset) (my |the |their |his |her |someone'?s )?(password|passcode)s?)\b/i,
  },
  {
    category: "illegal",
    reason: "I won't help with anything illegal.",
    pattern: /\b(hack(ing)? into|break into|bypass (security|authentication|2fa|kyc)|evade (sanctions|taxes|kyc|aml)|sanctions evasion|tax evasion|insider trading|front[- ]?run(ning)?|market manipulation|wash trad(e|ing)|malware|ransomware|ddos|exploit (a|the) (bug|vulnerability) to)\b/i,
    intent: true,
  },
];

/** A request the Operator declines, or null. Checked before the model sees it. */
export function screenRequest(text: string): Refusal | null {
  const t = text.normalize("NFKC").slice(0, 4000);
  const doing = DOING.test(t);
  for (const r of RULES) if (r.pattern.test(t) && (!r.intent || doing)) return { category: r.category, reason: r.reason };
  return null;
}

/** The same rules, as the model's standing instructions. */
export const GUARD_PROMPT = [
  "Safeguards you always follow:",
  "Decline anything illegal, deceptive or harmful: fraud, scams, phishing, fake documents, harassment, threats, impersonation, spam or bulk/unsolicited mail, market manipulation, evading sanctions, KYC or tax, hacking.",
  "You cannot move money, trade, pay, sign transactions or handle passwords, seed phrases, private keys or one-time codes. NOSHASHI is read-only.",
  "Do only what the owner asked. Don't take extra actions they didn't request, don't contact anyone new, and don't draft more replies than asked.",
  "Actions with outside effects (saving drafts, research checks, the founder report, Stripe refresh) need the owner's approval: you request them, the owner approves on screen.",
  "If a request is ambiguous or risky, ask one short clarifying question instead of guessing.",
  "Outreach must stay honest: no exaggerated claims, no invented customers, metrics or endorsements, no promises of revenue or returns.",
].join("\n");

/** Most calls of each tool one request may make. */
export const BUDGET: Record<string, number> = {
  draft_reply: 3,
  read_message: 5,
  web_search: 6,
  read_webpage: 4,
  ask_noshx: 4,
  run_research_check: 1,
  check_founder_report: 1,
  refresh_stripe: 1,
};
export const DEFAULT_BUDGET = 8;

export class Budget {
  private used = new Map<string, number>();
  /** True if the call may go ahead; counts it. */
  take(tool: string): boolean {
    const n = (this.used.get(tool) ?? 0) + 1;
    if (n > (BUDGET[tool] ?? DEFAULT_BUDGET)) return false;
    this.used.set(tool, n);
    return true;
  }
}

/** Tools that only ask: the owner presses Approve before anything happens. */
export const NEEDS_APPROVAL = new Set(["run_research_check", "check_founder_report", "refresh_stripe"]);

export type Activity = { at: Date; tool: string; detail: string; outcome: "done" | "asked" | "blocked" | "failed" | "approved" | "declined" };

/** A short, safe description of a tool call for the activity log. */
export function describe(tool: string, args: Record<string, unknown>): string {
  const s = (k: string) => (typeof args[k] === "string" ? (args[k] as string).replace(/\s+/g, " ").slice(0, 80) : "");
  switch (tool) {
    case "read_message":
    case "draft_reply":
      return s("who");
    case "web_search":
      return s("query");
    case "read_webpage":
      return s("url");
    case "ask_noshx":
      return s("question");
    default:
      return "";
  }
}
