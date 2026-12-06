/*
 * The add-on's line to the native app.
 *
 * Same protocol as the desk's own app.js: a message to
 * window.webkit.messageHandlers.operator with an id, an action from a
 * fixed list and a payload; the reply comes back through
 * window.operatorReceive, which app.js forwards here for ids that start
 * with "plus-". Events the app pushes on its own (speech progress, the
 * microphone level, a brief that is due) arrive at window.operatorEvent.
 */

import { watch, type Worker } from "./workers";

export const PLUS_ACTIONS = [
  "coder-matches-run",
  "github-config",
  "github-configure",
  "github-page",
  "watch-status",
  "watch-enable",
  "watch-account",
  "outreach-read",
  "outreach-choose",
  "outreach-record",
  "digest-status",
  "digest-enable",
  "digest-build",
  "digest-connect",
  "digest-add",
  "memory-get",
  "memory-set",
  "revenue-history",
  "revenue-record",
  "stripe-config-get",
  "stripe-config-set",
  "stripe-metrics",
  "coder-status",
  "coder-open",
  "coder-close",
  "coder-list",
  "coder-read",
  "coder-search",
  "coder-write",
  "coder-edit",
  "coder-run",
  "coder-diff",
  "connection-status",
  "status",
  "run",
  "report",
  "billing-sync",
  "google-status",
  "google-connect",
  "google-signin",
  "google-disconnect",
  "calendar-today",
  "gmail-outreach",
  "gmail-message",
  "gmail-draft",
  "feed-news",
  "feed-updates",
  "open-link",
  "speak",
  "speak-stop",
  "listen-start",
  "listen-stop",
  "prefs-get",
  "prefs-set",
  "brief-done",
  "ai-config-get",
  "ai-config-set",
  "ai-chat",
  "web-search",
  "web-read",
  "update-status",
  "update-check",
  "update-install",
  "show-main-window",
] as const;
export type PlusAction = (typeof PLUS_ACTIONS)[number];

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };
const pending = new Map<string, Pending>();
let sequence = 0;

type Handler = { postMessage: (message: unknown) => void };
const handler = (): Handler | null => {
  const h = (window as unknown as { webkit?: { messageHandlers?: { operator?: Handler } } }).webkit?.messageHandlers?.operator;
  return h && typeof h.postMessage === "function" ? h : null;
};

export const nativeAvailable = () => handler() !== null;

/** Ask the native app to do one thing. Rejects with a short error code. */
export function call<T = unknown>(action: PlusAction, payload: Record<string, unknown> = {}, timeoutMs = 35000): Promise<T> {
  const tracker: Partial<Record<PlusAction, Worker>> = {run:"scanner","feed-news":"news","gmail-outreach":"outreach","update-check":"updater","update-install":"updater"};
  const request = () => new Promise<T>((resolve, reject) => {
    if (!(PLUS_ACTIONS as readonly string[]).includes(action)) return reject(new Error("invalid_action"));
    const h = handler();
    if (!h) return reject(new Error("native_bridge_unavailable"));
    const id = `plus-${++sequence}`;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("timeout"));
    }, timeoutMs);
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
    try {
      h.postMessage({ id, action, payload });
    } catch {
      clearTimeout(timer);
      pending.delete(id);
      reject(new Error("native_bridge_unavailable"));
    }
  });
  const worker = tracker[action];
  return worker && nativeAvailable() ? watch(worker, request) : request();
}

/** Called by app.js for replies whose id starts with "plus-". */
export function receive(reply: unknown): void {
  if (!reply || typeof reply !== "object") return;
  const r = reply as { id?: unknown; ok?: unknown; data?: unknown; error?: unknown };
  if (typeof r.id !== "string" || !pending.has(r.id)) return;
  const claim = pending.get(r.id)!;
  pending.delete(r.id);
  clearTimeout(claim.timer);
  if (r.ok === true) claim.resolve(r.data);
  else claim.reject(new Error(typeof r.error === "string" && /^[a-z_]{1,40}$/.test(r.error) ? r.error : "operator_unavailable"));
}

export type NativeEvent =
  | { type: "speech"; state: "start" | "word" | "end" | "cancel"; location?: number; length?: number }
  | { type: "listen"; state: "start" | "partial" | "final" | "end" | "error"; transcript?: string; error?: string }
  | { type: "level"; value: number }
  | { type: "prefs"; skills: unknown }
  | { type: "brief-due" }
  | { type: "google"; connected: boolean }
  | { type: "focus"; section: string }
  | { type: "update"; state: string; version: string | null; current: string; automatic: boolean; canInstall: boolean };

