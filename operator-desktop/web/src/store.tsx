/*
 * One place for everything the add-on reads, so the window, the menu bar
 * panel and the voice see the same data. Each source keeps its own
 * state: null means "not read" (or not connected), an error string means
 * it was tried and failed. Nothing is ever filled in to look complete.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { call, errorText, nativeAvailable, onEvent } from "./bridge";
import { isProvider, MODEL_PATTERN, PROVIDERS, type ProviderId } from "./agent";
import { readDesk, readMeetings, readNews, readThreads, readUpdates, type Desk, type Headline, type Meeting, type Thread, type Update } from "./model";

export type GoogleStatus = { configured: boolean; connected: boolean; email: string | null; builtIn: boolean };
import { readSkills, type Skill } from "./skills";
export type Prefs = { skills: Skill[]; briefOnWake: boolean; sounds: boolean; autoUpdate: boolean };
export type UpdateInfo = { state: string; version: string | null; current: string; automatic: boolean; canInstall: boolean };
export type AiConfig = { provider: ProviderId | null; model: string; hasKey: boolean; ready: boolean };

type Slot<T> = { value: T | null; error: string | null; loading: boolean; at: Date | null };
const empty = <T,>(): Slot<T> => ({ value: null, error: null, loading: false, at: null });

export type Store = {
  native: boolean;
  google: GoogleStatus | null;
  prefs: Prefs;
  ai: AiConfig;
  update: UpdateInfo | null;
  refreshAi: () => Promise<void>;
  desk: Desk | null;
  meetings: Slot<Meeting[]>;
  threads: Slot<Thread[]>;
  news: Slot<{ items: Headline[]; live: boolean }>;
  updates: Slot<Update[]>;
  refreshGoogle: () => Promise<GoogleStatus | null>;
  loadMeetings: () => Promise<Meeting[] | null>;
  loadThreads: () => Promise<Thread[] | null>;
  loadFeeds: () => Promise<void>;
  setPrefs: (p: Partial<Prefs>) => Promise<void>;
  setGoogle: (g: GoogleStatus) => void;
};

const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("StoreProvider missing");
  return s;
};

function readUpdate(raw: unknown): UpdateInfo | null {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!r || typeof r.state !== "string") return null;
  const v = (x: unknown) => (typeof x === "string" && x.length <= 40 ? x : null);
  return { state: r.state.slice(0, 20), version: v(r.version), current: v(r.current) ?? "", automatic: r.automatic !== false, canInstall: r.canInstall === true };
}

function readGoogle(raw: unknown): GoogleStatus {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const email = typeof r.email === "string" && r.email.length <= 320 ? r.email : null;
  return { configured: r.configured === true, connected: r.connected === true, email, builtIn: r.builtIn === true };
}

export function StoreProvider({ children, readsDesk = false }: { children: ReactNode; readsDesk?: boolean }) {
  const native = nativeAvailable();
  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  const [prefs, setPrefsState] = useState<Prefs>({ skills: [], briefOnWake: true, sounds: true, autoUpdate: true });
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [desk, setDesk] = useState<Desk | null>(null);
  const [ai, setAi] = useState<AiConfig>({ provider: null, model: "", hasKey: false, ready: false });
  const refreshAi = useCallback(async () => {
    if (!native) return;
    try {
      const r = (await call("ai-config-get")) as Record<string, unknown>;
      const provider = isProvider(r?.provider) ? r.provider : null;
      const model = typeof r?.model === "string" && MODEL_PATTERN.test(r.model) ? r.model : provider ? PROVIDERS[provider].model : "";
      const hasKey = r?.hasKey === true;
      setAi({ provider, model, hasKey, ready: provider !== null && (hasKey || !PROVIDERS[provider].key) });
    } catch {
      setAi({ provider: null, model: "", hasKey: false, ready: false });
    }
  }, [native]);
  const [meetings, setMeetings] = useState(empty<Meeting[]>());
  const [threads, setThreads] = useState(empty<Thread[]>());
  const [news, setNews] = useState(empty<{ items: Headline[]; live: boolean }>());
  const [updates, setUpdates] = useState(empty<Update[]>());
  const googleRef = useRef<GoogleStatus | null>(null);
  googleRef.current = google;

  // The desk payload app.js already loaded and rendered, shared through a hook.
  useEffect(() => {
    (window as unknown as { operatorDesk?: (p: unknown) => void }).operatorDesk = (payload) => {
      try {
        setDesk(payload ? readDesk(payload) : null);
      } catch {
        setDesk(null);
      }
    };
  }, []);

  const refreshGoogle = useCallback(async () => {
    if (!native) return null;
    try {
      const g = readGoogle(await call("google-status"));
      setGoogle(g);
      return g;
    } catch {
      setGoogle({ configured: false, connected: false, email: null, builtIn: false });
      return null;
    }
  }, [native]);

  const load = useCallback(
    async <T,>(action: "calendar-today" | "gmail-outreach", read: (raw: unknown) => T, set: (fn: (s: Slot<T>) => Slot<T>) => void): Promise<T | null> => {
      if (!googleRef.current?.connected) {
        set(() => empty<T>());
        return null;
      }
      set((s) => ({ ...s, loading: true }));
      try {
        const value = read(await call(action, {}, 45000));
        set(() => ({ value, error: null, loading: false, at: new Date() }));
        return value;
      } catch (e) {
        set((s) => ({ ...s, error: errorText(e), loading: false }));
        if ((e as Error).message === "google_unauthorized") void refreshGoogle();
        return null;
      }
    },
    [refreshGoogle]
  );

  const loadMeetings = useCallback(() => load("calendar-today", (r) => readMeetings(r), setMeetings), [load]);
  const loadThreads = useCallback(() => load("gmail-outreach", readThreads, setThreads), [load]);

  const loadFeeds = useCallback(async () => {
    if (!native) return;
    setNews((s) => ({ ...s, loading: true }));
    setUpdates((s) => ({ ...s, loading: true }));
    const [n, u] = await Promise.allSettled([call("feed-news"), call("feed-updates")]);
    setNews(n.status === "fulfilled" ? { value: readNews(n.value), error: null, loading: false, at: new Date() } : (s) => ({ ...s, loading: false, error: errorText(n.reason) }));
    setUpdates(u.status === "fulfilled" ? { value: readUpdates(u.value), error: null, loading: false, at: new Date() } : (s) => ({ ...s, loading: false, error: errorText(u.reason) }));
  }, [native]);

  const setPrefs = useCallback(async (p: Partial<Prefs>) => {
    setPrefsState((old) => ({ ...old, ...p }));
    try {
      await call("prefs-set", p);
    } catch {
      /* the toggle still reflects this session */
    }
  }, []);

  useEffect(() => {
    if (!native) return;
    void (async () => {
      try {
        const p = (await call("prefs-get")) as Record<string, unknown>;
        setPrefsState({ skills: readSkills(p?.skills), briefOnWake: p?.briefOnWake !== false, sounds: p?.sounds !== false, autoUpdate: p?.autoUpdate !== false });
      } catch {
        /* defaults */
      }
      if (readsDesk) {
        // The menu bar has no app.js: read the hosted desk itself, if connected.
        try {
          const c = (await call("connection-status")) as Record<string, unknown>;
          if (c?.storedToken === true) setDesk(readDesk(await call("status")));
        } catch {
          setDesk(null);
        }
      }
      void refreshAi();
      void call("update-status").then((u) => setUpdate(readUpdate(u))).catch(() => undefined);
      const g = await refreshGoogle();
      void loadFeeds();
      if (g?.connected) {
        void loadMeetings();
        void loadThreads();
      }
    })();
    const off = onEvent((e) => {
      if (e.type === "prefs") setPrefsState(previous => ({...previous, skills: readSkills(e.skills)}));
      if (e.type === "update") setUpdate(readUpdate(e));
      if (e.type === "google") void refreshGoogle().then((g) => {
          if (g?.connected) {
            void loadMeetings();
            void loadThreads();
          }
        });
    });
    // Keep the day current while the app is open: every five minutes.
    const timer = setInterval(() => {
      if (googleRef.current?.connected) {
        void loadMeetings();
        void loadThreads();
      }
    }, 5 * 60_000);
    const feeds = setInterval(() => void loadFeeds(), 20 * 60_000);
    return () => {
      off();
      clearInterval(timer);
      clearInterval(feeds);
    };
  }, [native, readsDesk, refreshAi, refreshGoogle, loadFeeds, loadMeetings, loadThreads]);

  const value = useMemo<Store>(
    () => ({ native, google, prefs, ai, update, refreshAi, desk, meetings, threads, news, updates, refreshGoogle, loadMeetings, loadThreads, loadFeeds, setPrefs, setGoogle }),
    [native, google, prefs, ai, update, refreshAi, desk, meetings, threads, news, updates, refreshGoogle, loadMeetings, loadThreads, loadFeeds, setPrefs]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
