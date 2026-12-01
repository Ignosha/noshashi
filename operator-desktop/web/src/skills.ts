/*
 * The command bar's language: /skills and @sources.
 *
 * A skill is a saved prompt run with one keystroke: "/triage", or
 * "/research XRPL stablecoins" where the words after the name fill
 * {input}. A source is an @-mention that points the Operator at one of
 * its own readers: "@calendar", "@gmail", "@leads", "@news", "@updates",
 * "@web", "@noshx". Built-in skills ship with the app; the owner's own are
 * saved on this Mac (prefs, validated natively).
 */

export type Skill = { name: string; prompt: string; hint?: string; builtIn?: boolean };

export const SKILL_NAME = /^[a-z][a-z0-9-]{1,23}$/;
export const MAX_SKILLS = 20;
export const MAX_SKILL_PROMPT = 600;

export const BUILT_IN_SKILLS: Skill[] = [
  { name: "brief", hint: "Meetings, replies waiting and the review queue", prompt: "Brief me." },
  { name: "triage", hint: "Who is waiting on you, most urgent first", prompt: "List the outreach replies waiting on me, most urgent first, with one line on what each one wants." },
  { name: "draft", hint: "/draft Ada: we can do Thursday", prompt: "Draft a reply to {input}" },
  { name: "research", hint: "Search the web and summarise with sources", prompt: "Research {input} on the web. Summarise what you find in five short lines and name the sources." },
  { name: "summarize", hint: "Summarise a page: /summarize https://…", prompt: "Read the web page {input} and summarise it in five short lines." },
  { name: "ledger", hint: "An XRPL address, token, issuer or transaction", prompt: "Ask NOSHX about {input} on the XRP Ledger." },
  { name: "news", hint: "Today's XRP headlines in three lines", prompt: "Give me today's XRP news headlines in three lines." },
  { name: "pipeline", hint: "Lead counts by stage", prompt: "How do my leads look in the pipeline?" },
].map((s) => ({ ...s, builtIn: true }));

export type Source = { key: string; label: string; phrase: string; tool: string };

/** `phrase` replaces the mention so the Operator's own intents still read it without a model. */
export const SOURCES: Source[] = [
  { key: "calendar", label: "Calendar", phrase: "my calendar meetings", tool: "list_meetings" },
  { key: "gmail", label: "Outreach in Gmail", phrase: "my outreach replies", tool: "list_outreach" },
  { key: "leads", label: "Leads pipeline", phrase: "my leads", tool: "pipeline" },
  { key: "news", label: "XRP newsroom", phrase: "the XRP news", tool: "xrp_news" },
  { key: "updates", label: "NOSHASHI updates", phrase: "NOSHASHI updates", tool: "noshashi_updates" },
  { key: "web", label: "The web", phrase: "the web", tool: "web_search" },
  { key: "noshx", label: "NOSHX and the live ledger", phrase: "NOSHX", tool: "ask_noshx" },
];

/** Skills from prefs, kept only if they would pass the native check. */
export function readSkills(value: unknown): Skill[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set(BUILT_IN_SKILLS.map((s) => s.name));
  const out: Skill[] = [];
  for (const item of value) {
    const name = typeof item?.name === "string" ? item.name : "";
    const prompt = typeof item?.prompt === "string" ? item.prompt : "";
    if (!SKILL_NAME.test(name) || seen.has(name) || !prompt.trim() || prompt.length > MAX_SKILL_PROMPT) continue;
    seen.add(name);
    out.push({ name, prompt });
    if (out.length === MAX_SKILLS) break;
  }
  return out;
}

/** Why a new skill can't be saved, or null. */
export function skillProblem(name: string, prompt: string, existing: Skill[]): string | null {
  if (!SKILL_NAME.test(name)) return "Names are 2–24 lowercase letters, numbers or hyphens, starting with a letter.";
  if (BUILT_IN_SKILLS.some((s) => s.name === name)) return `/${name} is built in.`;
  if (existing.some((s) => s.name === name)) return `/${name} already exists.`;
  if (!prompt.trim()) return "Write what the skill should ask.";
  if (prompt.length > MAX_SKILL_PROMPT) return `Keep the prompt under ${MAX_SKILL_PROMPT} characters.`;
  if (existing.length >= MAX_SKILLS) return `You can save up to ${MAX_SKILLS} skills.`;
  return null;
}

export type Expanded = { text: string; tools: string[]; skill: string | null; error: string | null };

/** Turns command-bar input into the request the Operator answers. */
export function expand(input: string, custom: Skill[]): Expanded {
  let text = input.replace(/\s+/g, " ").trim().slice(0, 2000);
  let skill: string | null = null;
  const slash = /^\/([a-z][a-z0-9-]*)(?:\s+(.*))?$/.exec(text);
  if (slash) {
    const found = [...BUILT_IN_SKILLS, ...custom].find((s) => s.name === slash[1]);
    if (!found) return { text, tools: [], skill: null, error: `There is no /${slash[1]} skill.` };
    const rest = (slash[2] ?? "").trim();
    if (found.prompt.includes("{input}") && !rest) return { text, tools: [], skill: found.name, error: `/${found.name} needs something after it: ${found.hint ?? found.prompt}` };
    text = found.prompt.includes("{input}") ? found.prompt.split("{input}").join(rest) : rest ? `${found.prompt} ${rest}` : found.prompt;
    skill = found.name;
  }
  const tools: string[] = [];
  text = text.replace(/(^|\s)@([a-z]+)\b/gi, (whole, lead: string, key: string) => {
    const source = SOURCES.find((s) => s.key === key.toLowerCase());
    if (!source) return whole;
    if (!tools.includes(source.tool)) tools.push(source.tool);
    return `${lead}${source.phrase}`;
  });
  return { text: text.trim(), tools, skill, error: null };
}

/** The request as the built-in AI receives it: sources become a tool hint. */
export const forModel = (e: Expanded) => (e.tools.length ? `${e.text}\n\n(Use these Operator tools for this: ${e.tools.join(", ")}.)` : e.text);

/** What to suggest for the word being typed: skills after "/", sources after "@". */
export function suggest(input: string, custom: Skill[]): { kind: "skill"; items: Skill[] } | { kind: "source"; items: Source[]; at: number } | null {
  const slash = /^\/([a-z0-9-]*)$/.exec(input);
  if (slash) return { kind: "skill", items: [...BUILT_IN_SKILLS, ...custom].filter((s) => s.name.startsWith(slash[1])) };
  const at = /(^|\s)@([a-z]*)$/i.exec(input);
  if (at) return { kind: "source", items: SOURCES.filter((s) => s.key.startsWith(at[2].toLowerCase())), at: input.length - at[2].length - 1 };
  return null;
}
