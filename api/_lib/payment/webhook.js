import { createHmac, randomUUID } from "node:crypto";

// Operator configuration only. A payment caller cannot choose a delivery destination.
export async function notifyVerification(
  data,
  env = process.env,
  fetcher = fetch,
  id = randomUUID(),
  type = "payment.verified",
) {
  if (!env.VERIFICATION_WEBHOOK_URL) return "disabled";
  const url = new URL(env.VERIFICATION_WEBHOOK_URL);
  const secret = env.VERIFICATION_WEBHOOK_SECRET;
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    !secret ||
    Buffer.byteLength(secret) < 32
  )
    throw Error("Invalid webhook configuration");
  const body = JSON.stringify({ id, type, data });
  for (let attempt = 0; attempt < 3; attempt++) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const mac = createHmac("sha256", secret)
      .update(timestamp + "." + body)
      .digest("hex");
    try {
      const response = await fetcher(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(2000),
        headers: {
          "content-type": "application/json",
          "x-noshashi-id": id,
          "x-noshashi-timestamp": timestamp,
          "x-noshashi-signature": "v1=" + mac,
        },
        body,
      });
      await response.body?.cancel();
      if (response.ok) return "delivered";
      if (
        response.status < 500 &&
        response.status !== 429 &&
        response.status !== 408
      )
        break;
    } catch {
      /* Retry transient network errors within the request deadline. */
    }
    if (attempt < 2)
      await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** attempt));
  }
  return "failed";
}
