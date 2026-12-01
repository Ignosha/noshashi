/*
 * The pipeline as one segmented bar: each recorded stage a segment sized by
 * its count, in funnel order, deepening in the accent as records move
 * toward a customer. Counts are the hosted operator's own records; widths
 * spring when they change. Dormant and disqualified records are left out of
 * the flow and named beneath it, so nothing is hidden.
 */
import { motion } from "framer-motion";
import type { Stage } from "../model";

const tone = (i: number, n: number) => 0.22 + 0.78 * (i / Math.max(1, n - 1));

export function PipelineBar({ stages }: { stages: Stage[] }) {
  const active = stages.filter((s) => s.id !== "DISQUALIFIED" && s.id !== "DORMANT");
  const aside = stages.filter((s) => (s.id === "DISQUALIFIED" || s.id === "DORMANT") && s.count > 0);
  const total = active.reduce((a, s) => a + s.count, 0);
  if (!active.length || total === 0) return <p className="empty">No pipeline counts recorded yet.</p>;
  return (
    <div className="pipe">
      <div className="pipe-total"><span className="figure">{total}</span><span className="fine">records in the active pipeline</span></div>
      <div className="pipe-bar" role="img" aria-label={active.map((s) => `${s.name} ${s.count}`).join(", ")}>
        {active.map((s, i) =>
          s.count ? (
            <motion.span key={s.id} className="pipe-seg" style={{ opacity: tone(i, active.length) }} initial={false} animate={{ flexGrow: s.count }} transition={{ type: "spring", stiffness: 160, damping: 26 }} title={`${s.name}: ${s.count}`} />
          ) : null
        )}
      </div>
      <ol className="pipe-legend">
        {active.map((s, i) => (
          <li key={s.id}>
            <span className="pipe-dot" style={{ opacity: tone(i, active.length) }} aria-hidden="true" />
            <span className="pipe-name">{s.name}</span>
            <span className="pipe-count">{s.count}</span>
          </li>
        ))}
      </ol>
      {aside.length > 0 && <p className="fine pipe-aside">Outside the flow: {aside.map((s) => `${s.name} ${s.count}`).join(" · ")}</p>}
    </div>
  );
}
