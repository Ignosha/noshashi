// Opt-in read-only probe using the same public accounts as the mainnet fixture.
// No external input, signing, submission, account credentials or customer data.
import { gather } from "./ledger.ts";
import { checks, loadPolicy } from "./guard.ts";
import { readFileSync } from "node:fs";

const tx = { TransactionType: "Payment", Account: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
  Destination: "rrpNnNLKrartuEqfJGpqyDwPj1AFPg9vn1", Amount: "1000000", Fee: "12", Sequence: 1, SigningPubKey: "" };
try {
  const facts = await gather(tx, { deadlineMs: 20000 });
  const policy = loadPolicy(JSON.parse(readFileSync(new URL("./policy.example.json", import.meta.url))));
  const ids = checks(tx, facts, policy).map(f => f.id);
  const verified = Boolean(facts.ledgerHash && facts.destinationInfo?.ledger_hash === facts.ledgerHash &&
    facts.threats && facts.sanctions && ids.includes("will_fail_tag") &&
    facts.simulations.length === 2 && facts.simulations.every(s => s.engineResult) &&
    !ids.some(id => ["simulation_invalid", "simulation_disagrees", "simulation_unavailable"].includes(id)));
  console.log(JSON.stringify({ verified, ledgerIndex: facts.ledgerIndex, hash: facts.ledgerHash, findings: ids,
    simulations: facts.simulations.map(s => s.engineResult ?? "unavailable"), authorizationGranted: false }));
  if (!verified) process.exitCode = 1;
} catch {
  console.error("Read-only ledger and screening probe incomplete. No transaction submitted.");
  process.exitCode = 1;
}
