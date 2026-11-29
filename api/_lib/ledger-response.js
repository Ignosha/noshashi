import { receiptFor } from "./asset-risk-receipt.js";
import { clientKey, take } from "./rate-limit.js";

export function begin(req, res, route) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.status(405).json({ error: "Use GET." });
    return false;
  }
  const limit = take(`${route}:${clientKey(req)}`, { limit: 20 });
  if (limit.ok) return true;
  res.setHeader("Retry-After", String(limit.retryAfter));
  res.status(429).json({ error: "Rate limit reached. Try again shortly." });
  return false;
}

export async function reply(res, report) {
  return res.status(200).json({
    ...report,
    receipt: { algorithm: "SHA-256", digest: await receiptFor(report) },
  });
}
