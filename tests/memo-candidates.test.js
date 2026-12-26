import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { memoCandidates } from "../packages/cli/bin/memo-candidates.mjs";
import { main } from "../packages/cli/bin/noshashi-review.mjs";

const destination = "rvYAfWj5gh67oV6fW32ZzP3Aw4Eubs59B";
const sender = "rPBJGLCysYLSrfH6SttjoWkYW3Pvu2qPR";
const invoice = (id, tag = 0) => ({ invoice_id: id, destination, destination_tag: tag });
const tx = (index, ids, tag = 0) => ({
  hash: String(index).padStart(64, "0"),
  validated: true,
  tx_json: {
    TransactionType: "Payment", Account: sender, Destination: destination,
    ...(tag === null ? {} : { DestinationTag: tag }),
    Memos: ids.map(id => ({ Memo: { MemoData: Buffer.from(id, "utf8").toString("hex") } })),
  },
  meta: { TransactionResult: "tesSUCCESS" },
});
const find = (invoices, transactions) => memoCandidates({invoices}, {account: destination, transactions});

it("requires exact memo, destination and tag, including explicit zero; a candidate is not a match", () => {
  const a = tx(1, ["A"]);
  const res = find([invoice("A"), invoice("B", null)], [a, a, tx(2, ["AA"]), tx(3, ["B"]), tx(4, ["B"], null)]);
  expect(res.invoices).toEqual([
    { ...invoice("A"), candidate_hashes: [a.hash], status: "CANDIDATE_REQUIRES_REVIEW" },
    { ...invoice("B", null), candidate_hashes: [tx(4, ["B"], null).hash], status: "CANDIDATE_REQUIRES_REVIEW" },
  ]);
  expect(res.limitations.join(" ")).toMatch(/not verified/);
});

it("withholds single-candidate review if duplicates differ or a row claims two invoice references", () => {
  const one = tx(1, ["A"]);
  expect(find([invoice("A")], [one, tx(1, ["X"])]).invoices[0].status).toBe("AMBIGUOUS_IN_EXPORT");
  expect(find([invoice("A")], [one, tx(2, ["A"])]).invoices[0].status).toBe("AMBIGUOUS_IN_EXPORT");
  expect(find([invoice("A"), invoice("B")], [tx(3, ["A", "B"])]).invoices.map(i => i.status)).toEqual(["AMBIGUOUS_IN_EXPORT", "AMBIGUOUS_IN_EXPORT"]);
});

it("does not discover a candidate from unvalidated, failed, self-payment or malformed memo data", () => {
  let invalid = tx(4, ["A"]);
  invalid.tx_json.Memos[0].Memo.MemoData = "41Z";
  const res = find([invoice("A")], [{ ...tx(1, ["A"]), validated: false },
    {...tx(2, ["A"]), meta: { TransactionResult: "tecFAILED" }},
    {...tx(3, ["A"]), tx_json: {...tx(3, ["A"]).tx_json, Account: destination}},
    invalid]);
  expect(res.invoices[0]).toMatchObject({ status: "NOT_OBSERVED_IN_EXPORT", candidate_hashes: [] });
});

it("exposes offline CLI entry point without requiring credentials or calling fetch", async () => {
  const dir = await mkdtemp(join(tmpdir(), "memo-candidates-"));
  try {
    const input = join(dir, "invoices.json"), ledger = join(dir, "ledger.json"), result = join(dir, "output.json");
    await writeFile(input, JSON.stringify({ invoices: [invoice("A")] }));
    await writeFile(ledger, JSON.stringify({ account: destination, transactions: [tx(1, ["A"])] }));
    const noFetch = () => { throw new Error("Network must not be called"); };
    expect(await main(["find-candidates", "--input", input, "--ledger", ledger, "--output", result], {}, noFetch)).toEqual({saved: result});
    const report = JSON.parse(await readFile(result, "utf8"));
    expect(report.invoices[0].status).toBe("CANDIDATE_REQUIRES_REVIEW");
    for (const [file, key] of [[input, "invoice_file"], [ledger, "ledger_file"]]) {
      const bytes = await readFile(file);
      expect(report.input_provenance[key]).toEqual({
        bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex").toUpperCase()
      });
    }
    await expect(main(["find-candidates", "--input", input, "--ledger", ledger, "--output", result], {}, noFetch)).rejects.toThrow();
  } finally { await rm(dir, {recursive: true}); }
});

it("treats saved page-level validation as a claim, not a guarantee, and rejects explicit false", () => {
  const a = { ...tx(1, ["A"]), ledger_index: 15 };
  delete a.validated;
  const ledger = {account:destination, validated:true, ledger_index_min:10, ledger_index_max:20,
    has_more_pages:true, complete:true, transactions:[a]};
  const input = {invoices:[invoice("A")]};
  const result = memoCandidates(input, ledger);
  expect(result.invoices[0].status).toBe("CANDIDATE_REQUIRES_REVIEW");
  expect(result.supplied_coverage).toMatchObject({ledger_index_min:10, ledger_index_max:20,
    completeness:"NOT_INDEPENDENTLY_VERIFIED", page_claims_validation:true, has_more_pages:true});
  expect(() => memoCandidates(input, {...ledger, validated:false})).toThrow();
  expect(memoCandidates(input, {...ledger, transactions:[{...a, validated:false}]}).invoices[0].status)
    .toBe("NOT_OBSERVED_IN_EXPORT");
  expect(memoCandidates(input, {...ledger, transactions:[{...a, ledger_index:21}]}).invoices[0].status)
    .toBe("NOT_OBSERVED_IN_EXPORT");
  expect(memoCandidates(input, {...ledger, transactions:[{...a, tx_json:{...a.tx_json, ledger_index:16}}]}).invoices[0].status)
    .toBe("NOT_OBSERVED_IN_EXPORT");
  expect(() => memoCandidates(input, {...ledger, ledger_index_min:21})).toThrow();
});
