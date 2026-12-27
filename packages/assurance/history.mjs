import { createAdapter, chains } from "../../api/_lib/payment/adapters.js";
import { receiptFor } from "../../api/_lib/asset-risk-receipt.js";
import { parse } from "../../api/_lib/payment/verify.js";
import { check, D } from "../../api/_lib/payment/common.js";
import { getAddressEncoder, getProgramDerivedAddress } from "@solana/addresses";
import { normalize } from "./lists.mjs";
const topic =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const LIMIT = 50;
// Bound each lookup to a ledger window and cap the number of events. Missing history never clears a wallet.
export async function history(
  input,
  address,
  env,
  fetcher = fetch,
  now = Date.now(),
) {
  const intent = parse({ ...input, recipient: address });
  const { asset, chain } = intent;
  const a = createAdapter(intent, env, fetcher);
  const context = await a.start();
  const age = now - Date.parse(context.timestamp_utc);
  check(age >= -5000 && age <= chains[chain].maxAge);
  const tip = a.index,
    from = Math.max(1, tip - 999),
    events = new Map();
  let partial = false;
  function add(id, block, src, dst, amount) {
    if (block > tip || block < from) return;
    check(
      Number.isSafeInteger(block) &&
        typeof id === "string" &&
        id.length > 0 &&
        typeof src === "string" &&
        typeof dst === "string",
    );
    const n = new D(amount);
    check(n.isFinite() && n.gte(0));
    if (n.isZero() || normalize(src) === normalize(dst)) return;
    const e = {
      chain,
      asset,
      id,
      block,
      src: normalize(src),
      dst: normalize(dst),
      amount: n.toFixed(),
    };
    check([e.src, e.dst].includes(normalize(address)));
    if (events.has(id))
      check(JSON.stringify(events.get(id)) === JSON.stringify(e));
    events.set(id, e);
  }
  if (chain === "xrpl") {
    let marker;
    for (let page = 0; page < 3; page++) {
      const r = await a.rpc("transactions" + page, "account_tx", [
        {
          account: address,
          ledger_index_min: from,
          ledger_index_max: tip,
          limit: LIMIT,
          forward: false,
          binary: false,
          ...(marker ? { marker } : {}),
        },
      ]);
      check(r.account === address && r.validated === true);
      partial ||= r.ledger_index_min !== from || r.ledger_index_max !== tip;
      for (const x of r.transactions) {
        const tx = x.tx_json ?? x.tx,
          delivered = x.meta?.delivered_amount;
        if (
          tx.TransactionType !== "Payment" ||
          x.meta?.TransactionResult !== "tesSUCCESS"
        )
          continue;
        if (tx.Paths || tx.SendMax) {
          partial = true;
          continue;
        }
        if (!x.validated || !delivered || delivered === "unavailable") {
          partial = true;
          continue;
        }
        if (delivered.currency + ":" + delivered.issuer === asset)
          add(
            x.hash ?? tx.hash,
            x.ledger_index ?? tx.ledger_index,
            tx.Account,
            tx.Destination,
            delivered.value,
          );
      }
      marker = r.marker;
      if (!marker) break;
    }
    if (marker) partial = true;
  } else if (chain === "stellar") {
    let cursor = "";
    for (let page = 0; page < 3; page++) {
      const rows = (
        await a.get(
          "payments" + page,
          "/accounts/" +
            address +
            "/payments?order=desc&limit=" +
            LIMIT +
            cursor,
        )
      )._embedded.records;
      for (const x of rows) {
        if (
          !x.transaction_successful ||
          x.asset_code + ":" + x.asset_issuer !== asset
        )
          continue;
        if (x.type !== "payment") {
          partial = true;
          continue;
        }
        add(x.id, Number(BigInt(x.id) >> 32n), x.from, x.to, x.amount);
      }
      if (rows.length < LIMIT || Number(BigInt(rows.at(-1).id) >> 32n) < from)
        break;
      check(/^\d+$/.test(rows.at(-1).paging_token));
      cursor = "&cursor=" + rows.at(-1).paging_token;
      if (page === 2) partial = true;
    }
  } else if (chain === "solana") {
    const mint = await a.mint(asset);
    const encoder = getAddressEncoder();
    const [ata] = await getProgramDerivedAddress({
      programAddress: "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
      seeds: [address, mint.program, asset].map((v) => encoder.encode(v)),
    });
    const signatures = await a.rpc("signatures", "getSignaturesForAddress", [
      ata,
      { limit: 8, commitment: "finalized" },
    ]);
    partial = true; // Only parsed ATA transfers with observable token account owners.
    for (const { signature, slot, err } of signatures) {
      if (err || slot > tip || slot < from) continue;
      const t = await a.rpc(signature, "getTransaction", [
        signature,
        {
          encoding: "jsonParsed",
          commitment: "finalized",
          maxSupportedTransactionVersion: 0,
        },
      ]);
      check(
        t.slot === slot &&
          t.meta.err === null &&
          t.transaction.signatures[0] === signature,
      );
      const msg = t.transaction.message;
      const owners = new Map(
        [...t.meta.preTokenBalances, ...t.meta.postTokenBalances]
          .filter((b) => b.mint === asset)
          .map((b) => [msg.accountKeys[b.accountIndex].pubkey, b.owner]),
      );
      const instructions = [
        ...msg.instructions,
        ...(t.meta.innerInstructions ?? []).flatMap((v) => v.instructions),
      ];
      instructions.forEach(({ parsed, programId }, i) => {
        if (
          programId !== mint.program ||
          !["transfer", "transferChecked"].includes(parsed?.type)
        )
          return;
        const x = parsed.info;
        if (
          ![x.source, x.destination].includes(ata) ||
          !owners.get(x.source) ||
          !owners.get(x.destination)
        )
          return;
        add(
          signature + ":" + i,
          slot,
          owners.get(x.source),
          owners.get(x.destination),
          new D(x.amount ?? x.tokenAmount.amount).div(
            new D(10).pow(mint.decimals),
          ),
        );
      });
    }
  } else {
    const party = "0x" + address.slice(2).toLowerCase().padStart(64, "0");
    const [decimals] = await a.call(asset, "decimals()", ["uint8"]);
    check(decimals <= 38);
    for (const [i, topics] of [
      [topic, party],
      [topic, null, party],
    ].entries()) {
      const rows = await a.rpc("logs" + i, "eth_getLogs", [
        {
          address: asset,
          topics,
          fromBlock: "0x" + from.toString(16),
          toBlock: a.block,
        },
      ]);
      check(Array.isArray(rows));
      if (rows.length > LIMIT) partial = true;
      for (const x of rows.slice(-LIMIT)) {
        check(
          !x.removed &&
            x.address.toLowerCase() === asset.toLowerCase() &&
            x.topics[0] === topic &&
            x.topics.length === 3 &&
            x.topics.slice(1).every((t) => /^0x0{24}[a-f0-9]{40}$/i.test(t)) &&
            /^0x[a-f0-9]{64}$/i.test(x.data) &&
            x.transactionHash &&
            x.logIndex,
        );
        add(
          x.transactionHash + ":" + x.logIndex,
          Number(x.blockNumber),
          "0x" + x.topics[1].slice(-40),
          "0x" + x.topics[2].slice(-40),
          new D(BigInt(x.data).toString()).div(new D(10).pow(decimals)),
        );
      }
    }
    const confirmed = await a.rpc("confirm", "eth_getBlockByNumber", [
      a.block,
      false,
    ]);
    check(confirmed.hash && confirmed.hash === a.readings.block.result.hash);
  }
  return {
    readingsHash: await receiptFor(a.readings),
    address: normalize(address),
    from,
    context,
    partial,
    events: [...events.values()].sort(
      (a, b) => a.block - b.block || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    ),
  };
}
