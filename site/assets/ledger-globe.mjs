import { readLedgerSnapshot, meridianPaths } from './ledger-globe-core.mjs';

for (const globe of document.querySelectorAll('[data-ledger-globe]')) {
  const motion = globe.querySelector('[data-globe-motion]');
  const refresh = globe.querySelector('[data-globe-refresh]');
  const status = globe.querySelector('[data-globe-status]');
  const sequence = globe.querySelector('[data-globe-sequence]');
  const count = globe.querySelector('[data-globe-count]');
  const age = globe.querySelector('[data-globe-age]');
  const stamp = globe.querySelector('[data-globe-time]');
  const group = globe.querySelector('[data-globe-meridians]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = false, snapshot = null, busy = false, lastAttempt = -Infinity;
  let angle = 0, lastFrame = 0, frame = 0, controller = null;
  const visible = () => !document.hidden && globe.getBoundingClientRect().bottom > 0 && globe.getBoundingClientRect().top < innerHeight;
  const paths = Array.from({ length: 12 }, () => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    group.append(path); return path;
  });
  const draw = () => meridianPaths(angle).forEach((p, i) => { paths[i].setAttribute('d', p.d); paths[i].style.opacity = String(p.opacity); });
  const animate = time => {
    frame = 0;
    if (paused || reduced.matches || !visible()) return;
    if (time - lastFrame >= 50) { // At most20 visual updates/sec; one turn in~100seconds.
      angle += Math.min(time - (lastFrame || time), 100) * Math.PI / 50000;
      lastFrame = time; draw();
    }
    frame = requestAnimationFrame(animate);
  };
  const syncMotion = () => {
    cancelAnimationFrame(frame); frame = 0; lastFrame = 0;
    const running = !paused && !reduced.matches;
    globe.dataset.motion = running && visible() ? 'running' : 'paused';
    motion.disabled = reduced.matches;
    motion.textContent = reduced.matches ? 'Reduced motion on' : paused ? 'Resume motion' : 'Pause motion';
    motion.setAttribute('aria-pressed', String(paused || reduced.matches));
    if (running && visible()) frame = requestAnimationFrame(animate);
  };
  const unavailable = (state, message) => {
    globe.dataset.reading = state;
    sequence.textContent = "Not read"; count.textContent = "Unavailable"; age.textContent = "Unavailable";
    stamp.textContent = "Source: configured ledger sample via /api/ledger-summary";
    status.textContent = message; globe.classList.remove("nr-ledger-advanced");
  };
  const ageLabel = (force = false) => {
    if (!snapshot || busy && !force || globe.dataset.reading !== "available") return;
    if (document.hidden || !visible()) {
      unavailable("stale", "Sampling paused while not visible"); return;
    }
    const elapsed = Date.now() - snapshot.closedAt;
    if (elapsed > 75_000 || elapsed < -15_000) {
      unavailable("stale", "Stale ledger sample — refresh required"); return;
    }
    age.textContent = Math.max(0, Math.floor(elapsed / 1000)) + "s ago";
  };
  const load = async () => {
    if (busy || !visible() || Date.now() - lastAttempt < 30000) return;
    busy = true; lastAttempt = Date.now(); refresh.disabled = true;
    globe.setAttribute("aria-busy", "true"); status.textContent = "Reading validated-ledger sample…";
    const active = new AbortController(); controller = active;
    const deadline = setTimeout(() => active.abort(), 10000);
    try {
      const response = await fetch("/api/ledger-summary", { signal: active.signal, credentials:"omit", mode:"same-origin", redirect:"error", cache:"no-store" });
      if (!response.ok) throw new Error("Unavailable");
      const next = readLedgerSnapshot(await response.json());
      if (active.signal.aborted || !visible()) return;
      if (!next || (snapshot && (next.sequence < snapshot.sequence || next.closedAt < snapshot.closedAt ||
          (next.sequence === snapshot.sequence && (next.closedAt !== snapshot.closedAt || next.transactionCount !== snapshot.transactionCount))))) throw new Error("Incomplete, stale or conflicting ledger sample");
      const advanced = snapshot && next.sequence > snapshot.sequence;
      snapshot = next;
      globe.dataset.reading = "available";
      sequence.textContent = "#" + next.sequence.toLocaleString("en-US");
      count.textContent = next.transactionCount.toLocaleString("en-US");
      stamp.textContent = "Sampled " + new Date(next.sampledAt).toLocaleString() + " · " + next.source;
      status.textContent = "Validated ledger sample · one configured source (may be cached)";
      ageLabel(true);
      if (advanced && !paused && !reduced.matches) {
        // One emphasis only for an observed advancing index, never a timer heartbeat.
        globe.classList.remove("nr-ledger-advanced"); void globe.offsetWidth; globe.classList.add("nr-ledger-advanced");
      }
    } catch {
      if (visible()) unavailable(snapshot ? "stale" : "unavailable", "Current ledger sample unavailable or stale · try again");
    } finally {
      clearTimeout(deadline); if (controller === active) controller = null;
      busy = false; globe.setAttribute("aria-busy", "false");
      setTimeout(() => { refresh.disabled = false; }, Math.max(0, 30000 - (Date.now() - lastAttempt)));
    }
  };
  motion.hidden = false; refresh.hidden = false;
  motion.addEventListener('click', () => { paused = !paused; syncMotion(); });
  refresh.addEventListener('click', load);
  reduced.addEventListener('change', syncMotion);
  const visibility = () => {
    syncMotion();
    if (!visible()) { controller?.abort(); unavailable("stale", "Sampling paused while not visible"); }
    else void load();
  };
  const observe = new IntersectionObserver(visibility);
  observe.observe(globe);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", () => { controller?.abort(); cancelAnimationFrame(frame); });
  setInterval(() => { ageLabel(); if (visible()) void load(); }, 1000);
  draw(); syncMotion(); if (visible()) void load();
}
