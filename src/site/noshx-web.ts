import { answerFromPages, relatedScreens, WHERE } from "@/lib/noshx/core/pageAnswer";
import { plan } from "@/lib/noshx/core/plan";
import { answer as supportAnswer, CONTACT, ENTRIES } from "../../api/_lib/kb.js";
import { extendKnowledge, prewarmKnowledge, searchKnowledge } from "@/lib/noshx/knowledge";
import { containsLedgerSeed, SecretInMessageError } from "@/lib/agent/secrets";
import { readPaymentReceipt, formatReceiptAmount, paymentExplanation } from "../../site/assets/payment-receipt-view.mjs";
import { readTrustlines, coverageExplanation } from "../../site/assets/account-trustlines-view.mjs";
import { parseLedgerSample } from "@/lib/garden/ledgerSamples";

/**
 * Hosted browser support. Product answers use local page knowledge only.
 * Supported public identifier reads use fixed derived site APIs; desktop
 * RPC readers are not bundled into this entry point. No chat transcript
 * or customer data is sent to the ledger.
 */
const FREE_CHECKS_PER_MONTH = 10;
const METER_KEY = "noshashi:web.checks";

const month = () => {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

function readMeter(): { month: string; count: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(METER_KEY) ?? "null") as { month?: unknown; count?: unknown } | null;
    if (raw && raw.month === month() && typeof raw.count === "number" && Number.isFinite(raw.count)) {
      return { month: raw.month, count: Math.max(0, raw.count) };
    }
  } catch {
    // Storage blocked or unreadable: counted from zero for this page.
  }
  return { month: month(), count: 0 };
}

let fallbackCount = 0;
function writeMeter(count: number) {
  fallbackCount = count;
  try {
    localStorage.setItem(METER_KEY, JSON.stringify({ month: month(), count }));
  } catch {
    // Kept in memory for this page instead.
  }
}

const used = () => Math.max(readMeter().count, fallbackCount);

export type WebStep = { reader: string; ok: boolean; summary: string };
export type WebLink = { label: string; href: string };
export type WebAnswer = {
  text: string;
  steps: WebStep[];
  links: WebLink[];
  /** Follow-up questions worth offering. */
  related: string[];
  /** Where the answer came from: the support answers, the ledger, or the pages. */
  source: "support" | "ledger" | "pages" | "none" | "refused";
};

/** Titled "Support › question" so Core quotes a best match whole and its links can be found again. */
const SUPPORT_TITLE = "Support › ";
extendKnowledge(
  ENTRIES.map((entry) => ({
    title: `${SUPPORT_TITLE}${entry.q}`,
    source: "noshashi.app support",
    text: `${entry.q}\n${entry.a}`,
    // Written for exactly the questions visitors ask, so they lead a close call.
    weight: 1.25,
  }))
);

const CONTACT_LINK: WebLink = { label: "Contact the team", href: CONTACT.form };

/**
 * Core ends a page answer with "Source(s): Title · address; …". On the
 * website those become link buttons to the same pages on this site, named
 * by their section, and the line itself is dropped from the text.
 */
export function splitSources(text: string): { body: string; links: WebLink[]; support?: string } {
  const match = /\n\nSources?: ([^\n]+)/.exec(text);
  if (!match) return { body: text, links: [] };
  const links: WebLink[] = [];
  let support: string | undefined;
  for (const part of match[1].split("; ")) {
    const cut = part.lastIndexOf(" · ");
    const title = cut >= 0 ? part.slice(0, cut) : part;
    const source = cut >= 0 ? part.slice(cut + 3) : "";
    if (title.startsWith(SUPPORT_TITLE)) support = title.slice(SUPPORT_TITLE.length);
    const url = /^https:\/\/www\.noshashi\.app(\/[^\s]*)?$/.exec(source);
    if (!url) continue;
    const href = url[1] ?? "/";
    if (links.some((l) => l.href.split("#")[0] === href.split("#")[0])) continue;
    const label = (title.split(" › ").pop() ?? title).replace(/^NOSHASHI — /, "").trim();
    links.push({ label: label.length > 38 ? `${label.slice(0, 36)}…` : label, href });
  }
  return { body: text.replace(match[0], ""), links: links.slice(0, 3), support };
}

