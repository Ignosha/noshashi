import { initializeEvaluation, issueEvaluation, listEvaluations, revokeEvaluation } from "./evaluation-access.ts";

const [database, institution, command, ...args] = process.argv.slice(2);
const config = { institution, database };

function run() {
  if (command === "init" && !args.length) return initializeEvaluation(config);
  if (command === "list" && !args.length) return listEvaluations(config);
  if (command === "revoke" && args.length === 1) return revokeEvaluation(config, args[0]);
  if (command === "rotate" && args.length === 2) return issueEvaluation(config, args[1], { replace: args[0] });
  if (command === "issue" && args.length === 5) {
    const [scope, hours, rpm, budget, output] = args;
    if (scope !== "diagnose" && scope !== "assess") throw new Error("Invalid evaluation scope");
    return issueEvaluation(config, output, { scope, hours: Number(hours), rpm: Number(rpm), budget: Number(budget) });
  }
  throw new Error("Usage: evaluation-cli.ts DATABASE INSTITUTION {init|list|issue SCOPE HOURS RPM BUDGET OUTPUT|rotate ID OUTPUT|revoke ID}");
}

try {
  const result = run();
  if (result) console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : "Evaluation operation failed");
  process.exitCode = 1;
}
