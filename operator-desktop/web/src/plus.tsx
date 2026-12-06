/*
 * The window. Mounts the Operator's sections into the page app.js already
 * drives, and brings the window's chrome to life:
 *
 *   html.native       set when the Mac's bridge exists; style.css then lets
 *                     the behind-window material show through
 *   toolbar           the omnibox opens the palette; speak and refresh act
 *   #topbar.scrolled  a separator only once content is beneath the bar
 *   scroll-spy        the window title and the sidebar follow the reading
 *   badges            review tasks from the desk, replies waiting from Gmail
 *   Coder             the engineering agent's space, between news and accounts
 *   status bar        the facts that frame the window, all read live
 *
 * app.js keeps the hosted operator's sections exactly as they were.
 */
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { MotionConfig } from "framer-motion";
import { dispatchEvent, nativeAvailable, receive } from "./bridge";
import { StoreProvider, useStore } from "./store";
import { VoiceProvider, useVoice } from "./voice";
import { awaitingReplies } from "./brief";
import { PROVIDERS } from "./agent";
import { Accounts, DraftSheet, LeadsLedger, NewsSection, Today, jump } from "./components/Sections";
import { Palette } from "./components/Palette";
import { VoiceMode } from "./components/VoiceMode";
import { GitHubSection } from "./components/GitHub";
import { Watchlist } from "./components/Watchlist";
import { Workers } from "./components/Workers";
import { OutreachBoard } from "./components/OutreachBoard";
import { WeeklyDigest } from "./components/WeeklyDigest";
import { Memory } from "./components/Memory";
import { CoderSection } from "./components/Coder";

const w = window as unknown as Record<string, unknown>;
w.operatorPlusReceive = receive;
w.operatorEvent = dispatchEvent;

if (nativeAvailable()) document.documentElement.classList.add("native");

const $ = (id: string) => document.getElementById(id);
const today = $("plus-today");
const sections = $("plus-sections");
const statusbar = $("statusbar");
const host = document.createElement("div");
document.body.append(host);

/** Whether app.js is showing the connected desk. */
function useDeskShown() {
  const [shown, setShown] = useState(() => !$("desk")?.hidden);
  useEffect(() => {
    const desk = $("desk");
    if (!desk) return;
    const read = () => setShown(!desk.hidden);
    const watch = new MutationObserver(read);
    watch.observe(desk, { attributes: true, attributeFilter: ["hidden"] });
    read();
    return () => watch.disconnect();
  }, []);
  return shown;
}

/** The toolbar's speak and refresh buttons, the connection dot and the ledger badge. */
function Chrome() {
  const s = useStore();
  const v = useVoice();
  const deskShown = useDeskShown();
  const busy = v.state !== "idle";

  useEffect(() => {
    const speak = $("toolbar-speak") as HTMLButtonElement | null;
    const refresh = $("toolbar-refresh") as HTMLButtonElement | null;
    if (speak) speak.disabled = !s.native;
    if (refresh) refresh.disabled = !s.native;
  }, [s.native]);

  useEffect(() => {
    const speak = $("toolbar-speak");
    if (!speak) return;
    speak.classList.toggle("is-live", v.state === "listening");
    speak.setAttribute("aria-label", busy ? "Stop" : "Speak to the Operator");
    speak.title = busy ? "Stop" : "Speak to the Operator";
    const click = () => (busy ? v.stop() : v.listen());
    speak.addEventListener("click", click);
    return () => speak.removeEventListener("click", click);
  }, [busy, v]);

  useEffect(() => {
    const refresh = $("toolbar-refresh");
    if (!refresh) return;
    const click = () => {
      const desk = $("refresh") as HTMLButtonElement | null;
      if (desk && !desk.disabled) desk.click();
      void s.loadFeeds();
      if (s.google?.connected) void Promise.all([s.loadMeetings(), s.loadThreads()]);
    };
    refresh.addEventListener("click", click);
    return () => refresh.removeEventListener("click", click);
  }, [s]);

  useEffect(() => {
    $("connection-label")?.classList.toggle("is-live", deskShown);
  }, [deskShown]);

  useEffect(() => {
    const badge = $("badge-ledger");
    if (!badge) return;
    const n = s.threads.value ? awaitingReplies(s.threads.value).length : 0;
    badge.hidden = n === 0;
    badge.textContent = n ? String(n) : "";
    badge.className = "nav-badge is-hold";
    badge.title = n ? `${n} outreach ${n === 1 ? "reply" : "replies"} waiting on you` : "";
  }, [s.threads.value]);

  return statusbar ? createPortal(<StatusBar deskShown={deskShown} />, statusbar) : null;
}

