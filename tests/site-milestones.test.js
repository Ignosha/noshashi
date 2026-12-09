import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MILESTONES, renderMilestones } from "../scripts/render-milestones.mjs";

describe("public milestone record", () => {
  it("shows dated milestones newest first with unique anchors and release evidence", () => {
    const dates = MILESTONES.map(({ date }) => date);
    expect(dates).toEqual(dates.slice().sort().reverse());
    expect(new Set(MILESTONES.map(({ id }) => id)).size).toBe(MILESTONES.length);
    const html = renderMilestones();
    for (const { date, id, action, evidence } of MILESTONES) {
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(html).toContain(`id="${id}"`);
      expect(html).toContain(`datetime="${date}"`);
      expect(html).toContain(`href="${action[1]}"`);
      expect(evidence[1]).toMatch(/^https:\/\/github\.com\/Ignosha\/noshashi\/(?:pull\/\d+|releases\/tag\/[\w.-]+)$/);
      expect(html).toContain(`href="${evidence[1]}"`);
    }
  });

  it("links to the public feedback thread and the complete release history", () => {
    const html = renderMilestones();
    expect(html).toContain('aria-labelledby="milestone-title"');
    expect(html).toContain("synthetic data or public transaction IDs only");
    expect(html).toMatch(/href="https:\/\/github\.com\/Ignosha\/noshashi\/issues\/255"/);
    expect(html).toContain('href="https://github.com/Ignosha/noshashi/blob/main/CHANGELOG.md"');
    expect(html).not.toMatch(/<script\b|<form\b/);
  });

  it("is served on the existing progress page rather than a duplicate route", () => {
    const generator = readFileSync(new URL("../scripts/build-site.mjs", import.meta.url), "utf8");
    const progress = generator.slice(generator.indexOf("async function buildProgress("), generator.indexOf("async function buildContact("));
    expect(progress).toContain("${renderMilestones()}");
    expect(progress).toContain('write("progress/index.html"');
    expect(progress).toContain("/assets/milestones.css");
  });
});
