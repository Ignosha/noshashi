import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createHttps } from "node:https";
import { loadApiAccess, requireScopedTransport, type AccessConfig } from "./api-access.ts";
import { configureMonitor, parseWatch, readConfig } from "./monitor-config.ts";
import { InvalidSubscription, SubscriptionConflict } from "./monitor-store.ts";

type Config = {
  listen: { host: string; port: number };
  tls?: { cert: string; key: string };
  monitorConfig: string;
  scopedAccess: AccessConfig;
};

const idPattern = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}";
const watchRoute = new RegExp(`^/v1/protect/monitor/watches/(${idPattern})/(history|pause|resume)$`);
const watches = "/v1/protect/monitor/watches";
const maxBodyBytes = 16_384;

async function jsonBody(req: IncomingMessage): Promise<unknown> {
  if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") throw new Error("JSON required");
  const chunks: Buffer[] = [];
  let consumed = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    consumed += chunk.length;
    if (consumed > maxBodyBytes) throw new Error("Body exceeds limit");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function startMonitorApi(configPath: string) {
  const config = readConfig(configPath) as Config;
  const access = loadApiAccess(config?.scopedAccess);
  if (!access.capabilities.has("monitor:read") || !config.listen || typeof config.listen.host !== "string" || !config.listen.host ||
      !Number.isInteger(config.listen.port) || config.listen.port < 0 || config.listen.port > 65535 || typeof config.monitorConfig !== "string") {
    throw new Error("Valid monitor API listener, configuration path and monitoring credential required");
  }
  requireScopedTransport(config.listen, config.tls);
  const tls = config.tls && { cert: readFileSync(config.tls.cert), key: readFileSync(config.tls.key) };
  const { store } = configureMonitor(config.monitorConfig, access.institution);
  async function dispatch(req: IncomingMessage, res: ServerResponse) {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(body));
    };
    const path = req.url ?? "";
    if (path === "/healthz" && req.method === "GET") return send(200, { status: "ok" });
    const match = path.match(watchRoute);
    const operation = match?.[2];
    const id = match?.[1];
    const list = path === watches && req.method === "GET";
    const add = path === watches && req.method === "POST";
    const history = operation === "history" && req.method === "GET";
    const pauseOrResume = (operation === "pause" || operation === "resume") && req.method === "POST";
    const queue = req.method === "GET" && path === "/v1/protect/monitor/queue";
    const dead = req.method === "GET" && path === "/v1/protect/monitor/dead-letters";
    if (!list && !add && !history && !pauseOrResume && !queue && !dead) return send(404, { error: "Not found" });
    const write = add || pauseOrResume;
    const actor = access.authorize(req.headers.authorization, write ? "monitor:write" : "monitor:read");
    if (actor.status !== 200) {
      if (actor.status === 429) res.setHeader("retry-after", String(actor.retryAfter));
      return send(actor.status, { error: "Request denied" });
    }
    try {
      if (list) return send(200, { watches: store.list(Date.now()) });
      if (queue) return send(200, { deliveries: store.queueStatus() });
      if (dead) return send(200, { deadLetters: store.deadLetters() });
      if (history && id) return store.has(id) ? send(200, { events: store.history(id) }) : send(404, { error: "Watch not found" });
      if (pauseOrResume && id) return store.setPaused(id, operation === "pause", Date.now())
        ? send(200, { id, state: operation === "pause" ? "paused" : "active" }) : send(404, { error: "Active watch not found" });
      const key = req.headers["idempotency-key"];
      if (typeof key !== "string" || !/^[A-Za-z0-9._-]{16,128}$/.test(key)) return send(400, { error: "A valid Idempotency-Key is required" });
      let watch: ReturnType<typeof parseWatch>;
      try { watch = parseWatch(await jsonBody(req)); }
      catch { res.setHeader("connection", "close"); return send(400, { error: "Invalid watch request" }); }
      const now = Date.now();
      return send(200, { id: store.add(watch.payment, watch.intervalMs, now + watch.lifetimeMs, watch.notify, now, { credentialId: actor.id, key }) });
    } catch (error) {
      if (error instanceof SubscriptionConflict) return send(409, { error: error.message });
      if (error instanceof InvalidSubscription) return send(400, { error: error.message });
      return send(503, { error: "Monitoring data unavailable" });
    }
  }
  const server = tls ? createHttps({ ...tls, minVersion: "TLSv1.3" }, dispatch) : createServer(dispatch);
  server.headersTimeout = 5_000;
  server.requestTimeout = 10_000;
  server.once("close", () => store.close());
  return server.listen(config.listen.port, config.listen.host);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!process.argv[2]) throw new Error("Usage: node tools/presign-guard/monitor-api.ts CONFIG");
  startMonitorApi(process.argv[2]);
}
