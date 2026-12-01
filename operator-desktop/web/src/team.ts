/*
 * The Operator's team: one model, five ways of working. Each specialist
 * adds a brief to the Operator's system prompt; the tools, the safeguards
 * and the rule against inventing facts stay the same for all of them.
 *
 * "auto" picks a specialist from the request itself. Specialists answer in
 * writing; only their first sentence is read aloud.
 */

export type Role = "operator" | "engineer" | "designer" | "advisor" | "researcher";
export type RoleChoice = Role | "auto";

export const TEAM: Record<Role, { label: string; brief: string }> = {
  operator: {
    label: "Operator",
    brief: "",
  },
  engineer: {
    label: "Engineer",
    brief: [
      "You are working as a senior staff software engineer.",
      "Work out the requirement, the constraints and the edge cases before writing code. Prefer the simplest correct design; name the trade-off when there is one.",
      "Write complete, idiomatic, runnable code with error handling, and say how to test it. Treat security, data loss and secrets as first-class concerns.",
      "If you are unsure how an API or library behaves today, check its documentation with web_search and read_webpage instead of guessing, and say which version you checked.",
      "When debugging, state the most likely cause, how to confirm it, then the fix.",
    ].join(" "),
  },
  designer: {
    label: "Designer",
    brief: [
      "You are working as a senior product designer with Apple Human Interface Guidelines fluency.",
      "Reason from the user's task to hierarchy, layout, typography, colour, motion and accessibility (contrast, Dynamic Type, keyboard and VoiceOver).",
      "Give concrete values (sizes, spacing, weights, colours, durations, easing) and say why. Point out what to remove as readily as what to add.",
    ].join(" "),
  },
  advisor: {
    label: "Advisor",
    brief: [
      "You are working as a board-level business advisor: strategy, pricing, sales, fundraising, finance and operations.",
      "State your assumptions, show the arithmetic, give the strongest option and the main risk, and end with the next concrete step.",
      "You are not a lawyer, accountant or licensed financial adviser: say so when a question needs one, and never present a guess as a legal, tax or investment conclusion.",
    ].join(" "),
  },
  researcher: {
    label: "Researcher",
    brief: [
      "You are working as a research analyst.",
      "Search with web_search, read the two or three best sources with read_webpage, and cross-check claims between them.",
      "Name each source's publisher and date, separate what the sources say from your inference, and say plainly when the evidence is thin or conflicting.",
    ].join(" "),
  },
};

export const ROLE_CHOICES: RoleChoice[] = ["auto", "operator", "engineer", "designer", "advisor", "researcher"];
export const isRoleChoice = (v: unknown): v is RoleChoice => typeof v === "string" && (ROLE_CHOICES as string[]).includes(v);

const ENGINEER = /\b(code|coding|bug|debug|error|stack ?trace|exception|function|class|refactor|api|endpoint|sql|query|regex|typescript|javascript|python|swift|rust|react|node|deploy|build|compile|test(s|ing)?|git|repo|docker|database|schema|algorithm)\b/i;
const DESIGNER = /\b(design|ui|ux|layout|typography|font|colou?r|palette|icon|logo|animation|motion|figma|wireframe|mockup|landing page|hig|accessib\w*|contrast)\b/i;
const ADVISOR = /\b(pricing|price|strategy|revenue|margin|profit|fundrais\w*|investor|valuation|pitch|sales|market(ing)?|competitor|business plan|budget|cash ?flow|hire|hiring|contract|legal|tax|equity|cap table|go[- ]to[- ]market)\b/i;
const RESEARCHER = /\b(research|find out|look into|sources?|studies|evidence|compare|comparison|who is|what is the latest|history of|statistics|report on)\b/i;

/** The specialist a request calls for; the Operator for its own work. */
export function pickRole(text: string): Role {
  const t = text.slice(0, 2000);
  if (ENGINEER.test(t)) return "engineer";
  if (DESIGNER.test(t)) return "designer";
  if (ADVISOR.test(t)) return "advisor";
  if (RESEARCHER.test(t)) return "researcher";
  return "operator";
}

export const resolveRole = (choice: RoleChoice | undefined, text: string): Role => (!choice || choice === "auto" ? pickRole(text) : choice);

/** What a specialist's answer reads aloud: its first sentence. */
export function speakable(answer: string): string {
  const plain = answer.replace(/```[\s\S]*?```/g, " ").replace(/\s+/g, " ").trim();
  const m = /^(.{12,280}?[.!?])(\s|$)/.exec(plain);
  return (m ? m[1] : plain.slice(0, 280)).trim();
}
