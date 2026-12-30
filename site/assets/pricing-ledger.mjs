import { followLedgerSamples } from "./ledger-samples.mjs";

// Pricing shows a sampled close, not a direct node stream or a market quote.
const index = document.getElementById("tele-ledger");
const age = document.getElementById("tele-age");
const source = document.getElementById("tele-source");
if (index && age && source) {
  let last = null, state = "unavailable", stop = null, ticker = null;
  const cell = (el, text, sampled = false) => { el.textContent = text; el.className = sampled ? "v live" : "v void"; };
  function updateAge() {
    if (state !== "sampled" || !last) return;
    const millis = Date.now() - last.closedAt;
    if (millis > 75_000 || millis < -15_000) { render("stale"); return; }
    cell(age, Math.max(0, Math.floor(millis / 1000)) + "s ago", true);
  }
  function render(next, sample) {
    state = next;
    if (next === "sampled" && sample) {
      last = sample;
      cell(index, sample.index.toLocaleString("en-US"), true);
      cell(source, sample.source + " · sampled", true);
      updateAge(); return;
    }
    cell(index, "—");
    cell(age, next === "paused" ? "Paused" : next === "stale" ? "Stale / not current" : next === "connecting" ? "Reading…" : "Unavailable");
    cell(source, "Configured ledger source");
  }
  function start() {
    stop?.(); if (ticker !== null) clearInterval(ticker);
    stop = followLedgerSamples(() => {}, render);
    ticker = setInterval(updateAge, 1000);
  }
  function end() {
    stop?.(); stop = null;
    if (ticker !== null) clearInterval(ticker); ticker = null;
    render("paused");
  }
  window.addEventListener("pagehide", end);
  window.addEventListener("pageshow", e => { if (e.persisted) start(); });
  start();
}
