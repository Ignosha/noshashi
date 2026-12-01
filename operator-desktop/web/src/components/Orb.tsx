/*
 * The voice orb: a glass sphere of moving colour, drawn on the GPU.
 *
 *   idle      slow drift, a still edge
 *   listening swells and brightens with the microphone level
 *   thinking  the field swirls while the Operator works
 *   speaking  the edge and colour pulse on each spoken word
 *
 * The shader (orbShader.ts) ray-marches a clear glass sphere in WebGL, in
 * NOSHASHI's colours and the system's light or dark theme, and the sphere
 * leans toward the pointer; where WebGL is unavailable the
 * orb falls back to soft gradient fields on a 2D canvas. With reduced
 * motion it draws one still frame for each state.
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import { FRAGMENT, VERTEX } from "./orbShader";
import { quad } from "./gl";

export type OrbState = "idle" | "listening" | "thinking" | "speaking";

// The 2D fallback's fields, in NOSHASHI's colours: teal, deep teal, slate, paper, gold.
const FIELDS = [
  { color: [133, 198, 173], speed: 0.31, phase: 0.0, orbit: 0.34, size: 0.62 },
  { color: [54, 133, 112], speed: 0.23, phase: 1.9, orbit: 0.3, size: 0.66 },
  { color: [143, 179, 194], speed: 0.37, phase: 3.6, orbit: 0.36, size: 0.6 },
  { color: [236, 233, 224], speed: 0.19, phase: 5.1, orbit: 0.28, size: 0.42 },
  { color: [216, 180, 116], speed: 0.27, phase: 2.7, orbit: 0.4, size: 0.34 },
];

const PACE: Record<OrbState, number> = { idle: 0.45, listening: 0.9, thinking: 1.6, speaking: 1.1 };

/** The orb's clock survives remounts, so moving between views never jumps the field. */
const clock = { t: 0 };

type Live = { state: OrbState; level: number; pulse: number; energy: number; think: number; listen: number; t: number; lastPulse: number; tiltX: number; tiltY: number; aimX: number; aimY: number };

/** Moves the orb's smoothed values one frame forward. */
function step(s: Live, dt: number) {
  if (s.pulse !== s.lastPulse) {
    s.lastPulse = s.pulse;
    s.energy = Math.min(1, s.energy + 0.4);
  }
  const target = s.state === "listening" ? Math.min(1, 0.25 + s.level * 1.6) : s.state === "thinking" ? 0.35 : 0;
  s.energy += (target - s.energy) * Math.min(1, dt * (s.state === "speaking" ? 5 : 9));
  if (s.state === "speaking") s.energy *= Math.pow(0.05, dt);
  s.think += ((s.state === "thinking" ? 1 : 0) - s.think) * Math.min(1, dt * 2.5);
  s.listen += ((s.state === "listening" ? 1 : 0) - s.listen) * Math.min(1, dt * 4);
  s.t += dt * PACE[s.state];
  s.tiltX += (s.aimX - s.tiltX) * Math.min(1, dt * 3);
  s.tiltY += (s.aimY - s.tiltY) * Math.min(1, dt * 3);
}

function startGL(el: HTMLCanvasElement, live: { current: Live }, still: boolean, size: number): (() => void) | null {
  const q = quad(el, VERTEX, FRAGMENT);
  if (!q) return null;
  const u = { time: q.uniform("uTime"), energy: q.uniform("uEnergy"), think: q.uniform("uThink"), listen: q.uniform("uListen"), tilt: q.uniform("uTilt"), steps: q.uniform("uSteps"), dark: q.uniform("uDark") };
  const scheme = matchMedia("(prefers-color-scheme: dark)");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // Quality adapts to the Mac: fewer samples and pixels if frames run long.
  let scale = 1;
  let steps = size < 80 ? 12 : size < 160 ? 18 : 24;
  q.resize(size * dpr * scale, size * dpr * scale);
  let frame = 0;
  let last = performance.now();
  let slow = 0;
  let frames = 0;
  const draw = (now: number) => {
    const s = live.current;
    const dt = Math.min((now - last) / 1000, 0.05);
    if (!still && frames > 10) {
      slow = slow * 0.9 + (now - last > 24 ? 1 : 0) * 0.1;
      if (slow > 0.6 && (scale > 0.75 || steps > 10)) {
        if (steps > 10) steps -= 4;
        else scale = Math.max(0.75, scale - 0.125);
        q.resize(size * dpr * scale, size * dpr * scale);
        slow = 0;
      }
    }
    frames++;
    last = now;
    step(s, dt);
    q.gl.uniform1f(u.time, s.t + 11);
    q.gl.uniform1f(u.energy, s.energy);
    q.gl.uniform1f(u.think, s.think);
    q.gl.uniform1f(u.listen, s.listen);
    q.gl.uniform2f(u.tilt, s.tiltX, s.tiltY);
    q.gl.uniform1f(u.steps, steps);
    q.gl.uniform1f(u.dark, scheme.matches ? 1 : 0);
    q.draw();
    if (!still) frame = requestAnimationFrame(draw);
  };
  if (still) {
    const s = live.current;
    s.energy = s.state === "idle" ? 0 : 0.4;
    s.think = s.state === "thinking" ? 1 : 0;
    s.listen = s.state === "listening" ? 1 : 0;
    s.t = 0;
  }
  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    q.dispose();
  };
}

