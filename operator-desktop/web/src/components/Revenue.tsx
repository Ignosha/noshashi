/*
 * Revenue targets on Today: a goal ring filling toward $100,000 a month,
 * the run-rate trend from recorded readings, how long at that trend, and,
 * with a read-only Stripe key, new and cancelled subscriptions by month.
 *
 * Every figure comes from Stripe, through the hosted desk or the restricted
 * key. Before there is data, each part says what it is waiting for.
 */
import { useEffect, useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { call, errorText } from "../bridge";
import { useStore } from "../store";
import { TARGET, forecast, progress, readReadings, usd, type Reading } from "../revenue";
import { Icon } from "./Icon";

type Month = { month: string; new: number; cancelled: number };
type Metrics = { months: Month[]; active: number; truncated: boolean; mode: "live" | "test"; observedAt: string };

function Ring({ share }: { share: number | null }) {
  const still = useReducedMotion();
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <svg className="goal-ring" viewBox="0 0 128 128" role="img" aria-label={share === null ? "No current reading" : `${Math.round(share * 100)} percent of the monthly target`}>
      <defs>
        <linearGradient id="goal-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2FB6FF" />
          <stop offset="55%" stopColor="#7C5CFF" />
          <stop offset="100%" stopColor="#FF3A8C" />
        </linearGradient>
      </defs>
      <circle cx="64" cy="64" r={r} className="goal-track" />
      <motion.circle
        cx="64"
        cy="64"
        r={r}
        className="goal-fill"
        stroke="url(#goal-grad)"
        strokeDasharray={c}
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: c * (1 - (share ?? 0)) }}
        transition={still ? { duration: 0 } : { type: "spring", stiffness: 40, damping: 16, delay: 0.3 }}
        transform="rotate(-90 64 64)"
      />
      <text x="64" y="62" textAnchor="middle" className="goal-pct">{share === null ? "—" : `${share < 0.01 && share > 0 ? "<1" : Math.round(share * 100)}%`}</text>
      <text x="64" y="80" textAnchor="middle" className="goal-sub">of {usd(TARGET)}</text>
    </svg>
  );
}

function Trend({ readings }: { readings: Reading[] }) {
  if (readings.length < 2) return <p className="fine">The trend line starts with the second fresh Stripe reading. {readings.length ? "One recorded so far." : "None recorded yet."}</p>;
  const w = 300;
  const h = 70;
  const t0 = readings[0].at.getTime();
  const t1 = readings[readings.length - 1].at.getTime() || t0 + 1;
  const max = Math.max(...readings.map((r) => r.value), 1);
  const pts = readings.map((r) => [((r.at.getTime() - t0) / Math.max(1, t1 - t0)) * w, h - (r.value / max) * (h - 6) - 3]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return (
    <svg className="trend" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`Run rate from ${usd(readings[0].value)} to ${usd(readings[readings.length - 1].value)} across ${readings.length} readings`}>
      <defs>
        <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#007AFF" stopOpacity=".28" />
          <stop offset="100%" stopColor="#007AFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill="url(#trend-fill)" />
      <motion.path d={line} className="trend-line" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }} />
    </svg>
  );
}

function Movement({ metrics }: { metrics: Metrics }) {
  const max = Math.max(1, ...metrics.months.map((m) => Math.max(m.new, m.cancelled)));
  const label = (k: string) => new Date(`${k}-01T00:00:00Z`).toLocaleDateString(undefined, { month: "short", timeZone: "UTC" });
  return (
    <div className="movement">
      <div className="movement-bars" role="img" aria-label={metrics.months.map((m) => `${label(m.month)}: ${m.new} new, ${m.cancelled} cancelled`).join("; ")}>
        {metrics.months.map((m, i) => (
          <div key={m.month} className="movement-col">
            <div className="movement-pair">
              <motion.span className="mv-new" initial={{ scaleY: 0 }} animate={{ scaleY: m.new / max }} transition={{ type: "spring", stiffness: 160, damping: 22, delay: 0.1 + i * 0.05 }} title={`${m.new} new`} />
              <motion.span className="mv-cancel" initial={{ scaleY: 0 }} animate={{ scaleY: m.cancelled / max }} transition={{ type: "spring", stiffness: 160, damping: 22, delay: 0.14 + i * 0.05 }} title={`${m.cancelled} cancelled`} />
            </div>
            <span className="movement-month">{label(m.month)}</span>
          </div>
        ))}
      </div>
      <p className="fine">
        <span className="legend-dot is-new" />New <span className="legend-dot is-cancel" />Cancelled · {metrics.active} active now{metrics.mode === "test" ? " · test mode" : ""}
        {metrics.truncated ? " · first 1,000 of each kind" : ""}
      </p>
    </div>
  );
}

