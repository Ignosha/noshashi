/*
 * The window add-on. Mounts into the desk's existing page beside app.js:
 * Today at the top, then the leads ledger, news, and voice & accounts
 * after the founder report. app.js keeps the hosted operator's sections
 * exactly as they were.
 */
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { MotionConfig } from "framer-motion";
import { dispatchEvent, receive } from "./bridge";
import { StoreProvider } from "./store";
import { VoiceProvider } from "./voice";
import { Accounts, AiSettings, DraftSheet, LeadsLedger, NewsSection, Today } from "./components/Sections";

const w = window as unknown as Record<string, unknown>;
w.operatorPlusReceive = receive;
w.operatorEvent = dispatchEvent;

const today = document.getElementById("plus-today");
const sections = document.getElementById("plus-sections");
const host = document.createElement("div");
document.body.append(host);

function Plus() {
  return (
    <MotionConfig reducedMotion="user">
      <StoreProvider>
        <VoiceProvider>
          {today && createPortal(<Today />, today)}
          {sections &&
            createPortal(
              <>
                <LeadsLedger />
                <NewsSection />
                <Accounts />
                <AiSettings />
              </>,
              sections
            )}
          <DraftSheet />
        </VoiceProvider>
      </StoreProvider>
    </MotionConfig>
  );
}

if (today && sections) createRoot(host).render(<Plus />);

// ⌘1–⌘7 jump between the rail's sections, as in a native sidebar.
document.addEventListener("keydown", (event) => {
  if (!event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
  const n = Number(event.key);
  const rail = Array.from(document.querySelectorAll<HTMLAnchorElement>("a.nav-item"));
  if (!Number.isInteger(n) || n < 1 || n > rail.length) return;
  event.preventDefault();
  rail[n - 1].click();
});

// Rail links for the added sections. The page URL never changes: the
// native app only trusts the bundled document without a fragment.
const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a.nav-item[href^="#"]'));
for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href="#ledger"], a[href="#news"], a[href="#accounts"], a[href="#today"]')) {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    const id = link.getAttribute("href")!.slice(1);
    document.getElementById(id === "today" ? "plus-today" : id)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    if (link.classList.contains("nav-item")) for (const l of links) l.className = l === link ? "nav-item active" : "nav-item";
  });
}
