import { receiptFor } from "../../api/_lib/asset-risk-receipt.js";
import { verify, parse } from "../../api/_lib/payment/verify.js";
import { screenOfac } from "../../api/_lib/payment/ofac.js";
import { check, D } from "../../api/_lib/payment/common.js";
import { loadFeeds, normalize } from "./lists.mjs";
import { history } from "./history.mjs";

// Review only. A path through a common exchange does not prove shared control.
export function analyze(
  subject,
  paths,
  listed,
  { minAmount = "0", fanOut = 10 } = {},
) {
  check(
    typeof minAmount === "string" &&
      /^\d{1,38}(\.\d{1,18})?$/.test(minAmount) &&
      Number.isSafeInteger(fanOut) &&
      fanOut >= 2,
  );
  const findings = [],
    outgoing = new Set(),
    root = normalize(subject);
  const large = (e) => new D(e.amount).gt(0) && new D(e.amount).gte(minAmount);
  const first = paths.find((p) => p.address === root);
  if (!first) return [{ code: "HISTORY_UNAVAILABLE" }];
  if (paths.some((p) => p.partial)) findings.push({ code: "PARTIAL_HISTORY" });
  for (const e of first.events.filter(large)) {
    const sending = e.src === root,
      peer = sending ? e.dst : e.src;
    if (sending) outgoing.add(peer);
    if (listed.has(peer))
      findings.push({
        code: sending ? "OUTBOUND_EXPOSURE" : "INBOUND_EXPOSURE",
        ids: [e.id],
      });
    const other = paths.find((p) => p.address === peer);
    if (!other) continue;
    for (const f of other.events.filter(large)) {
      const link = sending
        ? f.src === peer && f.block > e.block && listed.has(f.dst)
        : f.dst === peer && f.block < e.block && listed.has(f.src);
      if (link && e.chain === f.chain && e.asset === f.asset && e.id !== f.id)
        findings.push({
          code: sending ? "OUTBOUND_TWO_HOP" : "INBOUND_TWO_HOP",
          ids: sending ? [e.id, f.id] : [f.id, e.id],
        });
    }
  }
  if (outgoing.size >= fanOut)
    findings.push({ code: "HIGH_FAN_OUT", count: outgoing.size });
  return findings;
}

export async function review(
  body,
  env,
  { fetcher = fetch, now = Date.now, read = history, rules = {} } = {},
) {
  const intent = parse(body);
  const verification = await verify(intent, { env, fetcher, now });
  const lists = await loadFeeds(env.ASSURANCE_LIST_DIR, now());
  const index = new Map();
  for (const list of lists)
    for (const hit of list.hits ?? []) {
      const k = normalize(hit.address);
      if (!index.has(k)) index.set(k, []);
      index.get(k).push({ source: list.name, ref: hit.ref });
    }
  const direct = [
    intent.recipient,
    intent.sender,
    intent.asset.split(":").at(-1),
  ]
    .filter(Boolean)
    .flatMap((a) => index.get(normalize(a)) ?? []);
  const findings = [];
  if (direct.length) findings.push({ code: "LIST_REFERENCE", direct });
  if (lists.some((x) => x.unavailable))
    findings.push({ code: "LIST_UNAVAILABLE" });
  const paths = [];
  const lookup = async (address) => {
    try {
      paths.push(await read(intent, address, env, fetcher, now()));
    } catch {
      findings.push({ code: "HISTORY_UNAVAILABLE" });
    }
  };
  const root = normalize(intent.recipient);
  await lookup(root);
  const peers = [
    ...new Set(
      (paths[0]?.events ?? []).map((e) => (e.src === root ? e.dst : e.src)),
    ),
  ].sort();
  if (peers.length > 3) findings.push({ code: "PEER_LIMIT" });
  for (const peer of peers.slice(0, 3)) await lookup(peer);
  const evidence = {};
  for (const address of [
    ...new Set(paths.flatMap((p) => p.events.flatMap((e) => [e.src, e.dst]))),
  ].sort()) {
    try {
      const r = await screenOfac(
        {
          env,
          fetcher,
          intent: {
            ...intent,
            sender: undefined,
            asset: "",
            recipient: address,
          },
          readings: {},
        },
        now(),
      );
      evidence.ofac = r.digest;
      if (r.matches.length)
        index.set(address, [...(index.get(address) ?? []), ...r.matches]);
    } catch {
      findings.push({ code: "OFAC_UNAVAILABLE" });
      break;
    }
  }
  findings.push(...analyze(root, paths, index, rules));
  const sources = lists.map(({ hits, ...metadata }) => metadata);
  const version = "review-v1";
  const digest = await receiptFor({
    version,
    intent,
    rules,
    verification,
    paths,
    sources,
    evidence,
    findings,
    references: [...index].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  });
  return {
    version,
    digest,
    verification,
    findings,
    sources,
    reviewRequired: findings.length > 0 || verification.verdict !== "GO",
  };
}
