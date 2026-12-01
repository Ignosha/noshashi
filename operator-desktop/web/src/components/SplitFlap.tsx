/*
 * A split-flap board, the kind on old station departure boards.
 * Adapted from Kokonut UI's split-flap-text (MIT, @dorianbaffier,
 * https://github.com/kokonut-labs/kokonutui): same flip mechanics,
 * rewritten for the Operator's stylesheet (plus.css, .flap*).
 * Each tile only turns forward through the drum, one flap at a time.
 * Reduced motion shows the final text at once.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";

const CHARSET = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:.-/&!?$";
const FLIP = 52;
const STAGGER = 34;

export const flapText = (value: string) =>
  [...value.toUpperCase()].map((c) => (CHARSET.includes(c) ? c : " ")).join("");

function Tile({ target, delay, still }: { target: string; delay: number; still: boolean }) {
  const [shown, setShown] = useState(still ? target : " ");
  const [flip, setFlip] = useState<{ id: number; from: string; to: string } | null>(null);
  const shownRef = useRef(shown);
  const top = useRef<HTMLSpanElement>(null);
  const bottom = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (still) {
      shownRef.current = target;
      setShown(target);
      setFlip(null);
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    let id = 0;
    const step = () => {
      const from = shownRef.current;
      if (from === target) return setFlip(null);
      const to = CHARSET[(CHARSET.indexOf(from) + 1) % CHARSET.length];
      setFlip({ id: ++id, from, to });
      timer = setTimeout(() => {
        shownRef.current = to;
        setShown(to);
        step();
      }, FLIP);
    };
    timer = setTimeout(step, delay);
    return () => clearTimeout(timer);
  }, [target, delay, still]);

  useLayoutEffect(() => {
    if (!flip) return;
    const half = FLIP / 2;
    top.current?.animate([{ transform: "rotateX(0deg)" }, { transform: "rotateX(-90deg)" }], { duration: half, easing: "cubic-bezier(.5,0,.9,.6)", fill: "forwards" });
    bottom.current?.animate([{ transform: "rotateX(90deg)" }, { transform: "rotateX(0deg)" }], { duration: half, delay: half, easing: "cubic-bezier(.2,.6,.3,1)", fill: "both" });
  }, [flip]);

  const front = flip ? flip.to : shown;
  const back = flip ? flip.from : shown;
  return (
    <span className="flap" aria-hidden="true">
      <span className="flap-half flap-top"><span>{front}</span></span>
      <span className="flap-half flap-bottom"><span>{back}</span></span>
      {flip && (
        <>
          <span className="flap-half flap-top flap-fall" key={`t${flip.id}`} ref={top}><span>{flip.from}</span></span>
          <span className="flap-half flap-bottom flap-land" key={`b${flip.id}`} ref={bottom}><span>{flip.to}</span></span>
        </>
      )}
    </span>
  );
}

export function SplitFlap({ text, length, className = "" }: { text: string; length?: number; className?: string }) {
  const still = useReducedMotion() ?? false;
  const shown = flapText(text);
  const width = Math.max(length ?? shown.length, 1);
  const padded = shown.padEnd(width).slice(0, width);
  return (
    <span className={`flap-board ${className}`} role="img" aria-label={text}>
      {[...padded].map((c, i) => (
        <Tile key={i} target={c} delay={i * STAGGER} still={still} />
      ))}
    </span>
  );
}
