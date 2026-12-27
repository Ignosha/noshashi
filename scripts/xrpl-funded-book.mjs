import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import { pinnedBooks } from "./xrpl-obligations.mjs";

const scale = 10n ** 24n;
function requireValid(ok) {
  if (!ok) throw Error("INVALID_BOOK");
}
function drops(value) {
  requireValid(typeof value === "string" && /^(0|[1-9]\d{0,17})$/.test(value));
  return BigInt(value);
}
function units(token, asset) {
  requireValid(token?.issuer === asset.issuer && token.currency === asset.currency &&
    typeof token.value === "string");
  const match = /^(0|[1-9]\d{0,29})(?:\.(\d{1,24}))?(?:[eE]([+-]?\d{1,2}))?$/.exec(token.value);
  requireValid(match);
  const [,whole,fraction="",exponent="0"] = match;
  const shift = 24 + Number(exponent) - fraction.length;
  requireValid(shift >= 0 && shift + whole.length + fraction.length <= 54);
  return BigInt(whole + fraction) * 10n ** BigInt(shift);
}
function format(value) {
  return (value / scale) + "." + (value % scale).toString().padStart(24,"0").replace(/0+$/, "").padEnd(1,"0");
}

export async function fundedBook(symbol, hash, fetchFn = fetch) {
  const unknown = {status:"UNKNOWN", authorizationGranted:false, estimatedDrops:null};
  try {
    const {books:[a,b], asset, providers} = await pinnedBooks(symbol, hash, fetchFn);
    requireValid(a.ledger_index === b.ledger_index && Array.isArray(a.offers) &&
      a.offers.length <= 100 && isDeepStrictEqual(a.offers,b.offers));
    const seen = new Set(), funds = new Map(), depth = new Map();
    let best = null, nearBest = 0n;
    const funded = [];
    let remaining = 10000n * scale, output = 0n, used = 0, total = 0n;
    for (const offer of a.offers) {
      const {Account:maker, index} = offer;
      requireValid(offer.LedgerEntryType === "Offer" && typeof maker === "string" &&
        /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(maker) && typeof index === "string" &&
        /^[A-F0-9]{64}$/.test(index) && !seen.has(index));
      seen.add(index);
      if (!funds.has(maker)) funds.set(maker,drops(offer.owner_funds));
      else requireValid(offer.owner_funds === undefined);
      const nominal = drops(offer.TakerGets), asked = units(offer.TakerPays,asset);
      const partial = Object.hasOwn(offer,"taker_gets_funded");
      requireValid(partial === Object.hasOwn(offer,"taker_pays_funded"));
      const x = partial ? drops(offer.taker_gets_funded) : nominal;
      const y = partial ? units(offer.taker_pays_funded,asset) : asked;
      requireValid(nominal > 0n && asked > 0n && x <= nominal && y <= asked &&
        x <= funds.get(maker) && (x === 0n) === (y === 0n));
      funds.set(maker, funds.get(maker) - x);
      if (!x) continue;
      // XRP drops per token, compared by exact cross multiplication.
      if (!best || x * best.y > best.x * y) best = {x,y};
      funded.push({x,y});
      total += y;
      depth.set(maker,(depth.get(maker) ?? 0n) + y);
      if (remaining) {
        const take = remaining < y ? remaining : y;
        output += take * x / y;
        remaining -= take;
        used++;
      }
    }
    for (const {x,y} of funded) {
      if (100n*x*best.y >= 99n*best.x*y) nearBest += y;
    }
    const values = [...depth.values()];
    const largest = values.reduce((m,v)=>v>m?v:m,0n);
    const squares = values.reduce((s,v)=>s+v*v,0n);
    const rounded = (n,d) => Number((n+d/2n)/d)/100;
    return {...unknown,status:"CORROBORATED_SAMPLE",symbol,asset,providers,
      ledgerHash:hash,ledgerIndex:a.ledger_index,offers:a.offers.length,
      depthWithinOnePercentTokens:format(nearBest),
      fundedMakers:depth.size,depthTokens:format(total),targetTokens:"10000",
      largestSharePercent:total ? rounded(largest*10000n,total) : null,
      hhi:total ? rounded(squares*1000000n,total*total) : null,
      offersUsed:used,estimatedDrops:remaining ? null : output.toString(),
      covered:remaining === 0n};
  } catch {
    return unknown;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await fundedBook(process.argv[2],process.argv[3]);
  console.log(JSON.stringify(result));
  if (result.status === "UNKNOWN") process.exitCode = 1;
}
