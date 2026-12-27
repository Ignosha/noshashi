# XRPL control evidence integration — research milestone

Status: read-only research integration; NOT an enterprise payment approval service.

## Implemented
- `scripts/xrpl-account-root-evidence.mjs`: validates a pinned `AccountRoot` response and interprets `lsfRequireDestTag` and `lsfGlobalFreeze`; requires two provider reports to agree.
- `scripts/xrpl-account-root-lookup.mjs`: read-only, bounded, fixed-provider HTTPS `account_info` lookup using a specific ledger hash. Failures and disagreements return UNKNOWN.
- `scripts/xrpl-payment-controls.mjs`: looks up the **destination's** tag requirement and the **issuer's** global-freeze flag at the same pinned ledger hash. It always returns `trustLineFrozen:null` and `trustLineAuthorized:null`, never substitutes false for missing data.
- `scripts/case-ledger-controls.mjs`: compares the pinned observations with caller-supplied case-review claims, flags conflicts, and ALWAYS returns HOLD without authorization. The caller's approval/policy snapshot is still unauthenticated.
- `scripts/xrpl-account-root-live-diagnostic.mjs`: obtains a validated ledger hash from a fixed RPC provider and attempts corroborated read-only account lookups. It prints CORROBORATED or UNKNOWN; **UNKNOWN is not a passing evidence result**. This is an informational CI diagnostic, not a release gate. Historical archive coverage and live service compatibility still require review.

## Deliberately not claimed
- Trust-line frozen/authorized state: needs currency, issuer, holder, the correct RippleState ledger entry and side-specific flag interpretation, plus pinned-ledger verification. The issuer's AccountRoot global-freeze bit does not substitute for trust-line state.
- No authenticated customer approval or independently verified source signatures. Agreement by two RPC endpoints is not a cryptographic consensus proof.
- No full preflight, no transaction signing, no transaction submission, no customer production deployment, no public endpoint, no payment permission.
- The ledger hash used by the control adapter must be pinned and validated; customer-supplied hash assertions alone are not trusted.

## Tests and diagnostic
```sh
node --test scripts/xrpl-account-root-evidence.test.mjs scripts/xrpl-account-root-lookup.test.mjs scripts/case-ledger-controls.test.mjs
node scripts/xrpl-account-root-live-diagnostic.mjs
```

## Remaining critical steps before a paid institutional pilot
1. Verify live pinned AccountRoot results against two independent providers; investigate any UNKNOWN responses rather than counting them as successful.
2. Implement pinned RippleState trust-line lookup and both issuer/holder flag directions, including asset identity and tests for freezes and authorization.
3. Bind the evidence to an authenticated intent, approval event, policy version, immutable case ID, role model, freshness limit, and audit log.
4. Add signed, independently verifiable receipts and tenant isolation.
5. Integrate a secure backend and Ledger Desk review UI with clear provenance and unknown states; validate security, failure handling, and ROI in a scoped design-partner pilot.

No merge, production deploy, billing or outreach is included.

## Case composition validation update

The case composer now rejects `CORROBORATED` results unless issuer RequireAuth,
trust-line freeze, trust-line authorization, and the derived authorization
condition are explicit booleans. It also checks that the derived condition equals
`!issuerRequireAuth || trustLineAuthorized`. Incomplete or contradictory results
return `CONTROL_EVIDENCE_UNAVAILABLE`, HOLD, and no authorization. Regression tests
cover missing, null, string and numeric flags, all contradictory authorization
combinations, and a valid unmet authorization condition.

Trust-line lookup is implemented in `xrpl-trustline-lookup.mjs` and exercised by
`xrpl-trustline-lookup.test.mjs`; the earlier remaining-steps list predates that
increment. Live provider corroboration, authenticated approval snapshots, and
production release gates still require verification.

## Ledger identity and source evidence

