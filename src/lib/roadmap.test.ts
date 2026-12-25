import { describe, expect, it } from "vitest";
import { CAPABILITIES, TIERS } from "./roadmap";
import { PLANS } from "@/lib/billing/catalog";

describe("capability and pricing integrity", () => {
  it("has non-empty unique capability IDs and valid maturity labels", () => {
    const ids = new Set<string>();
    for (const capability of CAPABILITIES) {
      expect(capability.id.trim()).not.toBe("");
      expect(ids.has(capability.id)).toBe(false);
      ids.add(capability.id);
      expect(capability.title.trim()).not.toBe("");
      expect(capability.blurb.trim()).not.toBe("");
      expect(["live", "building", "planned"]).toContain(capability.maturity);
    }
    expect(ids.size).toBeGreaterThan(0);
  });

  it("keeps the concentration description complete", () => {
    const capability = CAPABILITIES.find(({ id }) => id === "concentration");
    expect(capability?.blurb).toMatch(/Herfindahl-Hirschman Index.+single-counterparty dependence.+\.$/);
  });

  it("uses the canonical billing catalogue rather than duplicating prices", () => {
    for (const tier of TIERS) {
      const plan = PLANS.find(({ id }) => id === tier.id);
      expect(plan).toBeDefined();
      expect(tier.price).toBe(plan?.priceLabel);
      expect(tier.cadence).toBe(plan?.cadence);
    }
  });
});
