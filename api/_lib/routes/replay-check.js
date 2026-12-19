// Synthetic, read-only fixtures for the public Replay Check demonstration.
// No request-supplied payment records, persistence, or payment-system clients.
const incidentCutoff = "2026-10-01T15:00:00Z";
const earlierCutoff = "2026-10-01T14:55:00Z";
const priorPostingCutoff = "2026-10-01T15:02:00Z";
const railConfig = {
  ach: { currency: "USD", amountMinor: 75000, idPrefix: "DEMO-ACH", processor: "Processor", ledger: "bank posting journal" },
  xrpl: { currency: "XRP", amountMinor: 75000, idPrefix: "DEMO-XRPL", processor: "Custody provider", ledger: "internal posting journal" },
};
const decimal = (minor) => (minor / 100).toFixed(2);

function fixture(rail, scenario) {
  const { idPrefix, amountMinor } = railConfig[rail];
  const recheck = scenario === "recheck";
  const payments = ["001", "002", "003"].map((suffix) => ({
    paymentId: idPrefix + "-" + suffix,
    amountMinor,
  }));
  const provider = [
    { paymentId: payments[0].paymentId, status: "processed", reference: idPrefix + "-PROVIDER-01" },
    { paymentId: payments[1].paymentId, status: "rejected_before_acceptance", reference: idPrefix + "-PROVIDER-02" },
  ];
  const postings = [
    { paymentId: payments[0].paymentId, reference: idPrefix + "-POST-01" },
  ];
  if (recheck) {
    provider.push({ paymentId: payments[2].paymentId, status: "processed", reference: idPrefix + "-PROVIDER-03" });
    postings.push({ paymentId: payments[2].paymentId, reference: idPrefix + "-POST-03" });
  }
  return {
    payments,
    provider,
    postings,
    reportCutoff: recheck ? priorPostingCutoff : earlierCutoff,
    postingCutoff: priorPostingCutoff,
  };
}

function assess({ payment, providerRecord, posting, processor, ledger, reportCutoff }) {
  const { paymentId, amountMinor } = payment;
  const base = {
    paymentId,
    amount: decimal(amountMinor),
    providerReference: providerRecord?.reference ?? null,
    bankPostingReference: posting?.reference ?? null,
  };
  if (posting || providerRecord?.status === "processed") {
    return {
      ...base,
      decision: "DO_NOT_RETRY",
      evidence: posting && providerRecord?.status === "processed"
        ? `${processor} record and ${ledger} corroborate prior processing.`
        : posting
          ? `Prior posting is present in the ${ledger}, but the provider outcome is not corroborated.`
          : `${processor} reports prior processing, but the posting is unverified.`,
      nextEvidence: posting ? "None for this synthetic decision." : `Confirm the entry in the ${ledger}.`,
    };
  }
  if (providerRecord?.status === "rejected_before_acceptance") {
    return {
      ...base,
      decision: "OPERATOR_REVIEW",
      evidence: `${processor} explicitly rejected the original attempt before acceptance; no linked posting is present in the sample.`,
      nextEvidence: "Confirm the rejection, resolve the cause, and obtain operator approval before any retry.",
    };
  }
  return {
    ...base,
    decision: "HOLD",
    evidence: reportCutoff < incidentCutoff
      ? `${processor} export ends before the incident cutoff and does not establish the payment's outcome.`
      : `The supplied ${processor} export and ${ledger} do not establish the payment's outcome.`,
    nextEvidence: `Get the definitive ${processor.toLowerCase()} outcome and verify any corresponding posting in the ${ledger}.`,
  };
}

function buildDemo(rail, scenario) {
  const { currency, processor, ledger } = railConfig[rail];
  const { payments, provider, postings, reportCutoff, postingCutoff } = fixture(rail, scenario);
  const records = payments.map((payment) => assess({
    payment,
    providerRecord: provider.find(({ paymentId }) => paymentId === payment.paymentId),
    posting: postings.find(({ paymentId }) => paymentId === payment.paymentId),
    processor,
    ledger,
    reportCutoff,
  }));
  const sumDecision = (decision) => decimal(payments.reduce((sum, payment, index) => (
    records[index].decision === decision ? sum + payment.amountMinor : sum
  ), 0));
  return {
    product: "NOSHASHI Replay Check",
    mode: "synthetic",
    rail,
    scenario,
    currency,
    reportCutoff,
    incidentCutoff,
    postingCutoff,
    summary: {
      paymentCount: payments.length,
      requestedRetryAmount: decimal(payments.reduce((sum, payment) => sum + payment.amountMinor, 0)),
      knownDuplicateRiskAmount: sumDecision("DO_NOT_RETRY"),
      unverifiedRiskAmount: sumDecision("HOLD"),
      operatorReviewAmount: sumDecision("OPERATOR_REVIEW"),
    },
    records,
    disclaimer: "Fictional evidence only. Not a live connection, bank or ledger verification, or authorization to retry. No payments are sent.",
  };
}

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const reply = (status, data) => {
    if (req.method === "HEAD") return res.status(status).end();
    return res.status(status).json(data);
  };
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return reply(405, { error: "Method not allowed." });
  }
  const query = Object.getOwnPropertyDescriptor(req, "query")?.value ?? {};
  // Validate the original URL too: some adapters flatten repeated keys in req.query.
  const raw = new URL(req.url ?? "/", "https://sandbox.invalid").searchParams;
  const allowed = (key) => key === "rail" || key === "scenario" || key === "tool";
  if ((raw.has("tool") && raw.get("tool") !== "replay-check")
      || (Object.hasOwn(query, "tool") && query.tool !== "replay-check")) {
    return reply(400, { error: "Unexpected tool selector." });
  }
  if (Object.keys(query).some((key) => !allowed(key))
      || [...raw.keys()].some((key) => !allowed(key) || raw.getAll(key).length !== 1)) {
    return reply(400, { error: "Only one rail and an optional scenario are accepted." });
  }
  const rail = raw.get("rail") ?? query.rail;
  const scenario = raw.get("scenario") ?? query.scenario ?? "initial";
  if ((rail !== "ach" && rail !== "xrpl") || (scenario !== "initial" && scenario !== "recheck")) {
    return reply(400, { error: "Use rail=ach or rail=xrpl, with optional scenario=initial or scenario=recheck." });
  }
  return reply(200, buildDemo(rail, scenario));
}
