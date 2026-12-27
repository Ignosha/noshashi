import { it, expect } from "vitest";
import { PILOT, LEGACY_TERMS } from "../api/_lib/pilot-order.js";
import { PILOT_TERMS, fullText, digest, checkoutText } from "../api/_lib/pilot-terms.js";
import { buildPilotTerms, pilotTermsPage } from "../scripts/build-pilot-terms.mjs";

const approved = { ...PILOT_TERMS, approved: true, version: "pilot-2027-01-15.1" };

it("leaves the live pilot order unchanged until the terms are approved", async () => {
  if (PILOT_TERMS.approved) return;
  expect(PILOT.version).toBe("pilot-2026-11-28.1");
  expect(PILOT.terms).toBe(LEGACY_TERMS.terms);
  expect(PILOT.terms.startsWith("NOSHASHI LABS will review up to 20 historical public XRPL payment transactions")).toBe(true);
  const written = [];
  expect(await buildPilotTerms(async (path) => written.push(path))).toBe(false);
  expect(written).toEqual([]);
});

it("never ships a draft version as approved", () => {
  if (PILOT_TERMS.approved) expect(PILOT_TERMS.version).not.toMatch(/draft/);
});

it("keeps the checkout text inside the Stripe metadata the order writes", () => {
  for (const terms of [PILOT_TERMS, approved]) {
    const text = checkoutText(terms);
    // pilot-order.js writes terms.slice(0,400) and terms.slice(400); Stripe allows 500 characters per value.
    expect(text.slice(400).length).toBeLessThanOrEqual(500);
    expect(text).toContain(terms.version);
    expect(text).toContain(terms.url);
    expect(text).toContain(digest(terms));
    expect(text).toMatch(/not a money transmitter/);
    expect(text).toMatch(/Liability is limited to the fee paid/);
  }
});

it("builds a page whose fingerprint can be recomputed from what it shows", async () => {
  const written = {};
  expect(await buildPilotTerms(async (path, html) => { written[path] = html; }, approved)).toBe(true);
  const html = written["legal/pilot-terms/index.html"];
  expect(html).toContain(digest(approved));
  const decode = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const title = decode(html.match(/<h1>([\s\S]*?)<\/h1>/)[1]);
  const sections = [...html.matchAll(/<h2 style="margin-top:28px">([\s\S]*?)<\/h2><p>([\s\S]*?)<\/p>/g)]
    .map(([, h, b]) => [decode(h), decode(b)]).filter(([h]) => h !== "Fingerprint");
  const rebuilt = [title, "Version " + approved.version, ...sections.map(([h, b]) => h + "\n" + b)].join("\n\n");
  expect(rebuilt).toBe(fullText(approved));
});

it("covers every clause the draft for counsel lists", () => {
  const text = fullText();
  for (const phrase of ["not a money transmitter", "not legal, regulatory, compliance, tax, accounting or investment advice",
    "work made for hire", "limited to the fees the Buyer actually paid", "State of Florida", "within 30 days after delivery",
    "own assertions and records", "unresolved, never as a match or a loss"]) expect(text).toContain(phrase);
  expect(pilotTermsPage()).toContain("version pilot-terms-draft.1");
});
