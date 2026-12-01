/*
 * The window. Mounts the Operator shell (components/Shell.tsx) beside
 * app.js: the shell re-homes app.js's page into its Desk space, so the
 * hosted operator's sections work exactly as they did.
 */
import { createRoot } from "react-dom/client";
import { MotionConfig } from "framer-motion";
import { dispatchEvent, receive } from "./bridge";
import { StoreProvider } from "./store";
import { VoiceProvider } from "./voice";
import { DraftSheet } from "./components/Sections";
import { Shell } from "./components/Shell";
import { CommandBar } from "./components/CommandBar";
import { EdgeGlow } from "./components/EdgeGlow";

const w = window as unknown as Record<string, unknown>;
w.operatorPlusReceive = receive;
w.operatorEvent = dispatchEvent;

const host = document.createElement("div");
host.id = "plus-root";
document.body.append(host);

function Plus() {
  return (
    <MotionConfig reducedMotion="user">
      <StoreProvider>
        <VoiceProvider>
          <Shell />
          <DraftSheet />
          <CommandBar />
          <EdgeGlow />
        </VoiceProvider>
      </StoreProvider>
    </MotionConfig>
  );
}

createRoot(host).render(<Plus />);
