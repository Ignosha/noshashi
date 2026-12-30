import { tokens, type Hit } from "../knowledge";
import reference from "@/lib/docs/reference.json";

type Scene = { name: string; plan: string; summary: string };
const SCENES = (reference as { scenes: Scene[] }).scenes;

const SCREEN_GENERIC = tokens("noshashi noshx plan plans need use screen screens help feature which tool tools we our us want get way much many cost price pay");

/** Questions that ask what to use, where, or how. */
export const WHERE = /\bwhich\b|\bwhat (screen|tool|plan|should)|how (do|can|does|should) (i|we|noshashi)|\bhelp\b|\bneed\b|\buse\b|where (do|can)|feature/i;

/**
 * The screens whose own description best matches the question, with the
 * plan each needs. Taken from the app's screen reference, so it names
 * only screens that exist.
 */
export function relatedScreens(question: string, limit = 3): Scene[] {
  const terms = new Set(tokens(question));
  // Words that ask *for* a screen say nothing about which one.
  for (const generic of SCREEN_GENERIC) terms.delete(generic);
  return SCENES.map((scene) => {
    const words = tokens(`${scene.name} ${scene.name} ${scene.summary}`);
    const hits = words.filter((w) => terms.has(w)).length;
    return { scene, score: hits / Math.sqrt(words.length + 4) };
  })
    .filter((s) => s.score > 0.12)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.scene);
}

// ————— Answers from NOSHASHI's pages —————

function sentences(text: string): string[] {
  return text
    .replace(/^Q: .*$/m, "")
    .replace(/^A: /m, "")
    // No lookbehind: WebKit before Safari 16.4, which the macOS app runs
    // on, cannot parse one, and the whole screen would fail to load.
    .replace(/([.!?])\s+/g, "$1\n")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25 && !/^[|·—-]/.test(s));
}

/**
 * The most relevant sentences from the best passages, kept in their
 * original order so the answer reads as the page wrote it. A passage
 * that is itself a question and answer (help, the knowledge check, the
 * word list) is quoted whole.
 */
export function answerFromPages(question: string, hits: Hit[]): string {
  if (hits.length === 0) return "";
  const terms = new Set(tokens(question));
  const top = hits[0];

  // A passage that is itself an answer (help, the knowledge check, a
  // plan) is quoted whole when it is the best hit or a close second: a
  // page that repeats the same help answer can outrank the answer itself.
  const DIRECT = /^(Help ›|Support ›|Learn NOSHASHI › Knowledge check|Pricing ›)/;
  const direct = hits.slice(0, 2).find((hit) => DIRECT.test(hit.title) && hit.score >= top.score * 0.85);
  if (direct) {
    let text = direct.text.replace(/^Q: .*\nA: /, "");
    // Help passages lead with their question, which the title already carries.
    if (/^(Help|Support) ›/.test(direct.title)) text = text.split("\n").slice(1).join("\n") || text;
    return `${text}\n\nSource: ${direct.title} · ${direct.source}`;
  }

  // Word list: answer with the matching definition.
  if (top.title.startsWith("Learn NOSHASHI › Word list")) {
    const line = top.text.split("\n").find((l) => tokens(l.split(":")[0]).some((t) => terms.has(t)));
    if (line) return `${line}\n\nSource: NOSHASHI word list · ${top.source}`;
  }

  const scored = hits.slice(0, 3).flatMap((hit, rank) =>
    sentences(hit.text).map((sentence, position) => {
      const words = tokens(sentence);
      const overlap = words.filter((w) => terms.has(w)).length;
      return { hit, sentence, position, score: overlap / Math.sqrt(words.length + 1) + (rank === 0 ? 0.3 : 0) - position * 0.01 };
    })
  );
  // The same sentence can appear on two pages (docs quote the help); say it once.
  const said = new Set<string>();
  const chosen = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .filter((s) => {
      const key = s.sentence.toLowerCase().replace(/\s+/g, " ");
      return !said.has(key) && said.add(key);
    })
    .slice(0, 4);
  if (chosen.length === 0) return `${top.text.slice(0, 600)}\n\nSource: ${top.title} · ${top.source}`;

  // Group by passage, in the passage's own order.
  const bySource = new Map<Hit, typeof chosen>();
  for (const c of chosen) bySource.set(c.hit, [...(bySource.get(c.hit) ?? []), c]);
  const parts: string[] = [];
  const sources: string[] = [];
  for (const [hit, picked] of bySource) {
    parts.push(picked.sort((a, b) => a.position - b.position).map((p) => p.sentence).join(" "));
    sources.push(`${hit.title} · ${hit.source}`);
  }
  return `${parts.join("\n\n")}\n\nSource${sources.length > 1 ? "s" : ""}: ${sources.join("; ")}`;
}