/** The status bar: what is connected, what answers, and which version runs. */
function StatusBar({ deskShown }: { deskShown: boolean }) {
  const s = useStore();
  const [observed, setObserved] = useState<string | null>(null);
  useEffect(() => {
    const el = $("desk-observed");
    if (!el) return;
    const read = () => setObserved(el.textContent && el.textContent !== "unknown" ? el.textContent : null);
    const watch = new MutationObserver(read);
    watch.observe(el, { childList: true, characterData: true, subtree: true });
    read();
    return () => watch.disconnect();
  }, []);
  if (!s.native) {
    return <span className="status-item"><span className="status-dot" />Open in NOSHASHI Operator for Mac to connect</span>;
  }
  const u = s.update;
  const version = u?.current ? `Version ${u.current}${u.state === "ready" && u.version ? ` · ${u.version} ready` : u.state === "downloading" ? " · downloading update" : u.state === "checking" ? " · checking for updates" : ""}` : null;
  return (
    <>
      <span className="status-item"><span className={`status-dot ${deskShown ? "is-go" : ""}`} />{deskShown ? "Desk connected" : "Desk not connected"}</span>
      <span className="status-item"><span className={`status-dot ${s.google?.connected ? "is-go" : ""}`} />{s.google?.connected ? `Google · ${s.google.email ?? "connected"}` : "Google not connected"}</span>
      <span className="status-item">{s.ai.ready && s.ai.provider ? `${PROVIDERS[s.ai.provider].label} · ${s.ai.model}` : "NOSHX Core"}</span>
      <span className="status-spacer" />
      {observed && deskShown && <span className="status-item">Desk read {observed}</span>}
      {version && <span className="status-item">{version}</span>}
    </>
  );
}

function Plus() {
  const [target, setTarget] = useState<{branch: string; sha: string} | null>(null);
  return (
    <MotionConfig reducedMotion="user">
      <StoreProvider>
        <VoiceProvider>
          {today && createPortal(<Today />, today)}
          {sections &&
            createPortal(
              <>
                <Workers />
                <LeadsLedger />
                <OutreachBoard />
                <NewsSection />
                <GitHubSection onFix={(branch, sha) => { setTarget({ branch, sha }); jump("coder"); }} />
                <CoderSection target={target} clearTarget={() => setTarget(null)} />
                <Watchlist />
                <WeeklyDigest />
                <Accounts />
                <Memory />
              </>,
              sections
            )}
          <DraftSheet />
          <Palette />
          <VoiceMode />
          <Chrome />
        </VoiceProvider>
      </StoreProvider>
    </MotionConfig>
  );
}

if (today && sections) createRoot(host).render(<Plus />);

/* ── Window behaviour outside React ───────────────────────────── */

// The omnibox opens the palette.
$("omnibox")?.addEventListener("click", () => window.dispatchEvent(new Event("operator:palette")));