/** Answer one question. Never throws: a failure comes back as an answer that says so. */
export async function ask(question: string, onStep?: (step: WebStep) => void): Promise<WebAnswer> {
  const q = String(question ?? "").trim().slice(0, 600);
  if (!q) {
    return { text: "Ask a question about NOSHASHI, or paste an XRPL address, token id or transaction hash.", steps: [], links: [], related: [], source: "none" };
  }
  if (await containsLedgerSeed(q)) {
    return { text: new SecretInMessageError().message, steps: [], links: [], related: [], source: "refused" };
  }

  const p = plan(q);
  const steps: WebStep[] = [];
  // A hex secret/private key can look like a public transaction hash.
  // Never dispatch a reader when the visitor identifies it as secret.
  if ((p.entities.hashes.length || p.entities.addresses.length) &&
      /(?:private\s*key|wallet\s*seed|passphrase|api\s*key|password|secret)/i.test(q)) {
    return { text: "Do not enter secret credentials or private keys. NOSHASHI only needs public ledger identifiers.",steps,links:[],related:[],source:"refused" };
  }
  const hash = p.entities.hashes.length === 1 ? p.entities.hashes[0] : null;
  const address = p.entities.addresses.length === 1 ? p.entities.addresses[0] : null;
  const links: WebLink[] = [];
  if (hash) links.push({label:"Single-source payment receipt",href:"/app/payment/?q="+encodeURIComponent(hash)});
  if (address) links.push({label:"Issuer settings",href:"/app/issuer/?q="+encodeURIComponent(address)},{label:"Bounded trust-line check",href:"/app/asset/?q="+encodeURIComponent(address)});
  if(p.calls.length || p.entities.hashes.length || p.entities.addresses.length) {
    const tool = p.calls.length === 1 ? p.calls[0].tool : null;
    const record = (reader: string, ok: boolean, summary: string) => {const step={reader,ok,summary};steps.push(step);onStep?.(step);};
    let spent=false;
    try {
      // Exactly one supported invocation, only one public identifier. Do
      // not interpret other identifiers, NFT IDs, or a private description.
      let text: string | null = null;
      if(hash && !address && tool==="read_settlement") {
        const r=await readPaymentReceipt(hash);
        text=`Ledger ${r.ledger_index} · ${r.source} (one source). ${paymentExplanation(r)} Requested maximum: ${formatReceiptAmount(r.requested_amount)}. Delivered: ${formatReceiptAmount(r.delivered_amount)}. Result: ${r.transaction_result}. This is not independent corroboration or proof of customer credit.`;
        record("payment receipt",true,"Derived receipt hash checked");
      } else if(address && !hash && tool==="asset_inventory") {
        if(used()>=FREE_CHECKS_PER_MONTH)return {text:"The browser's free address check allowance is used. You can review the public tools separately.",steps,links:[...links,CONTACT_LINK],related:[],source:"none"};
        writeMeter(used()+1);spent=true;
        const r=await readTrustlines(address);text=`Ledger ${r.ledger_index} · ${r.source} (one source). ${coverageExplanation(r)} This is a bounded trust-line reading, not total holdings or an independent check.`;
        record("trust-line receipt",true,"Derived receipt hash checked");
      } else if(tool==="ledger_status" && !hash && !address) {
        const response=await fetch("/api/ledger-summary",{credentials:"omit",mode:"same-origin",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
        const sample=response.ok?parseLedgerSample(await response.json()):null;
        if(!sample)throw new Error("ledger sample unavailable");
        text=`Validated ledger ${sample.index} · ${sample.source} (one sampled source), ${sample.txnCount} transactions in that ledger. Closed at ${new Date(sample.closedAt).toISOString()}. Not an independent consensus check.`;
        record("ledger sample",true,"Fresh validated sample");
      }
      if(text)return {text,steps,links:[...links,CONTACT_LINK],related:[],source:"ledger"};
    } catch {
      if(spent)writeMeter(Math.max(0,used()-1));
      record("ledger evidence",false,"Unavailable or incomplete");
      return {text:"The configured ledger source could not establish this evidence. No payment, balance or risk conclusion can be drawn. Use the appropriate public read tool or contact the team.",steps,links:[...links,CONTACT_LINK],related:[],source:"none"};
    }
    if(!links.length)links.push({label:"Public read tools",href:"/marketplace/"});
    return {text:"That request needs a separate scoped investigation. The hosted console no longer calls unrestricted public ledger nodes or claims independent verification. Use the corresponding read-only tool below; a link is not a ledger finding.",steps,links:[...links,CONTACT_LINK],related:[],source:"none"};
  }
  try {
    const hits=p.knowledge?await searchKnowledge(q,5):[];
    if (!hits.length) return {text:supportAnswer(q).text,steps,links:[CONTACT_LINK],related:[],source:"none"};
    let pageText=answerFromPages(q,hits);
    if(WHERE.test(q)){
      const screens=relatedScreens(q);
      if(screens.length)pageText+=`${pageText?"\n\n":""}Where in NOSHASHI:\n${screens.map(s=>`→ ${s.name} (${s.plan}): ${s.summary}`).join("\n")}`;
    }
    const {body:text,links:pages,support}=splitSources(pageText);
    const entry=support?ENTRIES.find(e=>e.q===support):undefined;
    const found=[...(entry?.links??[]),...pages];
    return {text,steps,links:found.some(l=>l.href===CONTACT.form)?found.slice(0,4):[...found.slice(0,3),CONTACT_LINK],related:[],source:entry?"support":"pages"};
  } catch {
    return {text:"The local support reference could not load. Contact the team directly; your message was not sent.",steps,links:[CONTACT_LINK],related:[],source:"none"};
  }
}

/** Free address checks left this month in this browser. */
export const checksLeft = () => Math.max(0, FREE_CHECKS_PER_MONTH - used());

/** Build the page index ahead of the first question. */
export const prewarm = () => prewarmKnowledge();
