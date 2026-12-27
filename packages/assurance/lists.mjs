import { SaxesParser } from "saxes";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { check } from "../../api/_lib/payment/common.js";
import { isValidClassicAddress } from "../../api/_lib/classic-address.js";
import { isStellarAccountId } from "../../api/_lib/stellar.js";
import { isAddress } from "@solana/addresses";
const feeds = {
  uk: [
    "https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml",
    "Designations",
    ["Designation"],
    "UniqueID",
    1000,
  ],
  eu: [
    "https://webgate.ec.europa.eu/fsd/fsf/public/files/xmlFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw",
    "export",
    ["sanctionEntity"],
    "euReferenceNumber",
    1000,
  ],
  un: [
    "https://scsanctions.un.org/resources/xml/en/name/consolidated.xml",
    "CONSOLIDATED_LIST",
    ["INDIVIDUAL", "ENTITY"],
    "DATAID",
    500,
  ],
};
export const normalize = (a) =>
  /^0x[0-9a-f]{40}$/i.test(a) ? a.toLowerCase() : a;
// Free-text references are leads for human review only. Never infer ownership.
function candidates(record) {
  const tokens =
    record.match(
      /\b(?:0x[0-9a-fA-F]{40}|G[A-Z2-7]{55}|[1-9A-HJ-NP-Za-km-z]{25,44})\b/g,
    ) ?? [];
  return [
    ...new Set(
      tokens
        .filter(
          (a) =>
            /^0x/.test(a) ||
            isValidClassicAddress(a) ||
            isStellarAccountId(a) ||
            (/(?:wallet|digital currency|solana|\bsol\b)/i.test(record) &&
              isAddress(a)),
        )
        .map(normalize),
    ),
  ];
}
export async function parseFeed(name, stream, now) {
  const [source, root, records, id, min] = feeds[name];
  const xml = new SaxesParser(),
    decoder = new TextDecoder("utf8", { fatal: true }),
    hash = createHash("sha256"),
    seen = new Set(),
    hits = [];
  let depth = 0,
    version,
    row,
    size = 0,
    field = "";
  xml.on("doctype", () => {
    throw Error("DTD rejected");
  });
  xml.on("opentag", (tag) => {
    if (++depth === 1) {
      check(tag.name === root);
      version = tag.attributes.generationDate ?? tag.attributes.dateGenerated;
    }
    check(depth <= 48);
    field = "";
    if (records.includes(tag.name)) {
      check(!row);
      row = { depth, ref: tag.attributes[id], parts: [] };
    }
    if (row) row.parts.push(...Object.values(tag.attributes));
  });
  function text(v) {
    field += v;
    check(field.length <= 500000);
  }
  xml.on("text", text);
  xml.on("cdata", text);
  xml.on("closetag", (tag) => {
    const v = field.trim();
    if (tag.name === "DateGenerated" && depth === 2)
      version = v.split("/").reverse().join("-");
    if (row) {
      if (tag.name === id) row.ref = v;
      if (v) row.parts.push(v);
      if (row.depth === depth) {
        check(row.ref && !seen.has(row.ref));
        seen.add(row.ref);
        for (const address of candidates(row.parts.join(" ")))
          hits.push({ address, ref: row.ref });
        row = null;
      }
    }
    depth--;
    field = "";
  });
  for await (const bytes of stream) {
    size += bytes.length;
    check(size <= 80 * 1024 * 1024);
    hash.update(bytes);
    xml.write(decoder.decode(bytes, { stream: true }));
  }
  xml.write(decoder.decode()).close();
  const published = Date.parse(version);
  check(
    seen.size >= min &&
      published <= now + 300000 &&
      now - published <= 30 * 86400000,
  );
  return {
    name,
    source,
    published,
    checked: now,
    digest: hash.digest("hex"),
    count: seen.size,
    hits,
  };
}
export async function refresh(dir, fetcher = fetch) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const results = {};
  for (const [name, [url]] of Object.entries(feeds)) {
    try {
      const res = await fetcher(url, {
        signal: AbortSignal.timeout(90000),
        redirect: "error",
        cache: "no-store",
      });
      check(res.status === 200);
      const data = await parseFeed(name, res.body, Date.now());
      const file = dir + "/" + name + ".json";
      let old;
      try {
        old = JSON.parse(await readFile(file, "utf8"));
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
      check(!old || data.published >= old.published);
      const snapshot = name + "-" + data.digest + ".json";
      const body = JSON.stringify({
        name,
        digest: data.digest,
        published: data.published,
        count: data.count,
        hits: data.hits,
      });
      const checksum = createHash("sha256").update(body).digest("hex");
      const snapshotPath = dir + "/" + snapshot;
      try {
        await writeFile(snapshotPath, body, { flag: "wx", mode: 0o600 });
      } catch (e) {
        if (
          e.code !== "EEXIST" ||
          (await readFile(snapshotPath, "utf8")) !== body
        )
          throw e;
      }
      const tmp = file + "." + randomUUID();
      await writeFile(
        tmp,
        JSON.stringify({ ...data, hits: undefined, checksum }),
        { flag: "wx", mode: 0o600 },
      );
      await rename(tmp, file);
      results[name] = {
        count: data.count,
        matches: data.hits.length,
        digest: data.digest,
      };
    } catch (e) {
      results[name] = { unavailable: true };
    }
  }
  return results;
}
export async function loadFeeds(dir, now) {
  const results = [];
  for (const [name, [source, , , , min]] of Object.entries(feeds)) {
    try {
      const data = JSON.parse(
        await readFile(dir + "/" + name + ".json", "utf8"),
      );
      check(/^[a-f0-9]{64}$/.test(data.digest));
      const body = await readFile(
        dir + "/" + name + "-" + data.digest + ".json",
        "utf8",
      );
      check(createHash("sha256").update(body).digest("hex") === data.checksum);
      const snapshot = JSON.parse(body);
      check(
        snapshot.digest === data.digest &&
          snapshot.published === data.published &&
          snapshot.count === data.count,
      );
      data.hits = snapshot.hits;
      check(
        data.name === name &&
          source === data.source &&
          data.count >= min &&
          Array.isArray(data.hits) &&
          /^[a-f0-9]{64}$/.test(data.digest) &&
          data.published <= data.checked &&
          now - data.published < 30 * 86400000 &&
          data.checked <= now &&
          now - data.checked < 86400000,
      );
      results.push(data);
    } catch {
      results.push({ name, unavailable: true });
    }
  }
  return results;
}