const listeners = new Set<(e: NativeEvent) => void>();
export function onEvent(listener: (e: NativeEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const TYPES = new Set(["prefs", "speech", "listen", "level", "brief-due", "google", "focus", "update"]);
/** Native events, checked before anyone sees them. */
export function dispatchEvent(raw: unknown): void {
  if (!raw || typeof raw !== "object" || !TYPES.has((raw as { type?: string }).type ?? "")) return;
  const e = raw as Record<string, unknown>;
  if (e.type === "level" && !(typeof e.value === "number" && e.value >= 0 && e.value <= 1)) return;
  if (typeof e.transcript === "string") e.transcript = e.transcript.slice(0, 2000);
  for (const l of listeners) l(e as NativeEvent);
}

export const ERRORS: Record<string, string> = {
  google_not_configured: "Add your Google client ID to connect Calendar and Gmail.",
  google_not_connected: "Connect your Google account to read meetings and outreach.",
  google_auth_cancelled: "Google sign-in was cancelled or timed out.",
  google_unauthorized: "Google needs you to sign in again.",
  google_rate_limited: "Google is rate limiting requests. Try again in a minute.",
  speech_denied: "Allow Speech Recognition and the microphone in System Settings › Privacy & Security.",
  speech_unavailable: "Speech recognition is unavailable right now.",
  network_unavailable: "The Operator could not reach the network.",
  timeout: "That took too long. Try again.",
  native_bridge_unavailable: "Open this inside NOSHASHI Operator for Mac.",
  invalid_draft: "That draft is missing a recipient or a message.",
  ai_not_configured: "Choose a free AI provider in Voice & accounts.",
  ai_unauthorized: "The AI provider rejected the API key. Check it in Voice & accounts.",
  ai_rate_limited: "The free AI tier is busy or over its limit. Try again in a minute.",
  ai_unavailable: "The AI provider did not answer. If you use Ollama, check it is running.",
  ai_invalid_response: "The AI provider returned something unexpected.",
  web_unavailable: "That page could not be read.",
  github_token: "Choose a valid fine-grained GitHub token.",
  github_disconnected: "Connect GitHub to read repository activity.",
  github_unavailable: "GitHub could not return this list. Check token access and rate limits.",
  watch_denied: "Allow notifications for the Operator in System Settings.",
  watch_address: "Choose a valid classic XRPL account. Up to 20 accounts can be watched.",
  outreach_file: "Choose a readable private contacts.csv under 2 MB.",
  outreach_history: "This draft or follow-up is already recorded or not due.",
  digest_permission: "Enable Calendar or Reminders access in System Settings.",
  memory_size: "Keep memory under 8,000 UTF-8 bytes.",
  stripe_not_connected: "Add a read-only Stripe key in Voice & accounts.",
  stripe_key_invalid: "That isn’t a valid restricted Stripe key (rk_live_… or rk_test_…).",
  stripe_key_secret: "That is a full secret key. Use a restricted key with Subscriptions set to Read.",
  stripe_key_scope: "The key can’t read subscriptions. Set Subscriptions to Read on the restricted key.",
  stripe_rate_limited: "Stripe is rate limiting requests. Try again in a minute.",
  stripe_unavailable: "Stripe did not answer.",
  coder_no_folder: "Open a project folder for the Coder first.",
  coder_path_denied: "That path is outside the project folder, or inside .git.",
  coder_not_found: "That file or folder doesn’t exist in the project.",
  coder_binary: "That is a binary file, not text.",
  coder_too_large: "That file is too large for the Coder to write in one go.",
  coder_bad_query: "That search pattern isn’t valid.",
  coder_bad_edit: "That edit is empty or changes nothing.",
  coder_bad_command: "That command is empty or too long.",
  coder_not_git: "This folder isn’t a git repository.",
  coder_declined: "You declined that step.",
  edit_no_match: "The text to replace wasn’t found in the file.",
  edit_ambiguous: "The text to replace appears more than once; include more surrounding lines.",
  operator_unavailable: "That is unavailable right now.",
};
export const errorText = (e: unknown) => ERRORS[(e as Error)?.message] ?? ERRORS.operator_unavailable;
