/*
 * The voice orb. Siri-like: soft fields of colour drifting inside a glass
 * sphere, added together so they glow where they cross.
 *
 *   idle      slow breathing
 *   listening swells with the microphone level the Mac reports
 *   thinking  the colours swirl faster while NOSHX works
 *   speaking  pulses on each word the Mac speaks
 *
 * Drawn on a canvas at device resolution; with reduced motion it draws a
 * single still frame for each state.
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

export type OrbState = "idle" | "listening" | "thinking" | "speaking";

const FIELDS = [
  { color: [255, 58, 140], speed: 0.31, phase: 0.0, orbit: 0.34, size: 0.62 },
  { color: [124, 92, 255], speed: 0.23, phase: 1.9, orbit: 0.3, size: 0.66 },
  { color: [47, 182, 255], speed: 0.37, phase: 3.6, orbit: 0.36, size: 0.6 },
  { color: [36, 224, 192], speed: 0.19, phase: 5.1, orbit: 0.28, size: 0.52 },
  { color: [255, 181, 71], speed: 0.27, phase: 2.7, orbit: 0.4, size: 0.38 },
];

const PACE: Record<OrbState, number> = { idle: 0.35, listening: 0.8, thinking: 2.2, speaking: 1 };

export function Orb({ state, level, pulse, size = 168, label }: { state: OrbState; level: number; pulse: number; size?: number; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion() ?? false;
  const live = useRef({ state, level, pulse, energy: 0, t: 0, lastPulse: pulse });
  live.current.state = state;
  live.current.level = level;
  live.current.pulse = pulse;

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = size * dpr;
    el.height = size * dpr;
    let frame = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const s = live.current;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (s.pulse !== s.lastPulse) {
        s.lastPulse = s.pulse;
        s.energy = Math.min(1, s.energy + 0.45);
      }
      const target = s.state === "listening" ? Math.min(1, s.level * 1.6) : s.state === "thinking" ? 0.35 : 0;
      s.energy += (target - s.energy) * (s.state === "speaking" ? 0.08 : 0.18);
      if (s.state === "speaking") s.energy *= 0.94;
      s.t += dt * PACE[s.state];

      const w = el.width;
      const r = w / 2;
      ctx.clearRect(0, 0, w, w);
      ctx.save();
      ctx.beginPath();
      ctx.arc(r, r, r * 0.96, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#0d0d10";
      ctx.fillRect(0, 0, w, w);
      ctx.globalCompositeOperation = "lighter";
      const breathe = s.state === "idle" ? 0.06 * Math.sin(s.t * 2.2) : 0;
      for (const f of FIELDS) {
        const a = s.t * f.speed * 2 + f.phase;
        const orbit = r * f.orbit * (1 + s.energy * 0.35);
        const x = r + Math.cos(a) * orbit;
        const y = r + Math.sin(a * 1.3) * orbit * 0.8;
        const rad = r * f.size * (1 + s.energy * 0.45 + breathe);
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        const [cr, cg, cb] = f.color;
        g.addColorStop(0, `rgba(${cr},${cg},${cb},${0.55 + s.energy * 0.3})`);
        g.addColorStop(0.55, `rgba(${cr},${cg},${cb},0.16)`);
        g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, w);
      }
      ctx.globalCompositeOperation = "source-over";
      // Glass: a soft highlight up and to the left, darker toward the rim.
      const hi = ctx.createRadialGradient(r * 0.62, r * 0.5, 0, r * 0.62, r * 0.5, r * 0.9);
      hi.addColorStop(0, "rgba(255,255,255,0.22)");
      hi.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = hi;
      ctx.fillRect(0, 0, w, w);
      const rim = ctx.createRadialGradient(r, r, r * 0.6, r, r, r);
      rim.addColorStop(0, "rgba(0,0,0,0)");
      rim.addColorStop(1, "rgba(0,0,0,0.55)");
      ctx.fillStyle = rim;
      ctx.fillRect(0, 0, w, w);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(r, r, r * 0.96, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.lineWidth = Math.max(1, dpr * 0.75);
      ctx.stroke();
      if (!still) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [size, still, still ? state : null]);

  return <canvas ref={canvas} className={`orb orb-${state}`} style={{ width: size, height: size }} role="img" aria-label={label} />;
}