// ⌘1–⌘7 follow the sidebar, as in a native source list.
document.addEventListener("keydown", (event) => {
  if (!event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
  const n = Number(event.key);
  const rail = Array.from(document.querySelectorAll<HTMLAnchorElement>("a.nav-item"));
  if (!Number.isInteger(n) || n < 1 || n > rail.length) return;
  event.preventDefault();
  rail[n - 1].click();
});

// The sidebar's links to the add-on's sections. The page URL never changes:
// the native app only trusts the bundled document without a fragment.
const links = Array.from(document.querySelectorAll<HTMLAnchorElement>("a.nav-item[href^='#']"));
for (const link of links) {
  const id = link.getAttribute("href")!.slice(1);
  if (!["ledger", "news", "coder", "accounts"].includes(id)) continue;
  link.addEventListener("click", (event) => {
    event.preventDefault();
    jump(id);
    for (const l of links) l.className = l === link ? "nav-item active" : "nav-item";
  });
}

// Scroll state and scroll-spy: the bar's separator, the window title and the active item.
const scroller = $("scroller");
const topbar = $("topbar");
const title = $("window-title");
const targetOf = (link: HTMLAnchorElement) => {
  const id = link.getAttribute("href")!.slice(1);
  return $(id === "overview" ? "plus-today" : id);
};
let frame = 0;
const spy = () => {
  frame = 0;
  if (!scroller) return;
  topbar?.classList.toggle("scrolled", scroller.scrollTop > 2);
  // Sections land about 170px down (scroll-padding plus scroll-margin), so read just below that.
  const line = scroller.getBoundingClientRect().top + 200;
  let current = links[0];
  for (const link of links) {
    const el = targetOf(link);
    if (!el || el.closest("[hidden]") || el.offsetParent === null) continue;
    if (el.getBoundingClientRect().top <= line) current = link;
  }
  if (!current) return;
  for (const l of links) l.classList.toggle("active", l === current);
  const label = current.querySelector(".nav-label")?.textContent ?? "Today";
  if (title && title.textContent !== label) title.textContent = label;
  document.title = label === "Today" ? "NOSHASHI Operator" : `${label} · NOSHASHI Operator`;
};
scroller?.addEventListener("scroll", () => {
  if (!frame) frame = requestAnimationFrame(spy);
}, { passive: true });

// The review-queue badge mirrors the desk's own count.
const taskCount = $("task-count");
const reviewBadge = $("badge-reviews");
if (taskCount && reviewBadge) {
  const read = () => {
    const n = Number((taskCount.textContent ?? "").replace(/[^0-9]/g, ""));
    const show = Number.isFinite(n) && n > 0 && !$("desk")?.hidden;
    reviewBadge.hidden = !show;
    reviewBadge.textContent = show ? String(n) : "";
    reviewBadge.className = "nav-badge is-hold";
  };
  new MutationObserver(read).observe(taskCount, { childList: true, characterData: true, subtree: true });
  const desk = $("desk");
  if (desk) new MutationObserver(read).observe(desk, { attributes: true, attributeFilter: ["hidden"] });
  read();
}

// Pointer light: the card under the pointer carries a soft spot of light.
let lit: HTMLElement | null = null;
document.addEventListener("pointermove", (event) => {
  const card = (event.target as Element | null)?.closest?.<HTMLElement>(".card");
  if (lit && lit !== card) lit = null;
  if (!card) return;
  lit = card;
  const r = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${event.clientX - r.left}px`);
  card.style.setProperty("--my", `${event.clientY - r.top}px`);
}, { passive: true });

// Sections drift up into place the first time they scroll into view.
if (!matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window) {
  const reveal = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-in");
      reveal.unobserve(entry.target);
    }
  }, { root: $("scroller"), rootMargin: "0px 0px -8% 0px", threshold: 0.04 });
  const watch = () => {
    for (const el of document.querySelectorAll<HTMLElement>("#plus-sections > section, #desk > section, #desk > .two-column")) {
      if (el.dataset.reveal) continue;
      el.dataset.reveal = "1";
      const r = el.getBoundingClientRect();
      if (r.top < innerHeight) continue; // already on screen: no entrance
      el.classList.add("reveal");
      reveal.observe(el);
    }
  };
  setTimeout(watch, 600);
  new MutationObserver(() => watch()).observe(document.body, { childList: true, subtree: true });
}
