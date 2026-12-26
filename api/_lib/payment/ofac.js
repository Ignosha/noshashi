// Public list download is independent of payment inputs. Never send an address to Treasury.
import { createHash } from "node:crypto";
import { SaxesParser } from "saxes";
import { check } from "./common.js";
import { networks } from "./modern.js";

export const source =
  "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/sdn.xml";
const published =
  "https://wc2h-sls-prod-public-published.s3.us-gov-west-1.amazonaws.com";
const labels = {
  ethereum: "ETH",
  arbitrum: "ARB",
  polygon: "MATIC",
  base: "BASE",
  xrpl: "XRP",
  stellar: "XLM",
  solana: "SOL",
};
const day = 86400000;
const key = (value) =>
  /^0x[0-9a-f]{40}$/i.test(value) ? value.toLowerCase() : value;

export async function parseList(stream, now) {
  const parser = new SaxesParser();
  const hash = createHash("sha256"),
    decoder = new TextDecoder("utf8", { fatal: true });
  const index = new Map(),
    stack = [],
    ids = new Set();
  let count,
    date,
    entry,
    id,
    value = "",
    size = 0;
  parser.on("doctype", () => {
    throw Error("Unexpected DTD");
  });
  parser.on("opentag", ({ name }) => {
    stack.push(name);
    check(stack.length < 32 && stack[0] === "sdnList");
    value = "";
    if (stack.join("/") === "sdnList/sdnEntry") entry = { addresses: [] };
    if (stack.join("/") === "sdnList/sdnEntry/idList/id") id = {};
  });
  const append = (s) => {
    value += s;
    check(value.length < 100000);
  };
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", () => {
    const path = stack.join("/");
    const v = value.trim();
    switch (path) {
      case "sdnList/publshInformation/Record_Count":
        check(count === undefined && /^\d+$/.test(v));
        count = Number(v);
        break;
      case "sdnList/publshInformation/Publish_Date":
        check(!date);
        date = v;
        break;
      case "sdnList/sdnEntry/uid":
        check(!entry.uid && /^\d+$/.test(v));
        entry.uid = v;
        break;
      case "sdnList/sdnEntry/idList/id/idType":
        id.type = v;
        break;
      case "sdnList/sdnEntry/idList/id/idNumber":
        id.address = v;
        break;
      case "sdnList/sdnEntry/idList/id":
        if (id.type?.startsWith("Digital Currency Address")) {
          const label = /^Digital Currency Address - ([A-Z0-9]+)$/.exec(
            id.type,
          )?.[1];
          check(label && id.address && id.address.length <= 256);
          entry.addresses.push({ label, address: id.address });
        }
        break;
      case "sdnList/sdnEntry":
        check(entry.uid && !ids.has(entry.uid));
        ids.add(entry.uid);
        for (const { address, label } of entry.addresses) {
          const normalized = key(address);
          if (!index.has(normalized)) index.set(normalized, []);
          index.get(normalized).push({ uid: entry.uid, label });
        }
    }
    stack.pop();
    value = "";
  });
  for await (const chunk of stream) {
    size += chunk.byteLength;
    check(size <= 64 * 1024 * 1024);
    hash.update(chunk);
    parser.write(decoder.decode(chunk, { stream: true }));
  }
  parser.write(decoder.decode()).close();
  check(count === ids.size && count >= 10000 && index.size >= 500);
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date);
  check(parts);
  const version = parts[3] + "-" + parts[1] + "-" + parts[2];
  const time = Date.parse(version + "T00:00:00Z");
  check(
    new Date(time).toISOString().startsWith(version) &&
      time <= now &&
      now - time < 14 * day,
  );
  return {
    index,
    version,
    count,
    digest: hash.digest("hex"),
    expires: Math.min(now + 3600000, time + 14 * day),
  };
}

async function download(fetcher, now) {
  const options = {
    signal: AbortSignal.timeout(12000),
    redirect: "manual",
    cache: "no-store",
  };
  let response = await fetcher(source, options);
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.get("location");
    await response.body?.cancel();
    const url = new URL(location);
    check(
      url.origin === published &&
        url.pathname.startsWith("/Published/") &&
        !url.username &&
        !url.password,
    );
    response = await fetcher(url.href, options);
  }
  check(response.status === 200 && response.body);
  const date = Date.parse(response.headers.get("date"));
  check(Math.abs(date - now) <= 300000);
  return parseList(response.body, now);
}

// One refresh per warm process, shared by concurrent reads. Never reuse expired data.
export function listCache() {
  let active,
    pending,
    retryAfter = 0;
  return async (fetcher, now) => {
    if (active && now < active.expires) return active;
    if (pending) return pending;
    check(now >= retryAfter);
    retryAfter = now + 60000;
    pending = download(fetcher, now)
      .then((next) => {
        check(!active || active.version <= next.version);
        active = next;
        return next;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  };
}
const current = listCache();

export function matchList(list, intent) {
  const { sender, recipient, asset, chain } = intent;
  const token = asset.includes(":") ? asset.split(":")[1] : asset;
  const matches = [];
  for (const [role, address] of Object.entries({
    recipient,
    sender,
    asset: token,
  })) {
    if (!address) continue;
    for (const record of list.index.get(key(address)) ?? []) {
      matches.push({
        role,
        ...record,
        sameNetwork: record.label === labels[chain],
      });
    }
  }
  const status = matches.some((x) => x.sameNetwork)
    ? "ofac_match"
    : matches.length
      ? "ofac_ambiguous"
      : "ofac_limited";
  return {
    source,
    version: list.version,
    count: list.count,
    digest: list.digest,
    matches,
    status,
  };
}
// Listed addresses that could match a party on this chain. EVM networks share
// one address format, so any listed EVM address is comparable.
function comparable(list, chain) {
  let n = 0;
  for (const [address, records] of list.index)
    if (
      Object.hasOwn(networks, chain)
        ? address.startsWith("0x")
        : records.some((r) => r.label === labels[chain])
    )
      n++;
  return n;
}
// Operator opt-in: accept "no exact match" as a pass. It never softens a match,
// and a chain with nothing on the list to compare against still holds.
export function acceptLimited(list, chain, result) {
  const n = comparable(list, chain);
  return result.status === "ofac_limited" && n > 0
    ? { ...result, status: "ofac_accepted", comparable: n }
    : result;
}
export async function screenOfac(adapter, now) {
  const { env, fetcher, intent } = adapter;
  const list = await current(fetcher, now);
  const result = matchList(list, intent);
  return (adapter.readings.screening =
    env.NOSHASHI_OFAC_ACCEPT_NO_MATCH === "1"
      ? acceptLimited(list, intent.chain, result)
      : result);
}
