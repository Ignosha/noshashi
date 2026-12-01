/*
 * The Operator's voice, seen: a ring of light for the Operator itself, and a
 * glow around the place you type, both from Libraries.dev (MIT, Jakub
 * Antalik; see THIRD_PARTY.md).
 *
 * Neither opens the microphone from the page. The Mac app already listens
 * and reports a level 0–1 (useVoice().level); both read that level every
 * frame through a getter, so they react to the voice without re-rendering
 * the window. When the Operator speaks, the same level is its own voice.
 *
 * Both draw on canvases (the ring adds a small WebGL pass for its edge lens),
 * which the window's CSP allows, follow light and dark mode, and calm down
 * under Reduce Motion. Both are decoration: the text around them says what
 * the Operator is doing, so they are hidden from assistive technology.
 */
import { useCallback, useRef, type ReactNode } from "react";
import { VoiceRing, type VoiceOrbState } from "voice-ring";
import { VoiceBeam } from "voice-glow";
import { useVoice } from "../voice";

const RING_STATE: Record<"idle" | "listening" | "thinking" | "speaking", VoiceOrbState> = {
  idle: "idle", listening: "listening", thinking: "processing", speaking: "speaking",
};

/** The latest voice level as a getter that stays the same between renders. */
function useLevel() {
  const v = useVoice();
  const level = useRef(0);
  level.current = v.level;
  return useCallback(() => level.current, []);
}

/** The Operator as a ring of light that listens, works and speaks. */
export function Ring({ size }: { size: number }) {
  const v = useVoice();
  const level = useLevel();
  return (
    <span className="ring" aria-hidden="true">
      <VoiceRing size={size} state={RING_STATE[v.state]} level={level} hoverBend={v.state === "idle"} />
    </span>
  );
}

/** A glow that rises from the edges of what it wraps while the voice is live; nothing at rest. */
export function Glow({ children, type = "default", className = "" }: { children: ReactNode; type?: "default" | "pill"; className?: string }) {
  const v = useVoice();
  const level = useLevel();
  return (
    <VoiceBeam type={type} level={level} idle={v.state === "idle" ? 0 : undefined} colorVariant="colorful" className={`glow ${className}`}>
      {children}
    </VoiceBeam>
  );
}
