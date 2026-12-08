/*
 * The menu bar panel: the day at a glance, over the popover's own material.
 * The conversation and composer, the next meetings, who is waiting on a
 * reply, the pipeline and the latest headline, each read live.
 *
 * This page stays loaded while the app runs, so it is the one that reads
 * the brief aloud when the Mac wakes (handlesBrief).
 */
import { createRoot } from "react-dom/client";
import { MotionConfig, motion } from "framer-motion";
import { call, dispatchEvent, nativeAvailable, receive } from "./bridge";
import { awaitingReplies, meetingsToday } from "./brief";
import { StoreProvider, useStore } from "./store";
import { VoiceProvider, useVoice } from "./voice";
import { DraftSheet, UpdateNotice } from "./components/Sections";
import { PipelineBar } from "./components/Pipeline";
import { VoicePanel } from "./components/Voice";
import { Icon } from "./components/Icon";

const w = window as unknown as Record<string, unknown>;
w.operatorReceive = receive;
w.operatorEvent = dispatchEvent;
if (nativeAvailable()) document.documentElement.classList.add("native");

const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const showWindow = () => void call("show-main-window").catch(() => undefined);

function Panel() {
  const s = useStore();
  const v = useVoice();
  const google = s.google?.connected;
  const meetings = s.meetings.value ? meetingsToday(s.meetings.value, new Date()) : [];
  const waiting = s.threads.value ? awaitingReplies(s.threads.value) : [];
  const headline = s.news.value?.items[0];
  return (
    <div className="mb">
      <header className="mb-head">
        <span className="mb-brand">Operator<span className="mb-sub">NOSHASHI</span></span>
        <span className="mb-date">{new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
      </header>

      <VoicePanel compact />

      <section className="mb-group" aria-labelledby="mb-meet">
        <h2 className="mb-label" id="mb-meet"><Icon name="calendar" />Meetings today</h2>
        {!google ? (
          <button type="button" className="mb-row mb-row-action" onClick={showWindow}>Connect Google in the Operator window<Icon name="chevron" /></button>
        ) : meetings.length === 0 ? (
          <p className="mb-row mb-quiet">Nothing left today.</p>
        ) : (
          meetings.slice(0, 3).map((m) => (
            <div key={m.id} className="mb-row">
              <span className="mb-time">{time(m.start)}</span>
              <span className="mb-text">{m.title}</span>
              {m.link && (
                <button type="button" className="icon-button" title="Join call" aria-label={`Join ${m.title}`} onClick={() => void call("open-link", { url: m.link! }).catch(() => undefined)}>
                  <Icon name="external" />
                </button>
              )}
            </div>
          ))
        )}
      </section>

      {google && (
        <section className="mb-group" aria-labelledby="mb-wait">
          <h2 className="mb-label" id="mb-wait"><Icon name="tray" />Waiting on you{waiting.length ? <span className="nav-badge is-hold">{waiting.length}</span> : null}</h2>
          {waiting.length === 0 && <p className="mb-row mb-quiet">Every outreach reply is answered.</p>}
          {waiting.slice(0, 4).map((t) => (
            <motion.div key={t.id} layout="position" className="mb-row">
              <span className="mb-text"><strong>{t.from.name}</strong> {t.subject}</span>
              <button type="button" className="icon-button" onClick={() => void v.readThread(t)} aria-label={`Read ${t.from.name}'s message aloud`} title="Read aloud"><Icon name="speaker" /></button>
              <button type="button" className="icon-button" onClick={() => v.startDraft(t)} aria-label={`Draft a reply to ${t.from.name}`} title="Draft a reply"><Icon name="reply" /></button>
            </motion.div>
          ))}
        </section>
      )}

      {s.desk && (
        <section className="mb-group" aria-label="Pipeline">
          <h2 className="mb-label"><Icon name="chart" />Pipeline</h2>
          <div className="mb-pad"><PipelineBar stages={s.desk.stages} /></div>
        </section>
      )}

      {headline && (
        <section className="mb-group" aria-label="Latest XRP headline">
          <h2 className="mb-label"><Icon name="news" />{headline.publisher}</h2>
          <button type="button" className="mb-row mb-headline" onClick={() => void call("open-link", { url: headline.url }).catch(() => undefined)}>{headline.title}</button>
        </section>
      )}

      <UpdateNotice />
      <footer className="mb-foot">
        <button type="button" className="button small" onClick={showWindow}>Open Operator</button>
      </footer>
    </div>
  );
}

const root = document.getElementById("menubar");
if (root)
  createRoot(root).render(
    <MotionConfig reducedMotion="user">
      <StoreProvider readsDesk>
        <VoiceProvider handlesBrief>
          <Panel />
          <DraftSheet />
        </VoiceProvider>
      </StoreProvider>
    </MotionConfig>
  );
