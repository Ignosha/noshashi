import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { notifyVerification } from "../../api/_lib/payment/webhook.js";
import { parse } from "../../api/_lib/payment/verify.js";
import { review } from "./review.mjs";

// One private database and destination per tenant. Never accept a database path or URL over HTTP.
export function openWatch(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=3000; PRAGMA secure_delete=ON; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS watches(id TEXT PRIMARY KEY,intent TEXT NOT NULL,state TEXT,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS queue(id TEXT PRIMARY KEY,watch TEXT REFERENCES watches(id) ON DELETE CASCADE,payload TEXT NOT NULL,tries INTEGER DEFAULT 0,due INTEGER,created INTEGER);`);
  function add(body, now = Date.now()) {
    const id = randomUUID();
    db.prepare("INSERT INTO watches(id,intent,expires) VALUES(?,?,?)").run(
      id,
      JSON.stringify(parse(body)),
      now + 30 * 86400000,
    );
    return id;
  }
  const remove = (id) => db.prepare("DELETE FROM watches WHERE id=?").run(id);
  function record(id, report, now) {
    const codes = [
      ...new Set([
        ...report.verification.reasons.map((x) => x.code),
        ...report.findings.map((x) => x.code),
      ]),
    ].sort();
    const state = JSON.stringify([report.verification.verdict, codes]);
    db.exec("BEGIN IMMEDIATE");
    try {
      const row = db
        .prepare("SELECT state FROM watches WHERE id=? AND expires>?")
        .get(id, now);
      if (row && row.state !== state) {
        db.prepare("UPDATE watches SET state=? WHERE id=?").run(state, id);
        const payload = {
          watch: id,
          verdict: report.verification.verdict,
          reviewRequired: report.reviewRequired,
          codes,
          digest: report.digest,
        };
        db.prepare(
          "INSERT INTO queue(id,watch,payload,due,created) VALUES(?,?,?,?,?)",
        ).run(randomUUID(), id, JSON.stringify(payload), now, now);
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  async function run(
    env,
    { now = Date.now, assess = review, send = notifyVerification } = {},
  ) {
    db.prepare("DELETE FROM watches WHERE expires<=?").run(now());
    db.prepare("DELETE FROM queue WHERE created<?").run(now() - 7 * 86400000);
    let failed = 0;
    for (const row of db.prepare("SELECT * FROM watches").all()) {
      try {
        record(row.id, await assess(JSON.parse(row.intent), env), now());
      } catch {
        failed++;
      }
    }
    if (env.WATCH_WEBHOOK_URL) {
      const delivery = {
        VERIFICATION_WEBHOOK_URL: env.WATCH_WEBHOOK_URL,
        VERIFICATION_WEBHOOK_SECRET: env.WATCH_WEBHOOK_SECRET,
      };
      for (let n = 0; n < 100; n++) {
        const q = db
          .prepare(
            "UPDATE queue SET due=? WHERE id=(SELECT id FROM queue WHERE due<=? AND tries<8 ORDER BY due,id LIMIT 1) RETURNING *",
          )
          .get(now() + 60000, now());
        if (!q) break;
        let ok = false;
        try {
          ok =
            (await send(
              JSON.parse(q.payload),
              delivery,
              fetch,
              q.id,
              "watch.changed",
            )) === "delivered";
        } catch {}
        if (ok) db.prepare("DELETE FROM queue WHERE id=?").run(q.id);
        else
          db.prepare("UPDATE queue SET tries=tries+1,due=? WHERE id=?").run(
            now() + 60000 * 2 ** q.tries,
            q.id,
          );
      }
    }
    return {
      failed,
      ...db
        .prepare(
          "SELECT COUNT(*) AS pending,COUNT(CASE WHEN tries>=8 THEN 1 END) AS dead FROM queue",
        )
        .get(),
    };
  }
  function requeue(id, now = Date.now()) {
    return db
      .prepare("UPDATE queue SET tries=0,due=? WHERE watch=? AND tries>=8")
      .run(now, id).changes;
  }
  function status() {
    return db
      .prepare(
        "SELECT w.id,w.state,w.expires,count(q.id) AS pending,max(q.tries) AS tries FROM watches w LEFT JOIN queue q ON q.watch=w.id GROUP BY w.id",
      )
      .all();
  }
  return { add, remove, run, status, requeue, close: () => db.close() };
}
