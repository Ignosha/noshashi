/*
 * The home view's backdrop: a slow aurora in the orb's colours, drawn at
 * half resolution on the GPU and nudged by the pointer. Nothing is drawn
 * without WebGL; with reduced motion it holds one frame.
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import { AURORA, VERTEX } from "./orbShader";
import { quad } from "./gl";

export function Aurora({ energy }: { energy: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion() ?? false;
  const live = useRef({ energy, e: 0, px: 0, py: 0, ax: 0, ay: 0 });
  live.current.energy = energy;
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const q = quad(el, VERTEX, AURORA);
    if (!q) return;
    const uTime = q.uniform("uTime"), uPointer = q.uniform("uPointer"), uEnergy = q.uniform("uEnergy");
    const fit = () => q.resize(el.clientWidth * 0.5, el.clientHeight * 0.5);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const move = (e: PointerEvent) => {
      live.current.ax = e.clientX / Math.max(innerWidth, 1) - 0.5;
      live.current.ay = e.clientY / Math.max(innerHeight, 1) - 0.5;
    };
    window.addEventListener("pointermove", move, { passive: true });
    let frame = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      const s = live.current;
      s.e += (s.energy - s.e) * 0.05;
      s.px += (s.ax - s.px) * 0.04;
      s.py += (s.ay - s.py) * 0.04;
      q.gl.uniform1f(uTime, still ? 40 : (now - t0) / 1000 + 40);
      q.gl.uniform2f(uPointer, s.px, -s.py);
      q.gl.uniform1f(uEnergy, s.e);
      q.draw();
      if (!still) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("pointermove", move);
      q.dispose();
    };
  }, [still]);
  return <canvas ref={canvas} className="aurora" aria-hidden="true" />;
}
