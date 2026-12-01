/*
 * Bots: everyone working for the owner has a bot of their own, from
 * bot-avatars (MIT, Jakub Antalik; see THIRD_PARTY.md). A bot is asleep
 * before its first run, at rest between runs, and busy while it works.
 *
 * Each bot draws itself on a 2D canvas (allowed by the window's CSP) and is
 * hidden from assistive technology: the row or line beside it says who it is
 * and what it is doing in words.
 */
import { BotAvatar, type BotAvatarState, type BotAvatarType } from "bot-avatars";
import type { Role } from "../team";
import type { Worker } from "../workers";

/** One body per worker, so each is known by its shape and colour. */
export const WORKER_BOT: Record<Worker, BotAvatarType> = {
  scanner: "drop", news: "cloud", outreach: "clover", updater: "hexagon", coder: "square",
  engineer: "mech", designer: "flower", advisor: "star", researcher: "cat", auto: "circle",
};

/** The team's roles share their workers' bots; the Operator itself is the lavender circle. */
export const ROLE_BOT: Record<Role, BotAvatarType> = {
  operator: "circle", engineer: "mech", designer: "flower", advisor: "star", researcher: "cat",
};

export function Bot({ type, state = "default", size = 28, className = "" }: { type: BotAvatarType; state?: BotAvatarState; size?: number; className?: string }) {
  return <BotAvatar type={type} state={state} size={size} className={`bot ${className}`} aria-hidden="true" />;
}

/** A glass capsule with the busy bot and what it is doing, shown where the answer will appear. */
export function ThinkingPill({ type, label }: { type: BotAvatarType; label: string }) {
  return (
    <div className="thinking-pill" role="status">
      <Bot type={type} state="working" size={52} />
      <span className="thinking-pill-label shimmer">{label}</span>
    </div>
  );
}
