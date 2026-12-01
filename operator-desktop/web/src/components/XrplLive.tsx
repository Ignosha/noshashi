/*
 * The XRP Ledger, live. A WebSocket to the public servers the page's CSP
 * already allows (xrplcluster.com, then Ripple's s1 and s2) subscribes to the
 * ledger stream. Every closed ledger moves the panel: the index counts up,
 * the heartbeat pulses, a new bar joins the transaction chart. Fees come
 * from the `fee` command every few ledgers. Nothing is estimated or filled
 * in: before the first ledger arrives, the panel says it is connecting.
 *
 * NOSHASHI's own services are timed through the native bridge (the
 * newsroom and the project feed), on open and every five minutes.
 *
 * The socket closes while the window is hidden and reopens when it shows.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { call } from "../bridge";

const SERVERS = ["wss://xrplcluster.com", "wss://s1.ripple.com", "wss://s2.ripple.com"];
const RIPPLE_EPOCH = 946684800;
const KEEP = 40;

type Closed = { index: number; txns: number; time: number; interval: number | null };
type Fees = { open: number; median: number; queue: number; expected: number };
type Reserve = { base: number; inc: number };
type Health = { name: string; ms: number | null; ok: boolean | null };

export function useLedger() {
  const [server, setServer] = useState<string | null>(null);
  const [ledgers, setLedgers] = useState<Closed[]>([]);
  const [fees, setFees] = useState<Fees | null>(null);
  const [reserve, setReserve] = useState<Reserve | null>(null);
  const [state, setState] = useState<"connecting" | "live" | "offline">("connecting");

  useEffect(() => {
    let socket: WebSocket | null = null;
    let attempt = 0;
    let retry = 0;
    let closedByUs = false;
    let lastTime: number | null = null;
    let seen = 0;

    const connect = () => {
      if (document.hidden) return;
      const url = SERVERS[attempt % SERVERS.length];
      setState((s) => (s === "live" ? s : "connecting"));
      try {
        socket = new WebSocket(url);
      } catch {
        socket = null;
        scheduleRetry();
        return;
      }
      const ws = socket;
      ws.onopen = () => {
        setServer(url.replace("wss://", ""));
        ws.send(JSON.stringify({ id: "sub", command: "subscribe", streams: ["ledger"] }));
        ws.send(JSON.stringify({ id: "fee", command: "fee" }));
      };
      ws.onmessage = (event) => {
        let m: Record<string, unknown>;
        try {
          m = JSON.parse(String(event.data));
        } catch {
          return;
        }
        const result = (m.result ?? null) as Record<string, unknown> | null;
        if (m.id === "fee" && result) {
          const drops = (result.drops ?? {}) as Record<string, string>;
          const n = (v: unknown) => Number(v);
          if (Number.isFinite(n(drops.open_ledger_fee))) setFees({ open: n(drops.open_ledger_fee), median: n(drops.median_fee), queue: n(result.current_queue_size), expected: n(result.expected_ledger_size) });
          return;
        }
        const closed = m.type === "ledgerClosed" ? m : m.id === "sub" ? result : null;
        if (!closed) return;
        const index = Number(closed.ledger_index);
        const time = Number(closed.ledger_time);
        if (!Number.isInteger(index) || !Number.isFinite(time)) return;
        if (Number.isFinite(Number(closed.reserve_base))) setReserve({ base: Number(closed.reserve_base) / 1e6, inc: Number(closed.reserve_inc) / 1e6 });
        attempt = 0;
        setState("live");
        if (m.type !== "ledgerClosed") return;
        const interval = lastTime === null ? null : time - lastTime;
        lastTime = time;
        setLedgers((list) => [...list.slice(-(KEEP - 1)), { index, txns: Number(closed.txn_count) || 0, time, interval }]);
        if (++seen % 5 === 0) ws.send(JSON.stringify({ id: "fee", command: "fee" }));
      };
      ws.onclose = () => {
        if (closedByUs) return;
        setState("offline");
        scheduleRetry();
      };
      ws.onerror = () => ws.close();
    };
    const scheduleRetry = () => {
      attempt += 1;
      clearTimeout(retry);
      retry = window.setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(attempt, 5)));
    };
    const visibility = () => {
      if (document.hidden) {
        closedByUs = true;
        socket?.close();
        socket = null;
      } else if (!socket) {
        closedByUs = false;
        lastTime = null;
        connect();
      }
    };
    connect();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      closedByUs = true;
      clearTimeout(retry);
      socket?.close();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  return { server, ledgers, fees, reserve, state };
}

function useHealth(native: boolean): Health[] {
  const [health, setHealth] = useState<Health[]>([
    { name: "Newsroom API", ms: null, ok: null },
    { name: "Project feed", ms: null, ok: null },
  ]);
  useEffect(() => {
    if (!native) return;
    const time = async (action: "feed-news" | "feed-updates") => {
      const t0 = performance.now();
      try {
        await call(action, {}, 20000);
        return { ms: Math.round(performance.now() - t0), ok: true };
      } catch {
        return { ms: null, ok: false };
      }
    };
    const check = async () => {
      const [a, b] = await Promise.all([time("feed-news"), time("feed-updates")]);
      setHealth([{ name: "Newsroom API", ...a }, { name: "Project feed", ...b }]);
    };
    void check();
    const t = setInterval(() => void check(), 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [native]);
  return health;
}

const fmt = new Intl.NumberFormat();

export function XrplLive({ native }: { native: boolean }) {
  const { server, ledgers, fees, reserve, state } = useLedger();
  const health = useHealth(native);
  const still = useReducedMotion();
  const last = ledgers[ledgers.length - 1];
  const intervals = ledgers.map((l) => l.interval).filter((v): v is number => v !== null && v > 0);
  const avgClose = intervals.length ? intervals.reduce((a, b) => a + b, 0) / intervals.length : null;
  const txWindow = ledgers.slice(1).reduce((a, l) => a + l.txns, 0);
  const tps = intervals.length ? txWindow / intervals.reduce((a, b) => a + b, 0) : null;
  const max = Math.max(1, ...ledgers.map((l) => l.txns));
  const beat = useRef(0);
  if (last) beat.current = last.index;

  return (
    <div className="xrpl">
      <div className="xrpl-top">
        <div className="xrpl-index">
          <span className={`xrpl-pulse is-${state}`} aria-hidden="true">
            {!still && last && <motion.i key={last.index} initial={{ scale: 0.6, opacity: 0.7 }} animate={{ scale: 2.6, opacity: 0 }} transition={{ duration: 1.1, ease: "easeOut" }} />}
          </span>
          <div>
            <p className="fine">{state === "live" ? `Validated ledger · ${server}` : state === "offline" ? "Reconnecting to the ledger…" : "Connecting to the ledger…"}</p>
            <p className="xrpl-number" aria-live="off">
              {last ? (
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span key={last.index} initial={still ? false : { y: "40%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-40%", opacity: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
                    {fmt.format(last.index)}
                  </motion.span>
                </AnimatePresence>
              ) : (
                <span className="xrpl-wait">—</span>
              )}
            </p>
            {last && <p className="fine">Closed {new Date((last.time + RIPPLE_EPOCH) * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" })} · {fmt.format(last.txns)} transactions</p>}
          </div>
        </div>
        <dl className="xrpl-stats">
          <div><dt>Throughput</dt><dd>{tps !== null ? `${tps.toFixed(1)} tx/s` : "…"}</dd></div>
          <div><dt>Close time</dt><dd>{avgClose !== null ? `${avgClose.toFixed(1)} s` : "…"}</dd></div>
          <div><dt>Open-ledger fee</dt><dd>{fees ? `${fmt.format(fees.open)} drops` : "…"}</dd></div>
          <div><dt>Queue</dt><dd>{fees ? `${fmt.format(fees.queue)} waiting` : "…"}</dd></div>
          <div><dt>Reserve</dt><dd>{reserve ? `${reserve.base} + ${reserve.inc} XRP` : "…"}</dd></div>
        </dl>
      </div>

      <div className="xrpl-chart" role="img" aria-label={ledgers.length ? `Transactions in the last ${ledgers.length} ledgers, latest ${last?.txns}` : "Waiting for ledgers"}>
        {ledgers.map((l) => (
          <motion.span
            key={l.index}
            layout={!still}
            className="xrpl-bar"
            title={`Ledger ${fmt.format(l.index)}: ${l.txns} transactions`}
            initial={still ? false : { scaleY: 0, opacity: 0 }}
            animate={{ scaleY: Math.max(0.04, l.txns / max), opacity: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
          />
        ))}
        {ledgers.length === 0 && <span className="fine xrpl-chart-wait">The chart fills as ledgers close, about one every four seconds.</span>}
      </div>

      <ul className="xrpl-health" aria-label="NOSHASHI services">
        {health.map((h) => (
          <li key={h.name}>
            <span className={`status-dot ${h.ok ? "is-go" : h.ok === false ? "is-nogo" : ""}`} />
            {h.name}
            <span className="fine">{h.ok ? `${h.ms} ms` : h.ok === false ? "not answering" : native ? "checking…" : "needs the Mac app"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