function start2D(el: HTMLCanvasElement, live: { current: Live }, still: boolean, dpr: number): () => void {
  const ctx = el.getContext("2d");
  if (!ctx) return () => undefined;
  let frame = 0;
  let last = performance.now();
  const draw = (now: number) => {
    const s = live.current;
    step(s, Math.min((now - last) / 1000, 0.05));
    last = now;
    const w = el.width;
    const r = w / 2;
    ctx.clearRect(0, 0, w, w);
    ctx.save();
    ctx.beginPath();
    ctx.arc(r, r, r * 0.85, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(120,140,130,0.08)";
    ctx.fillRect(0, 0, w, w);
    ctx.globalCompositeOperation = "source-over";
    const breathe = s.state === "idle" ? 0.06 * Math.sin(s.t * 2.2) : 0;
    for (const f of FIELDS) {
      const a = s.t * f.speed * 2 + f.phase;
      const orbit = r * f.orbit * (1 + s.energy * 0.35);
      const x = r + Math.cos(a) * orbit;
      const y = r + Math.sin(a * 1.3) * orbit * 0.8;
      const rad = r * f.size * (1 + s.energy * 0.45 + breathe);
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      const [cr, cg, cb] = f.color;
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${0.5 + s.energy * 0.3})`);
      g.addColorStop(0.5, `rgba(${cr},${cg},${cb},0.24)`);
      g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    }
    ctx.globalCompositeOperation = "source-over";
    const hi = ctx.createRadialGradient(r * 0.62, r * 0.5, 0, r * 0.62, r * 0.5, r * 0.9);
    hi.addColorStop(0, "rgba(255,255,255,0.22)");
    hi.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = hi;
    ctx.fillRect(0, 0, w, w);
    const rim = ctx.createRadialGradient(r, r, r * 0.55, r, r, r * 0.9);
    rim.addColorStop(0, "rgba(0,0,0,0)");
    rim.addColorStop(1, "rgba(236,233,224,0.28)");
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, w, w);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(r, r, r * 0.85, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(236,233,224,0.3)";
    ctx.lineWidth = Math.max(1, dpr * 0.75);
    ctx.stroke();
    if (!still) frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}

export function Orb({ state, level, pulse, size = 168, label }: { state: OrbState; level: number; pulse: number; size?: number; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion() ?? false;
  const live = useRef<Live>({ state, level, pulse, energy: 0, think: 0, listen: 0, t: clock.t, lastPulse: pulse, tiltX: 0, tiltY: 0, aimX: 0, aimY: 0 });
  live.current.state = state;
  live.current.level = level;
  live.current.pulse = pulse;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const stop = startGL(el, live, still, size) ?? (() => {
      el.width = Math.round(size * dpr);
      el.height = Math.round(size * dpr);
      return start2D(el, live, still, dpr);
    })();
    return () => {
      clock.t = live.current.t;
      stop();
    };
  }, [size, still, still ? state : null]);

  // The sphere leans toward the pointer, a few degrees at most.
  useEffect(() => {
    if (still) return;
    const move = (e: PointerEvent) => {
      const el = canvas.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / Math.max(innerWidth, 1);
      const dy = (e.clientY - (r.top + r.height / 2)) / Math.max(innerHeight, 1);
      live.current.aimX = Math.max(-1, Math.min(1, dx * 2));
      live.current.aimY = Math.max(-1, Math.min(1, dy * 2));
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [still]);

  return <canvas ref={canvas} className={`orb orb-${state}`} style={{ width: size, height: size }} role="img" aria-label={label} />;
}
