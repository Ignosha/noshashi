import { afterEach, describe, expect, it, vi } from "vitest";
import { reviewDeposit, summarizeReview } from "../site/assets/noshx-deposit-review.mjs";

const hash = "A".repeat(64), ledgerHash = "B".repeat(64), unrelated = "C".repeat(64);
const issuer = "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De";
const destination = "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const currency = "524C555344000000000000000000000000000000";
function fixture(delivered = { issuer, currency, value: "100" }) {
  return {
    id: 1,
    status: "success",
    result: {
      hash,
      ledger_hash: ledgerHash,
      ledger_index: 108702307,
      validated: true,
      tx_json: { TransactionType: "Payment", Destination: destination, DeliverMax: { issuer, currency, value: "999" } },
      meta: { TransactionResult: "tesSUCCESS", delivered_amount: delivered },
    },
  };
}
const complete = (...credits) => ({ creditExportComplete: true, credits });
const row = { txHash: hash.toLowerCase(), amount: "1.000e2", issuer, currency: "RLUSD" };
const agrees = () => fixture();

afterEach(() => vi.unstubAllGlobals());

describe("NOSHX RLUSD deposit review", () => {
  it("compares exactly one matching credit with the amount delivered rather than the requested amount", async () => {
    const ledger = vi.fn(agrees);
    const out = await reviewDeposit(hash.toLowerCase(), complete(row, { ...row, txHash: unrelated }), ledger);
    expect(out).toMatchObject({
      status: "Credited once",
      arrived: "100 RLUSD delivered on-chain.",
      href: "https://livenet.xrpl.org/transactions/" + hash,
    });
    expect(ledger.mock.calls).toEqual([["wss://s1.ripple.com", hash], ["wss://s2.ripple.com", hash]]);
  });

  it("keeps an accounting duplicate distinct from a second on-chain transaction", async () => {
    const out = await reviewDeposit(hash, complete(row, { ...row, txHash: hash }), agrees);
    expect(out).toMatchObject({ status: "Duplicate credit", arrived: "100 RLUSD delivered on-chain." });
    expect(out.books).toMatch(/2 credit rows/);
    expect(out.next).toMatch(/Do not automatically reverse or resend/);
  });

  it("reports mixed amounts, assets or issuers as a possible duplicate with a credit mismatch", async () => {
    for (const mismatched of [{ ...row, amount: "1" }, { ...row, currency: "USD" }, { ...row, issuer: destination }]) {
      const out = await reviewDeposit(hash, complete(row, mismatched), agrees);
      expect(out.status).toBe("Credit mismatch");
      expect(out.books).toMatch(/2 rows match the hash/);
      expect(out.next).toMatch(/possible duplicate/);
    }
  });

  it("distinguishes a confirmed failed payment from missing ledger evidence", async () => {
    const out = await reviewDeposit(hash, complete(row), () => {
      const value = fixture();
      value.result.meta.TransactionResult = "tecPATH_DRY";
      return value;
    });
    expect(out.status).toBe("Payment did not succeed");
    expect(out.books).toBe("Credit status unknown.");
    expect(out.source).toMatch(/Rule: noshx-rlusd-review\/v1/);
  });

  it("reports missing rows only for an explicitly complete and usable export", async () => {
    expect((await reviewDeposit(hash, complete({ ...row, txHash: unrelated }), agrees)).status)
      .toBe("No matching credit in export");
    for (const exportData of [null, { creditExportComplete: false, credits: [] }, complete({ ...row, txHash: "typo" }), complete({ ...row, amount: "not an amount" })]) {
      const out = await reviewDeposit(hash, exportData, agrees);
      expect(out.status).toBe("Credit status unknown");
      expect(out.books).toBe("Credit status unknown.");
    }
  });

  it("fails closed when even one server cannot corroborate the validated facts", async () => {
    const unavailable = await reviewDeposit(hash, complete(row), (url) => {
      if (url.includes("s2")) throw new Error("unavailable");
      return fixture();
    });
    expect(unavailable).toMatchObject({ status: "Ledger evidence unavailable", href: "" });
    const unvalidated = await reviewDeposit(hash, complete(row), (url) => {
      const value = fixture();
      if (url.includes("s2")) value.result.validated = false;
      return value;
    });
    expect(unvalidated.status).toBe("Ledger evidence unavailable");
  });

  it.each(["amount", "destination", "destinationTag", "ledgerHash", "ledgerIndex", "issuer", "result"])("withholds a verdict on %s disagreement", async (field) => {
    const out = await reviewDeposit(hash, complete(row), (url) => {
      const value = fixture();
      if (!url.includes("s2")) return value;
      const r = value.result;
      if (field === "amount") r.meta.delivered_amount.value = "100.001";
      if (field === "destination") r.tx_json.Destination = issuer;
      if (field === "destinationTag") r.tx_json.DestinationTag = 0;
      if (field === "ledgerHash") r.ledger_hash = "D".repeat(64);
      if (field === "ledgerIndex") r.ledger_index++;
      if (field === "issuer") r.meta.delivered_amount.issuer = destination;
      if (field === "result") r.meta.TransactionResult = "tecPATH_DRY";
      return value;
    });
    expect(out).toMatchObject({ status: "Ledger sources disagree", arrived: "Not confirmed.", href: "" });
  });

  it("compares decimal amounts exactly, beyond the precision of a JavaScript number", async () => {
    const amount = "123456789123456789.12345679";
    const out = await reviewDeposit(hash, complete({ ...row, amount: "123456789123456789.12345678" }), () => fixture({ issuer, currency, value: amount }));
    expect(out.status).toBe("Credit mismatch");
    expect(out.arrived).toBe(amount + " RLUSD delivered on-chain.");
  });

  it("requires the actual delivered issued amount and the official RLUSD asset", async () => {
    for (const value of ["unavailable", null]) {
      expect((await reviewDeposit(hash, complete(row), () => fixture(value))).status).toBe("Ledger evidence unavailable");
    }
    for (const value of ["10000000", { currency, issuer: destination, value: "100" }, { currency: "USD", issuer, value: "100" }]) {
      expect((await reviewDeposit(hash, complete(row), () => fixture(value))).status).toBe("Outside RLUSD scope");
    }
    const wrongHash = () => { const v = fixture(); v.result.hash = unrelated; return v; };
    expect((await reviewDeposit(hash, complete(row), wrongHash)).status).toBe("Ledger evidence unavailable");
  });

  it("does not echo user inputs or raw records in the preview", async () => {
    const out = await reviewDeposit(hash, complete({ ...row, customer: "Secret customer label" }), agrees);
    const summary = summarizeReview(out);
    expect(summary).toContain("Credited once");
    expect(summary).toContain("Rule: noshx-rlusd-review/v1");
    expect(summary).not.toMatch(/Secret customer label|AAAAAAAA|livenet\.xrpl\.org/);
    expect(summary.length).toBeLessThan(650);
    const lookup = vi.fn(agrees);
    expect((await reviewDeposit("suspect text", complete(row), lookup)).status).toBe("Invalid transaction hash");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("hosted default fails closed without public WebSocket or accounting reads", async () => {
    const sockets = vi.fn();
    vi.stubGlobal("WebSocket", class { constructor(url) { sockets(url); throw new Error("Unexpected direct ledger read"); } });
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const accounting = { get credits() { throw new Error("Unexpected accounting access"); } };
    const out = await reviewDeposit(hash, accounting);
    expect(out.status).toBe("Ledger evidence unavailable");
    expect(out.arrived).toBe("Not confirmed.");
    expect(out.next).toContain("two independently authorized");
    expect(out.next).toContain("Do not resend");
    expect(out.books).toBe("Credit status unknown.");
    expect(sockets).not.toHaveBeenCalled(); expect(fetcher).not.toHaveBeenCalled();
  });
});
