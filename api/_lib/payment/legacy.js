// @ts-check
/** @typedef {import('./ChainAdapter').ChainAdapter} ChainAdapter */
import {
  readGroup,
  Reader,
  check,
  controls,
  destination,
  depth,
  D,
} from "./common.js";
import { flagsOf, pinnedLedger, bookLevels } from "../stablecoin.js";
import { classifyToken, preflightOf } from "../stablecoin-workflows.js";
import { stellarCapacity, USDC_ISSUER } from "../routes/stellar-withdrawal.js";
import { HORIZON } from "../stellar.js";
import { commercialLedger } from "../ledger-provider.js";

/** @implements {ChainAdapter} */
export class XrplAdapter extends Reader {
  issuerRead;
  async start() {
    const l = await pinnedLedger(async (method, p) => ({
      endpoint: this.sourceUrl,
      result: await this.rpc("ledger", method, [p]),
    }));
    this.coin = coin(this.intent.asset);
    return this.context(l.index, Date.parse(l.closed_at), "validated");
  }
  async pinned(key, method, p) {
    const r = await this.rpc(key, method, [{ ...p, ledger_index: this.index }]);
    check(r.validated === true && Number(r.ledger_index) === this.index);
    return r;
  }
  async account(key, account) {
    const r = await this.pinned(key, "account_info", { account });
    check(
      r.account_data.Account === account &&
        Number.isInteger(r.account_data.Flags),
    );
    return r;
  }
  issuer() {
    return (this.issuerRead ??= this.account("issuer", this.coin.issuer));
  }
  async getAssetControls(asset) {
    const f = flagsOf(await this.issuer());
    const { verdict } = classifyToken(coin(asset));
    return controls({
      canonical:
        verdict === "GENUINE" ? true : verdict === "UNRELATED" ? null : false,
      freeze: !f.noFreeze,
      paused: f.globalFreeze,
      clawback: f.allowTrustLineClawback,
      authorization: f.requireAuthorization,
    });
  }
  // Only a validated reply for the pinned ledger proves an account is absent.
  async recipient(address) {
    const body = {
      jsonrpc: "2.0",
      id: 1,
      method: "account_info",
      params: [{ account: address, ledger_index: this.index }],
    };
    const { result: r } = await this.read("recipient", this.url, body);
    check(r?.validated === true && Number(r.ledger_index) === this.index);
    if (r.error === "actNotFound") return null;
    check(
      !r.error &&
        r.account_data.Account === address &&
        Number.isInteger(r.account_data.Flags),
    );
    return r;
  }
  async verifyDestination(address, asset) {
    const { issuer, currency } = coin(asset);
    const info = await this.recipient(address);
    if (!info) return destination(["ACCOUNT_NOT_FOUND"], [], false);
    const [i, lines] = await readGroup([
      this.issuer(),
      this.pinned("lines", "account_lines", {
        account: address,
        peer: issuer,
        limit: 400,
      }),
    ]);
    const line = lines.lines.find(
      (l) => l.account === issuer && l.currency === currency,
    );
    check(line || !lines.marker);
    if (line)
      check(new D(line.balance).isFinite() && new D(line.limit).isFinite());
    const { sender, amount, destination_tag: tag } = this.intent;
    let depositAuthorized;
    if (sender && flagsOf(info).depositAuth)
      depositAuthorized = (
        await this.pinned("deposit", "deposit_authorized", {
          source_account: sender,
          destination_account: address,
        })
      ).deposit_authorized;
    const r = preflightOf(
      { info, line, issuerFlags: flagsOf(i), depositAuthorized },
      { amount, tag },
    );
    if (line?.deep_freeze_peer) r.findings.push("DEEP_FROZEN");
    return destination(
      r.findings.filter((x) => !x.endsWith("REVIEW")),
      r.findings.filter((x) => x.endsWith("REVIEW")),
    );
  }
  async getLiquidityDepth(asset, amount) {
    const r = await this.pinned("book", "book_offers", {
      taker_gets: { currency: "XRP" },
      taker_pays: coin(asset),
      limit: 200,
    });
    const { issuer, currency } = coin(asset);
    check(
      Array.isArray(r.offers) &&
        r.offers.every(
          (o) =>
            o.TakerPays?.currency === currency &&
            o.TakerPays.issuer === issuer &&
            typeof o.TakerGets === "string",
        ),
    );

    return depth(
      bookLevels(r.offers).bids.map((b) => [b.coin, b.price]),
      amount,
    );
  }
}
function coin(asset) {
  const [currency, issuer] = asset.split(":");
  return { currency, issuer };
}

/** @implements {ChainAdapter} */
export class StellarAdapter extends Reader {
  get(key, path) {
    if (commercialLedger(this.env)) check(this.url);
    return this.read(key, (this.url || HORIZON) + path);
  }
  async start() {
    const [l] = (await this.get("ledger", "/ledgers?order=desc&limit=1"))
      ._embedded.records;
    return this.context(l.sequence, Date.parse(l.closed_at));
  }
  async getAssetControls(asset) {
    const { issuer, currency } = coin(asset);
    const a = await this.get("issuer", "/accounts/" + issuer);
    const f = a.flags;
    check(
      a.account_id === issuer &&
        [f.auth_revocable, f.auth_required, f.auth_clawback_enabled].every(
          (v) => typeof v === "boolean",
        ),
    );
    return controls({
      canonical: currency === "USDC" ? issuer === USDC_ISSUER : null,
      freeze: f.auth_revocable,
      clawback: f.auth_clawback_enabled,
      authorization: f.auth_required,
    });
  }
  async verifyDestination(address, asset) {
    const a = await this.get("recipient", "/accounts/" + address);
    check(a.account_id === address && Array.isArray(a.balances));
    const { issuer, currency } = coin(asset);
    const r = stellarCapacity(a, this.intent, this.index, issuer, currency);
    const code = r.reason.toUpperCase().replaceAll("-", "_");
    const review = r.verdict === "HOLD" ? [code] : [];
    if (a.data?.["config.memo_required"] === "MQ==" && !this.intent.memo)
      review.push("MEMO_REQUIRED");
    return destination(r.verdict === "NO-GO" ? [code] : [], review);
  }
  async getLiquidityDepth(asset, amount) {
    const { issuer, currency } = coin(asset);
    const query = new URLSearchParams({
      selling_asset_type:
        currency.length <= 4 ? "credit_alphanum4" : "credit_alphanum12",
      selling_asset_code: currency,
      selling_asset_issuer: issuer,
      buying_asset_type: "native",
      limit: "200",
    });
    const { bids } = await this.get("book", "/order_book?" + query);
    return depth(
      bids.map((b) => [new D(b.amount).div(b.price), b.price]),
      amount,
    );
  }
}
