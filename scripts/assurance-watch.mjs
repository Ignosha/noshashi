import { openWatch } from "../packages/assurance/watch.mjs";
import { readFile } from "node:fs/promises";
process.umask(0o077);
const env = process.env;
if (!env.WATCH_DATABASE || !env.ASSURANCE_LIST_DIR)
  throw Error("Configure WATCH_DATABASE and ASSURANCE_LIST_DIR");
const worker = openWatch(env.WATCH_DATABASE);
try {
  const op = process.argv[2];
  if (op === "add")
    console.log(worker.add(JSON.parse(await readFile("/dev/stdin", "utf8"))));
  else if (op === "remove") console.log(worker.remove(process.argv[3]).changes);
  else if (op === "requeue") console.log(worker.requeue(process.argv[3]));
  else if (op === "status") console.log(worker.status());
  else if (op === "run") {
    const status = await worker.run(env);
    console.log(status);
    if (status.failed || status.dead) process.exitCode = 1;
  } else throw Error("Expected add, remove, requeue, status or run");
} finally {
  worker.close();
}