The control adapter requires a positive ledger index from both AccountRoot providers. It cross-checks the agreed index across destination AccountRoot, issuer AccountRoot, and the RippleState when present. The case reviewer also compares it with the corroborated transaction index. A shared requested hash with inconsistent observed indices cannot yield corroborated controls.

The adapter retains the three normalized observations under `evidence.destination`, `evidence.issuer`, and `evidence.trustLine`, including provider diagnostics when available. Observations explain the source of each control. A separate optional control attestation binds these observations to the transaction receipt when the issuer, destination, asset, ledger hash and ledger index agree. See [attestation verification](evidence-receipt-research.md).

## Trust-line schema boundary

`lookupPinnedPaymentControls` accepts complete trust-line observations only
with the current `TRUSTLINE_CORROBORATED_SCHEMA` identifier. Legacy v0,
missing, null or unknown identifiers retain partial AccountRoot evidence and
return `TRUST_LINE_EVIDENCE_UNAVAILABLE` with null trust-line authorization and
authorization-condition fields. This applies the corrected RippleState
interpretation boundary before case composition, as well as during receipt
verification. Regression tests cover each rejected version and retain the
current-schema authorization, deep-freeze and ledger-conflict cases.


## Deep-freeze completeness boundary

A fully `CORROBORATED` payment-control result requires explicit boolean issuer-side
and holder-side deep-freeze flags as well as ordinary freeze and authorization
flags. Missing, null, or malformed deep-freeze values retain partial AccountRoot
evidence and report `TRUST_LINE_EVIDENCE_UNAVAILABLE`; they never mean clear.
The case composer independently rejects a purported complete result with either
flag unknown. Regression tests exercise both boundaries. This is read-only
research evidence and does not grant payment or institutional approval.


Case composition also preserves blocking identity, ledger, snapshot-schema,
receipt-eligibility, and attestation failures from the institutional reviewer.
Those failures return HOLD before any additional control lookup. A corroborated
transaction does not override an invalid case or an unavailable receipt.

Both AccountRoot observations must carry the supported corroborated schema
before the reviewer can use their flags. Missing, single-observation or
unrecognized schemas leave the controls unknown and cannot produce a verified
control attestation. This also applies when rechecking archived receipts.

The control attestation requires an explicit mainnet receipt with both
`tesSUCCESS` and a successful disposition, matching the authenticated case
payment reviewer's network and transaction-result checks.

Case composition preserves upstream TRANSACTION_EVIDENCE_UNVERIFIED and
TRANSACTION_NOT_SUCCESSFUL findings even when the nested transaction looks
validated. These findings or a non-string ledger hash stop control lookup
and control attestation. The case stays on HOLD with authorization disabled.

### Object identity consistency

The pinned control readers reject malformed or contradictory object IDs
even if flags agree. AccountRoot uses account_data.index. RippleState
compares the result and entry index fields across providers. Exactly one
of node or ledger_entry may supply the trust line. Ambiguous responses
yield UNKNOWN with no freeze or authorization finding. Missing optional
IDs provide no additional identity proof. This consistency check does
not recompute the ledger key or authenticate providers.

## Deposit authorization and clawback

Case controls also read two AccountRoot settings at the payment ledger.

| Setting | Source | Case reason when set | Case reason when unread |
| --- | --- | --- | --- |
| `destinationDepositAuth` | Destination `lsfDepositAuth` | `DESTINATION_DEPOSIT_AUTH_ENABLED` | `DESTINATION_DEPOSIT_AUTH_UNKNOWN` |
| `issuerAllowClawback` | Issuer `lsfAllowTrustLineClawback` | `ISSUER_CLAWBACK_ENABLED` | `ISSUER_CLAWBACK_UNKNOWN` |

An enabled deposit authorization does not say whether the sender was preauthorized,
and clawback being allowed does not say that one happened. Every case stays HOLD.

The control signature covers both settings, and each must equal the value in its
source observation. Archives signed before this change omit them and still verify.
Ledger Desk lists the nine signed settings after it verifies an archive. A setting
the archive lacks reads "Not recorded", never "No".
