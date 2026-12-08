import { timingSafeEqual } from "node:crypto";
import { take } from "./rate-limit.js";

// Vercel packages this handler as CommonJS. Keep the browser's shared ESM
// catalog out of the cold-start require graph, including for ordinary chat.
const loadContract = () => import("../../site/assets/noshx-cloud.mjs");

const ORIGINS = new Set(["https://www.noshashi.app", "https://noshashi.app",
  "tauri://localhost", "https://tauri.localhost", "http://tauri.localhost", "null"]);
const TOKEN = /^[A-Za-z0-9_-]{32,128}$/;
export function config(env) {
  if (env.NOSHX_CLOUD_ENABLED !== "true" || !TOKEN.test(env.NOSHX_PREVIEW_TOKEN ?? "") ||
      !env.NOSHX_CLOUD_MODEL || !env.NOSHX_CLOUD_KEY || !env.NOSHX_CLOUD_REGION) return null;
  try {
    const endpoint = new URL(env.NOSHX_CLOUD_ENDPOINT);
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password ||
        endpoint.search || endpoint.hash) return null;
    return { endpoint: endpoint.href, token: env.NOSHX_PREVIEW_TOKEN,
      model: env.NOSHX_CLOUD_MODEL, key: env.NOSHX_CLOUD_KEY };
  } catch { return null; }
}
function authorized(header, expected) {
  const presented = typeof header === "string" ? header.replace(/^Bearer /, "") : "";
  return header === "Bearer " + presented && TOKEN.test(presented) &&
    presented.length === expected.length &&
    timingSafeEqual(Buffer.from(presented), Buffer.from(expected));
}
export async function selectExplanation(input, settings, send = fetch) {
  try {
    const { cases, validCloudInput } = await loadContract();
    if (!validCloudInput(input)) return null;
    const options = cases[input.caseCode];
    const response = await send(settings.endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { Authorization: "Bearer " + settings.key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: settings.model, max_tokens: 8, temperature: 0, stream: false,
        messages: [{ role: "system", content: "Select the better approved explanation. Reply with only 1 or 2. Do not write any explanation." },
          { role: "user", content: "Audience: " + input.audience + "\n1. " + options[0] + "\n2. " + options[1] }] }),
    });
    if (!response.ok) return null;
    const body = await response.json();
    const choice = body?.choices?.[0]?.message?.content?.trim();
    if (choice !== "1" && choice !== "2") return null;
    return options[Number(choice) - 1];
  } catch { return null; }
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");
  const origin = req.headers.origin;
  if (origin && !ORIGINS.has(origin) && origin !== "https://" + process.env.VERCEL_URL) return res.status(403).json({ error: "unavailable" });
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "POST");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    return res.status(204).end();
  }
  if (req.method !== "POST") return res.status(405).json({ error: "unavailable" });
  const settings = config(process.env);
  if (!settings) return res.status(503).json({ error: "unavailable" });
  if (!authorized(req.headers.authorization, settings.token)) return res.status(401).json({ error: "unavailable" });
  try {
    const { validCloudInput } = await loadContract();
    if (!validCloudInput(req.body)) return res.status(400).json({ error: "invalid case" });
  } catch { return res.status(503).json({ error: "unavailable" }); }
  // A small per-instance ceiling for the private preview. Provisioner must
  // separately cap global invocations/spend at the model host before enabling.
  if (!take("noshx-cloud-preview", { limit: 8 }).ok) return res.status(429).json({ error: "unavailable" });
  const started = performance.now();
  const text = await selectExplanation(req.body, settings);
  if (!text) return res.status(503).json({ error: "unavailable" });
  return res.status(200).json({ mode: "hosted", text, serverMs: Math.round(performance.now() - started) });
}
