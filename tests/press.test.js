import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildPress, PRESS_PAGES, PRESS_REFERENCES, renderPressPage } from "../scripts/build-press.mjs";
import { ORIGIN, renderFooter } from "../api/_lib/shell.js";

describe("press and media desk", () => {
  it("keeps two distinct original citations, directly attributed and dated", () => {
    expect(PRESS_REFERENCES.map(r => r.date)).toEqual(["2026-11-17", "2026-11-06"]);
    expect(new Set(PRESS_REFERENCES.map(r => r.url)).size).toBe(2);
    const page = renderPressPage();
    for (const r of PRESS_REFERENCES) {
      expect(new URL(r.url).hostname).toBe("cryptoslate.com");
      expect(page).toContain(r.url);
      expect(page).toContain(r.title);
      expect(page).toContain('datetime="' + r.date + '"');
      expect(r.author).toBe("Liam 'Akiba' Wright");
    }
    expect(page).toContain("not endorsements, partnerships or customers");
    expect(page).toContain("not completed trades");
    expect(page).toContain("Syndicated copies are not counted");
  });

  it("renders a canonical page and downloadable text kit with matching citations and safety limits", async () => {
    const files = new Map();
    await buildPress(async (path, content) => { files.set(path, content); });
    expect([...files.keys()]).toEqual(["press/index.html", "press/media-kit.md"]);
    const page = files.get("press/index.html");
    const kit = files.get("press/media-kit.md");
    expect(page).toContain('rel="canonical" href="' + ORIGIN + '/press/"');
    expect(page).toContain('href="/press/media-kit.md" download=');
    expect(page).toContain('href="/assets/ledger-mark-512.png" download=');
    for (const r of PRESS_REFERENCES) expect(kit).toContain(r.url);
    expect(kit).toContain("does not hold or move funds");
    expect(page).toContain('href="/contact/?topic=institutions"');
    expect(page).toContain('href="/contact/?topic=other"');
    expect(page).toContain('aria-label="Press sections"');
    expect(page).toContain("adds no visitor-level tracking");
    expect(PRESS_PAGES[0][0]).toBe("/press/");
  });

  it("links discovery to the same page from the footer, research and editorial desk", () => {
    expect(renderFooter()).toContain('href="/press/"');
    const site = readFileSync("scripts/build-site.mjs", "utf8");
    expect(site).toContain("await buildPress(write)");
    expect(site).toContain("...PRESS_PAGES");
    expect(site).toContain('href="/press/"');
    expect(readFileSync("scripts/build-newsroom.mjs", "utf8")).toContain('href="/press/"');
  });
});