export function RevenueTargets() {
  const s = useStore();
  const [readings, setReadings] = useState<Reading[]>([]);
  const [stripe, setStripe] = useState<{ connected: boolean } | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const revenue = s.desk?.revenue ?? null;

  useEffect(() => {
    if (!s.native) return;
    void call("revenue-history").then((r) => setReadings(readReadings(r))).catch(() => undefined);
    void call("stripe-config-get").then((c) => setStripe(c as { connected: boolean })).catch(() => undefined);
  }, [s.native]);

  // Each fresh reading from the desk is recorded once, by its observation time.
  useEffect(() => {
    if (!s.native || revenue?.amount == null || !revenue.observedAt) return;
    void call("revenue-record", { at: revenue.observedAt, value: revenue.amount }).then((r) => setReadings(readReadings(r))).catch(() => undefined);
  }, [s.native, revenue?.amount, revenue?.observedAt]);

  useEffect(() => {
    if (!stripe?.connected) return;
    void call("stripe-metrics", {}, 90000)
      .then((m) => {
        setMetrics(m as Metrics);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [stripe?.connected]);

  const current = revenue?.amount ?? null;
  const share = progress(current);
  const f = forecast(readings);
  const outlook =
    current === null
      ? null
      : f.kind === "reached"
        ? "Target reached."
        : f.kind === "too-few"
          ? `A trend needs readings a week apart; about ${f.needDays} more day${f.needDays === 1 ? "" : "s"} of readings.`
          : f.kind === "flat"
            ? "Not growing at the trend of the recorded readings."
            : `${f.days.toLocaleString()} days to target at ${usd(f.perMonth)} a month of growth, the trend of the recorded readings.`;

  return (
    <div className="revenue">
      <div className="revenue-main">
        <Ring share={share} />
        <div className="revenue-copy">
          {current !== null && <p className="figure">{usd(current, 2)}</p>}
          <p className="fine">{current !== null ? `Stripe monthly run rate · read ${new Date(revenue!.observedAt!).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : revenue?.state ?? "Connect the hosted desk to read the Stripe run rate."}</p>
          {current !== null && <p className="revenue-gap">{current >= TARGET ? "At or above the $100,000 planning target." : `${usd(TARGET - current)} to the $100,000 planning target.`}</p>}
          {outlook && <p className="fine">{outlook}</p>}
        </div>
      </div>
      <div className="revenue-side">
        <p className="mini-label">Run-rate trend</p>
        <Trend readings={readings} />
        <p className="mini-label">Subscriptions</p>
        {metrics ? (
          <Movement metrics={metrics} />
        ) : error ? (
          <p className="fine state-error">{error}</p>
        ) : stripe?.connected ? (
          <p className="fine">Reading Stripe…</p>
        ) : (
          <button type="button" className="text-button link-button" onClick={() => document.getElementById("stripe-title")?.scrollIntoView({ block: "center" })}>
            Add a read-only Stripe key for new and cancelled<Icon name="chevron" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Voice & accounts: the restricted Stripe key, read-only by construction. */
export function StripeKeyCard() {
  const s = useStore();
  const [config, setConfig] = useState<{ connected: boolean; mode: string | null } | null>(null);
  const [key, setKey] = useState("");
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  useEffect(() => {
    if (s.native) void call("stripe-config-get").then((c) => setConfig(c as { connected: boolean; mode: string | null })).catch(() => undefined);
  }, [s.native]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setConfig((await call("stripe-config-set", { key: key.trim() })) as { connected: boolean; mode: string | null });
      setKey("");
      setNote({ text: "Saved in Keychain. Reload the app to read subscriptions.", error: false });
    } catch (err) {
      setNote({ text: errorText(err), error: true });
    }
  };
  const remove = async () => {
    setConfig((await call("stripe-config-set", { key: null }).catch(() => null)) as { connected: boolean; mode: string | null });
    setNote({ text: "Stripe key removed from Keychain.", error: false });
  };
  return (
    <article className="card" aria-labelledby="stripe-title">
      <div className="card-head">
        <h2 id="stripe-title"><Icon name="card" className="head-icon" />Stripe, read-only</h2>
        <span className={`pill ${config?.connected ? "pill-go" : ""}`}>{config?.connected ? `Connected · ${config.mode}` : "Not connected"}</span>
      </div>
      <p className="section-note">For new and cancelled subscriptions on Today. Use a <strong>restricted</strong> key with Subscriptions set to Read; full secret keys are refused, so the Operator can never change your Stripe account.</p>
      {config?.connected ? (
        <button type="button" className="button" onClick={() => void remove()}>Remove key</button>
      ) : (
        <form className="form-stack" onSubmit={(e) => void save(e)}>
          <div>
            <label htmlFor="stripe-key">Restricted key (rk_live_… or rk_test_…)</label>
            <input id="stripe-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} required maxLength={260} autoComplete="off" spellCheck={false} />
          </div>
          <button type="submit" className="button primary" disabled={!s.native || !key.trim()}>Save in Keychain</button>
        </form>
      )}
      {note && <p className={`fine form-note ${note.error ? "state-error" : ""}`} role="status">{note.text}</p>}
      <details className="setup">
        <summary>Create a restricted key</summary>
        <ol>
          <li>Stripe Dashboard → Developers → API keys → Create restricted key.</li>
          <li>Set Subscriptions to Read. Leave everything else at None.</li>
          <li>Paste the rk_ key here. It stays in this Mac’s Keychain.</li>
        </ol>
      </details>
    </article>
  );
}
