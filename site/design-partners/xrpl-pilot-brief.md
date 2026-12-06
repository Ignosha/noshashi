# NOSHASHI LABS | XRPL deposit evaluation

Prepared December 2026 · Proposed scope for buyer review

## What we would evaluate

When a validated XRP Ledger payment appears on-chain but a customer reports a missing credit, the operations team needs to know where to look next. NOSHASHI would compare the intended recipient, delivered amount, and destination tag with validated ledger evidence. The buyer’s own records determine whether the customer was credited.

## Proposed commercial scope

| Item | Proposed scope |
|---|---|
| Fee and duration | $25,000 fixed fee for 30–45 days from kickoff, subject to agreement |
| Workflow | One XRPL deposit exception queue, one buyer team, up to 100 historical cases drawn from an agreed mix of routine and exception cases |
| Inputs | Public transaction hashes and authorized payment expectations only. The buyer can keep internal credit decisions in its own environment and share aggregate scores. |
| Operating model | Read-only historical evaluation. Buyer staff retain all decision and execution authority. No production credentials, wallet keys, signing, custody, or transaction submission. |
| Deliverables | Agreed case rubric, findings with ledger references and stated unknowns, baseline comparison, and a closeout readout with integration options and their dependencies |
| Scope changes | Additional queues, live integration, private deployment, and production service commitments would be separately scoped and priced. |

The published $1,250 historical payment review covers up to 20 public transactions and a written comparison. This proposed institutional pilot adds baseline measurement, repeatability checks, workflow evaluation, and an implementation readout. [Published offer](https://www.noshashi.app/marketplace/pilot/)

## How we would measure the result

1. Agree on case categories and ground truth before scoring. The buyer supplies or scores the known outcomes. Record missing or ambiguous evidence as unknown.
2. Time a representative subset using the current process and the pilot workflow. Compare median time to reach a supported triage disposition. Track timeouts, escalations, and incomplete cases separately.
3. Compare findings with the agreed outcomes. Report discrepancies by category and how often a second reviewer can reproduce the finding from the same inputs and ledger references.
4. Agree on success thresholds at kickoff. At closeout, record results, exceptions, and the buyer’s decision to expand, revise, or end the evaluation.

## Vendor review

Before kickoff, agree on data fields, access, storage and logging, approved processors, retention and deletion, escalation contacts, and the process for reporting issues. During the pilot, propose a weekly summary of cases reviewed, issues, changes, and open decisions. At closeout, reconcile open issues and document how pilot data and access were handled.

The product’s read-only positioning is described on the [NOSHASHI website](https://www.noshashi.app/). Specific hosting, security controls, support terms, and data-handling commitments will be confirmed against the proposed deployment before agreement.

Contact [founder@noshashi.app](mailto:founder@noshashi.app).
