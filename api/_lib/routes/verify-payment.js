import { notifyVerification } from "../payment/webhook.js";
import { stablecoinPlanFor, STABLECOIN_PLANS } from "../stablecoin-keys.js";
import { createHash } from "node:crypto";
import { take } from "../rate-limit.js";
import { verify, InputError } from "../payment/verify.js";
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });
  }
  const plan = stablecoinPlanFor(req);
  if (
    !plan ||
    plan === "free" ||
    !/^Bearer /i.test(req.headers.authorization)
  ) {
    res.setHeader("WWW-Authenticate", "Bearer");
    return res.status(401).json({ error: "UNAUTHORIZED" });
  }
  const id = createHash("sha256")
    .update(req.headers.authorization.slice(7).trim())
    .digest("hex");
  const limit = take("verify-payment:" + id, {
    limit: STABLECOIN_PLANS[plan].per_minute,
  });
  if (!limit.ok) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    return res.status(429).json({ error: "RATE_LIMITED" });
  }
  try {
    const result = await verify(req.body);
    const delivery = await notifyVerification(result).catch(() => "failed");
    if (delivery === "failed")
      console.error("NOSHASHI verification webhook delivery failed");
    res.setHeader("X-Noshashi-Webhook", delivery);
    return res.status(200).json(result);
  } catch (e) {
    return e instanceof InputError
      ? res.status(400).json({ error: "INVALID_REQUEST" })
      : res.status(500).json({ error: "INTERNAL_ERROR" });
  }
}
