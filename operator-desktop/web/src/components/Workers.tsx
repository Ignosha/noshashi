/*
 * Workers: everyone working for the owner, as an Apple-style grouped list.
 *
 * Each worker is one row with a living dot:
 *   working  the dot breathes, and three dots ripple beside the state
 *   idle     a steady dot, with when it last finished
 *   waiting  a hollow ring: it has not run since the app opened
 *   failed   a red dot, with when it failed
 * A strip of dots at the top shows the whole team at a glance.
 *
 * States come from workers.ts, which every real task reports into; nothing
 * here is simulated.
 */
import { useEffect, useState } from "react";
import { workers, reading, observe, type Worker } from "../workers";

const GROUPS: { title: string; keys: Worker[] }[] = [
  { title: "Services", keys: ["scanner", "news", "outreach", "updater", "coder"] },
  { title: "Team", keys: ["engineer", "designer", "advisor", "researcher", "auto"] },
];
const ALL = GROUPS.flatMap((g) => g.keys);

type State = "working" | "idle" | "waiting" | "failed";

function stateOf(key: Worker): State {
  const r = reading(key);
  if (r.active > 0) return "working";
  if (r.failed) return "failed";
  return r.last ? "idle" : "waiting";
}

function ago(t: number, now: number) {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const LABEL: Record<State, string> = { working: "Working", idle: "Idle", waiting: "Waiting", failed: "Failed" };

export function Workers() {
  const [, update] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => observe(() => update((n) => n + 1)), []);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const states = ALL.map((k) => [k, stateOf(k)] as const);
  const working = states.filter(([, s]) => s === "working").length;
  const failed = states.filter(([, s]) => s === "failed").length;
  const summary = working ? `${working} working` : failed ? `${failed} need attention` : "All quiet";

  return (
    <section aria-labelledby="workers-heading" className="op-section workers">
      <div className="section-head">
        <h2 className="section-title" id="workers-heading">Workers</h2>
        <div className="worker-strip" role="img" aria-label={`${summary}: ${states.map(([k, s]) => `${workers[k]} ${LABEL[s].toLowerCase()}`).join(", ")}`}>
          {states.map(([k, s]) => <span key={k} className={`wdot is-${s}`} title={`${workers[k]} · ${LABEL[s]}`} />)}
          <span className="worker-summary">{summary}</span>
        </div>
      </div>
      <p className="section-note">Everyone working for you, live: what each is doing and when it last ran.</p>
      <div className="worker-groups">
        {GROUPS.map((g) => (
          <div key={g.title} className="worker-group">
            <h3 className="worker-group-title">{g.title}</h3>
            <ul className="worker-list">
              {g.keys.map((k) => {
                const s = stateOf(k);
                const r = reading(k);
                return (
                  <li key={k} className={`worker-row is-${s}`}>
                    <span className={`wdot is-${s}`} aria-hidden="true" />
                    <span className="worker-name">{workers[k]}</span>
                    <span className="worker-state">
                      {s === "working" ? (
                        <>
                          Working
                          <span className="wave" aria-hidden="true"><i /><i /><i /></span>
                        </>
                      ) : s === "waiting" ? (
                        "Not run yet"
                      ) : (
                        `${LABEL[s]} · ${ago(r.last!, now)}`
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
