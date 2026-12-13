import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createHttps } from "node:https";
import { loadApiAccess, requireScopedTransport, type AccessConfig } from "./api-access.ts";
import { configureMonitor, parseWatch, readConfig } from "./monitor-config.ts";
import { InvalidSubscription, SubscriptionConflict } from "./monitor-store.ts";
import { InvestigationConflict, InvestigationNotFound, InvalidInvestigation, parseCaseUpdate, parseInvestigation, uuidPattern } from "./recovery.ts";

type Config = {
  listen: { host: string; port: number };
  tls?: { cert: string; key: string };
  monitorConfig: string;
  scopedAccess: AccessConfig;
};

const watchRoute = new RegExp(`^/v1/protect/monitor/watches/(${uuidPattern})/(history|pause|resume)$`);
const watches = "/v1/protect/monitor/watches";
const cases = "/v1/protect/recovery/cases";
const caseRoute = new RegExp(`^${cases}/(${uuidPattern})(?:/(history|actions))?$`);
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
  if ((!access.capabilities.has("monitor:read") && !access.capabilities.has("recovery:read")) || !config.listen || typeof config.listen.host !== "string" || !config.listen.host ||
      !Number.isInteger(config.listen.port) || config.listen.port < 0 || config.listen.port > 65535 || typeof config.monitorConfig !== "string") {
    throw new Error("Valid monitor API listener, configuration path and monitoring or recovery credential required");
  }
  requireScopedTransport(config.listen, config.tls);
  const tls = config.tls && { cert: readFileSync(config.tls.cert), key: readFileSync(config.tls.key) };
  const { store, networkId } = configureMonitor(config.monitorConfig, access.institution);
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
    const operations = req.method === "GET" && path === "/v1/protect/monitor/operations";
    const queue = req.method === "GET" && path === "/v1/protect/monitor/queue";
    const dead = req.method === "GET" && path === "/v1/protect/monitor/dead-letters";
    const [, caseId, caseAction] = path.match(caseRoute) ?? [];
    const caseList = req.method === "GET" && path === cases;
    const caseRead = req.method === "GET" && caseId && caseAction !== "actions";
    const caseOpen = req.method === "POST" && path === cases;
    const caseUpdate = req.method === "POST" && caseId && caseAction === "actions";
    const recovery = caseList || caseRead || caseOpen || caseUpdate;
    if (!list && !add && !history && !pauseOrResume && !operations && !queue && !dead && !recovery) return send(404, { error: "Not found" });
    const scope = recovery ? (caseOpen || caseUpdate ? "recovery:write" : "recovery:read") : (add || pauseOrResume ? "monitor:write" : "monitor:read");
    const actor = access.authorize(req.headers.authorization, scope);
    if (actor.status !== 200) {
      if (actor.status === 429) res.setHeader("retry-after", String(actor.retryAfter));
      return send(actor.status, { error: "Request denied" });
    }
    try {
      if (caseList) return send(200, { cases: store.recoveries() });
      if (caseRead) {
        if (caseAction === "history") {
          const revisions = store.recoveryHistory(caseId);
          return revisions.length ? send(200, { revisions }) : send(404, { error: "Recovery case unavailable" });
        }
        const snapshot = store.recovery(caseId);
        return snapshot ? send(200, snapshot) : send(404, { error: "Recovery case unavailable" });
      }
      if (list) return send(200, { watches: store.list(Date.now()) });
      if (operations) return send(200, store.operations(Date.now()));
      if (queue) return send(200, { deliveries: store.queueStatus() });
      if (dead) return send(200, { deadLetters: store.deadLetters() });
      if (history && id) return store.has(id) ? send(200, { events: store.history(id) }) : send(404, { error: "Watch not found" });
      if (pauseOrResume && id) return store.setPaused(id, operation === "pause", Date.now())
        ? send(200, { id, state: operation === "pause" ? "paused" : "active" }) : send(404, { error: "Active watch not found" });
      const key = req.headers["idempotency-key"];
      if (typeof key !== "string" || !/^[A-Za-z0-9._-]{16,128}$/.test(key)) return send(400, { error: "A valid Idempotency-Key is required" });
      let body: unknown;
      try { body = await jsonBody(req); }
      catch { res.setHeader("connection", "close"); return send(400, { error: "Invalid JSON request" }); }
      const now = Date.now();
      const request = { credentialId: actor.id, key };
      if (caseOpen) return send(200, store.openRecovery(parseInvestigation(body), now, request));
      if (caseUpdate) return send(200, store.updateRecovery(caseId, parseCaseUpdate(body), now, request));
      let watch: ReturnType<typeof parseWatch>;
      try { watch = parseWatch(body, networkId); }
      catch { return send(400, { error: "Invalid watch request" }); }
      return send(200, { id: store.add(watch.payment, watch.intervalMs, now + watch.lifetimeMs, watch.notify, now, request) });
    } catch (error) {
      if (error instanceof SubscriptionConflict || error instanceof InvestigationConflict) return send(409, { error: error.message });
      if (error instanceof InvalidSubscription || error instanceof InvalidInvestigation) return send(400, { error: error.message });
      if (error instanceof InvestigationNotFound) return send(404, { error: error.message });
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
