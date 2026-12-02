// Decorative pointer lighting only. No tool data, API calls or credentials.
const preference = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
const surfaces = document.querySelectorAll('.lx-hero');
let sheet;
try {
  sheet = [...document.styleSheets].find(s => s.href && new URL(s.href).pathname.endsWith('/fintech-ledger.css'));
  // Write through the existing same-origin stylesheet, respecting the site's CSP.
  if (sheet) sheet.cssRules;
} catch { sheet = null; }

if (sheet) surfaces.forEach((surface, index) => {
  const id = `halo-${index}`;
  surface.dataset.haloPointer = id;
  let rule;
  try {
    const position = sheet.insertRule(`[data-halo-pointer="${id}"]::before,[data-halo-pointer="${id}"]::after{--ft-pointer-x:0px;--ft-pointer-y:0px}`, sheet.cssRules.length);
    rule = sheet.cssRules[position];
  } catch { return; } // The CSS-only hover effect remains available.

  let bounds, active = false, visible = true, frame = 0, previousTime = 0;
  let x = 0, y = 0, targetX = 0, targetY = 0, writtenX = '', writtenY = '';
  const eligible = () => preference.matches && visible && !document.hidden;
  function write() {
    const nextX = `${x.toFixed(2)}px`, nextY = `${y.toFixed(2)}px`;
    if (nextX !== writtenX) rule.style.setProperty('--ft-pointer-x', writtenX = nextX);
    if (nextY !== writtenY) rule.style.setProperty('--ft-pointer-y', writtenY = nextY);
  }
  function tick(time) {
    frame = 0;
    if (!preference.matches || !visible || document.hidden) return stop(true);
    const delta = previousTime ? Math.min(48, time - previousTime) : 16.67;
    previousTime = time;
    const blend = 1 - Math.exp(-delta / 150);
    x += (targetX - x) * blend;
    y += (targetY - y) * blend;
    if (Math.abs(targetX - x) < .04 && Math.abs(targetY - y) < .04) {
      x = targetX; y = targetY; previousTime = 0; write(); return;
    }
    write(); frame = requestAnimationFrame(tick);
  }
  function request() { if (!frame) frame = requestAnimationFrame(tick); }
  function move(event) {
    if (!eligible() || event.pointerType === 'touch') return;
    if (!active) { bounds = surface.getBoundingClientRect(); active = true; }
    const strength = Math.min(1, bounds.width / 900);
    const nx = Math.max(-1, Math.min(1, (event.clientX - bounds.left) / bounds.width * 2 - 1));
    const ny = Math.max(-1, Math.min(1, (event.clientY - bounds.top) / bounds.height * 2 - 1));
    targetX = nx * 28 * strength; targetY = ny * 20 * strength;
    request(); // Pointer events coalesce into one frame; no layout reads per move.
  }
  function stop(immediate = false) {
    active = false; targetX = 0; targetY = 0;
    if (immediate || !eligible()) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0; previousTime = 0; x = 0; y = 0; write();
    } else if (x || y) request();
  }
  function activity() {
    surface.toggleAttribute('data-halo-paused', !visible || document.hidden);
    if (!eligible()) stop(true);
  }
  surface.addEventListener('pointerenter', move, { passive: true });
  surface.addEventListener('pointermove', move, { passive: true });
  surface.addEventListener('pointerleave', () => stop(), { passive: true });
  surface.addEventListener('pointercancel', () => stop(true), { passive: true });
  window.addEventListener('resize', () => { if (active) bounds = surface.getBoundingClientRect(); }, { passive: true });
  window.addEventListener('scroll', () => stop(), { passive: true });
  document.addEventListener('visibilitychange', activity);
  preference.addEventListener('change', activity);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting; activity();
    }, { rootMargin: '-68px 0px 0px 0px' }).observe(surface);
  }
});
