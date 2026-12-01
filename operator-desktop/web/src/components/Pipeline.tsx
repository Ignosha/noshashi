/*
 * The pipeline as a ruled bar: each recorded stage a segment sized by its
 * count, in funnel order. Counts are the hosted operator's own records.
 * Segment widths animate with a spring when the counts change.
 */
import { motion } from "framer-motion";
import { STAGE_CODES, type Stage } from "../model";
import { SplitFlap } from "./SplitFlap";

// Funnel position decides tone: earlier stages are quieter.
const tone = (i: number, n: number) => `rgba(214,220,203,${(0.18 + 0.72 * (i / Math.max(1, n - 1))).toFixed(2)})`;

export function PipelineBar({ stages }: { stages: Stage[] }) {
  const active = stages.filter((s) => s.id !== "DISQUALIFIED" && s.id !== "DORMANT");
  const total = active.reduce((a, s) => a + s.count, 0);
  if (!active.length || total === 0) return <p className="empty">No pipeline counts recorded yet.</p>;
  return (
    <div className="pipe">
      <div className="pipe-bar" role="img" aria-label={active.map((s) => `${s.name} ${s.count}`).join(", ")}>
        {active.map((s, i) =>
          s.count ? (
            <motion.span key={s.id} className="pipe-seg" style={{ background: tone(i, active.length) }} initial={false} animate={{ flexGrow: s.count }} transition={{ type: "spring", stiffness: 160, damping: 26 }} title={`${s.name}: ${s.count}`} />
          ) : null
        )}
      </div>
      <ol className="pipe-legend">
        {active.map((s) => (
          <li key={s.id}>
            <SplitFlap text={STAGE_CODES[s.id]} length={4} className="flap-sm" />
            <span className="pipe-count">{s.count}</span>
            <span className="pipe-name">{s.name}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
