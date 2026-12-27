import { readFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
import { configureMonitor, parseWatch } from "./monitor-config.ts";
import { monitorTick } from "./monitor.ts";

async function main([config, command, argument, ...extra]: string[]) {
  const commands = ["add", "pause", "resume", "list", "history", "queue", "dead-letters", "tick", "run"];
  const needsArgument = ["add", "pause", "resume", "history"].includes(command);
  if (!config || !commands.includes(command) || needsArgument !== Boolean(argument) || extra.length) {
    throw new Error("Usage: node tools/presign-guard/monitor-cli.ts CONFIG {add JSON|pause ID|resume ID|list|history ID|queue|dead-letters|tick|run}");
  }
  const { store, worker, networkId } = configureMonitor(config);
  const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));
  const now = Date.now();
  try {
    switch (command) {
      case "add": {
        const watch = parseWatch(JSON.parse(readFileSync(argument, "utf8")), networkId);
        print({ id: store.add(watch.payment, watch.intervalMs, now + watch.lifetimeMs, watch.notify, now) });
        break;
      }
      case "pause":
      case "resume":
        if (!store.setPaused(argument, command === "pause", now)) throw new Error("Active subscription missing or expired");
        break;
      case "list": print(store.list(now)); break;
      case "history": print(store.history(argument)); break;
      case "queue": print(store.queueStatus()); break;
      case "dead-letters": print(store.deadLetters()); break;
      case "tick": print(await monitorTick(store, worker)); break;
      case "run": {
        const shutdown = new AbortController();
        const stop = () => shutdown.abort();
        process.once("SIGINT", stop);
        process.once("SIGTERM", stop);
        try {
          while (!shutdown.signal.aborted) {
            const stats = await monitorTick(store, worker, shutdown.signal);
            if (stats.changes || stats.attempted) print(stats);
            await setTimeout(1000, undefined, { signal: shutdown.signal });
          }
        } catch (error) {
          if (!(error instanceof Error && error.name === "AbortError" && shutdown.signal.aborted)) throw error;
        } finally {
          process.off("SIGINT", stop);
          process.off("SIGTERM", stop);
        }
        break;
      }
    }
  } finally { store.close(); }
}

main(process.argv.slice(2)).catch(error => {
  const message = error instanceof SyntaxError ? "Invalid monitor JSON" : error instanceof Error ? error.message : "Monitor failed";
  console.error(message);
  process.exitCode = 1;
});
