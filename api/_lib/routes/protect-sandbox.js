// This public preview serves fixed examples only. No Guard credentials, tenant data or RPC access.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const scenarios = new Set(["missing-tag", "disagreement", "inventory"]);
let samples;

export default function protectSandbox(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== "protect/rapid-response-v1") {
    return res.status(404).json({ error: "not_found" });
  }
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  if (typeof req.url !== "string" || req.url.length > 200 || req.headers?.["transfer-encoding"] ||
      Number(req.headers?.["content-length"] ?? 0) !== 0 || req.body) {
    return res.status(400).json({ error: "fixed_examples_only" });
  }
  let params;
  try { params = new URL(req.url, "https://example.invalid").searchParams; }
  catch { return res.status(400).json({ error: "invalid_request" }); }
  const scenario = params.get("scenario");
  if (!scenarios.has(scenario) || params.getAll("scenario").length !== 1 ||
      [...params.keys()].some(key => key !== "scenario" && key !== "tool") ||
      params.getAll("tool").length > 1 || (params.has("tool") && params.get("tool") !== "v1/protect/sandbox")) {
    return res.status(400).json({ error: "choose_one_scenario", scenarios: [...scenarios] });
  }
  try {
    samples ??= JSON.parse(readFileSync(join(process.cwd(), "site", "protect", "sandbox.json"), "utf8"));
    const sample = samples[scenario];
    if (sample?.environment !== "synthetic_sandbox" || sample.scenario !== scenario || sample.authorizationGranted !== false) {
      throw new Error("Invalid sandbox sample");
    }
    return res.status(200).json(sample);
  } catch {
    return res.status(503).json({ error: "example_unavailable", authorizationGranted: false });
  }
}
