/**
 * Website entry for the garden field. Bundled by
 * scripts/build-garden-field.mjs into site/assets/garden-field.js, a
 * self-hosted file, because the site's CSP allows scripts from 'self' only.
 *
 * Two layers. A page-wide pond sits fixed behind every page's content,
 * faint and slow, so the whole site shares the garden without any of it
 * competing with text. And every [data-garden-field] host (the home hero)
 * gets its own, denser pond.
 *
 * In a hero host, each flower of the bloom (the SVG's translated groups,
 * or any [data-garden-origin]) is a flower in the pond, the largest
 * being the main one: each sends rings and keeps a clear pool. The XRP
 * mark sits behind the main flower, its arms reaching out past the
 * petals. Ink is the page's --brand, so the light/dark toggle recolours
 * the pond on the next frame.
 *
 * On a page with a hero pond (the home page) both ponds are driven by the
 * XRP Ledger, not by an artificial animation: each fresh sampled validated ledger
 * sends one ring, stronger the more transactions it carried, and the hero's
 * [data-garden-caption] says so with the ledger's number. With no ledger
 * arriving the water goes still and the caption says that instead. Other
 * pages open no connection; their faint background keeps its ambient
 * rings, which claim nothing.
 */
import { ledgerRingStrength, mountGardenField, type Flower, type GardenField } from "./field";
import { followLedgerSamples } from "./ledgerSamples";

const fields: Array<{ field: GardenField; scale: number }> = [];

const ORIGINS = "[data-garden-origin], .hi-bloom g[transform^='translate']";

/**
 * Adaptive density. Each character is a cell the field computes every
 * frame, so a phone gets larger characters (a quarter fewer cells or
 * better) and a slower background, and a visitor who asked the browser to
 * save data gets the background at its slowest.
 */
const compact = () => window.matchMedia("(max-width: 720px)").matches;
type NavigatorWithConnection = Navigator & { connection?: { saveData?: boolean } };
const saveData = Boolean((navigator as NavigatorWithConnection).connection?.saveData);

function mount(host: HTMLElement) {
  const blooms = Array.from(host.querySelectorAll<Element>(ORIGINS));
  const flowers = (): Flower[] => {
    const box = host.getBoundingClientRect();
    if (!box.width || !box.height) return [];
    return blooms
      .flatMap((el) => {
        const f = el.getBoundingClientRect();
        if (!f.width || !f.height) return [];
        // A bloom flower's box includes its long, faint petal tips; its
        // visible body is about seven tenths of that.
        const body = el.hasAttribute("data-garden-origin") ? 1 : 0.7;
        return [{
          x: (f.left + f.width / 2 - box.left) / box.width,
          y: (f.top + f.height / 2 - box.top) / box.height,
          r: (Math.max(f.width, f.height) / 2 / box.height) * body,
        }];
      })
      .sort((a, b) => b.r - a.r);
  };
  const field = mountGardenField(host, {
    color: () => getComputedStyle(document.documentElement).getPropertyValue("--brand"),
    live: true,
    flowers,
    mark: () => {
      const main = flowers()[0];
      // No flowers in the hero: the mark sits on its own, right of the text.
      return main ? { x: main.x, y: main.y, size: main.r * 1.9 } : { x: 0.72, y: 0.42, size: 0.3 };
    },
    fontSize: Number(host.dataset.gardenFont) || (compact() ? 13 : 11),
    pulse: 6,
  });
  fields.push({ field, scale: 1 });
}

/**
 * The page-wide pond: fixed, behind everything (z-index -1 paints above
 * the root background and below all content), faint, 20fps, with the
 * pointer's ripples. Beside a hero it answers each ledger close; elsewhere
 * it has an occasional ambient ring. It pauses while a hero pond fills
 * most of the screen, which covers it anyway, so the two never both run.
 */
function mountPage(live: boolean) {
  if (document.documentElement.dataset.gardenPage === "off") return;
  const layer = document.createElement("div");
  layer.className = "garden-page";
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    position: "fixed",
    inset: "0",
    zIndex: "-1",
    pointerEvents: "none",
    overflow: "hidden",
    // Faint enough that text never competes with it. Set here rather than
    // in a stylesheet so pages that load a different set of CSS (pricing,
    // billing) do not show it at full strength over their copy.
    opacity: "0.16",
  });
  document.body.appendChild(layer);

  let heroShare = 0;
  const hero = document.querySelector<HTMLElement>("[data-garden-field]");
  if (hero) {
    new IntersectionObserver(
      ([entry]) => {
        heroShare = entry?.intersectionRatio ?? 0;
      },
      { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] }
    ).observe(hero);
  }

  const field = mountGardenField(layer, {
    color: () => getComputedStyle(document.documentElement).getPropertyValue("--brand"),
    fontSize: compact() ? 16 : 13,
    intensity: 0.9,
    fps: saveData ? 10 : compact() ? 15 : 20,
    live,
    ambient: live ? undefined : 9,
    paused: () => heroShare >= 0.6,
  });
  // Beside a hero, the background answers each ledger more softly, somewhere in the page.
  if (live) fields.push({ field, scale: 0.6 });
}

function caption(text: string) {
  document.querySelectorAll<HTMLElement>("[data-garden-caption]").forEach((el) => {
    el.textContent = text;
  });
}

function start() {
  const heroes = document.querySelectorAll<HTMLElement>("[data-garden-field]");
  mountPage(heroes.length > 0);
  heroes.forEach(mount);
  if (!heroes.length) return;
  caption("Waiting for a validated XRPL sample.");
  followLedgerSamples(
    ({ index, txnCount, closedAt, sampledAt }) => {
      const strength = ledgerRingStrength(txnCount);
      fields.forEach(({ field, scale }) => field.ripple(strength * scale));
      caption(`Sampled validated XRPL ledger · #${index.toLocaleString("en-US")} · ${txnCount} transactions`);
      // The homepage's intelligence layer (src/lib/intelligence/site-entry.ts)
      // follows the same stream through this event rather than opening a
      // second subscription.
      window.dispatchEvent(new CustomEvent("noshashi:ledger", { detail: { index, txnCount, closedAt, sampledAt, sampled: true } }));
    },
    (state, sample) => {
      if (state === "sampled" && sample) caption(`Sampled validated XRPL ledger · #${sample.index.toLocaleString("en-US")} · ${sample.txnCount} transactions`);
      if (state !== "sampled") caption(state === "paused" ? "Ledger sampling paused while hidden." : state === "stale" ? "Ledger sample stale. Waiting for a fresh validated reading." : state === "connecting" ? "Waiting for a validated XRPL sample." : "Validated XRPL sample unavailable.");
      window.dispatchEvent(new CustomEvent("noshashi:stream", { detail: { live: state === "sampled", state, sampled: true, sample } }));
    }
  );
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
else start();
