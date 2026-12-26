# NOSHASHI Protect and Quantum Shield engineering report

Scope includes the institution-hosted XRP Ledger guard and the Quantum Shield evidence and transport controls. Review tracks PR #272 and issue #271. The evaluation target is isolated shadow mode.

## Implementation checklist

| Phase | Implemented and exercised | Remaining |
| --- | --- | --- |
| 1 · Existing implementation | Compared all branch commits with main, inspected current CI including website asset integrity and test discovery, added a guard-specific strict typecheck, and patched the WebSocket dependency within the existing semver range. | Recheck advisories at release and review the remaining Debian package matches in the exact image. |
| 2 · Quantum Shield | Ed25519 plus ML-DSA-65 assessment and reconciliation evidence, conservative revocation, historical verification with retired keys, explicit hybrid TLS 1.3, AES-256-GCM records, offline key rotation, plaintext migration tooling and trusted external checkpoint validation. An opt-in Unix-socket broker signs report proofs and verifier-compatible passports. An independent POSIX publisher authenticates checkpoint predecessors, serializes concurrent writes and supports a pinned minimum. | Institution KMS/HSM validation, key custody ceremonies, independently administered retention storage, and trusted historical timestamps. |
| 3 · Protect | Preserved Fireblocks and direct checks. Added hash-bound reconciliation and an advisory recovery API for suspected duplicates and missing deposits. Cases bind monitored evidence and retain encrypted, credential-attributed revisions with transactional idempotency. | A ledger-wide duplicate search, customer credit confirmation, deployed customer recovery procedures, and externally archived case evidence. |
| 4 · Continuous protection | Single-tenant worker with persistent XRP Ledger transaction and Stellar operation watches, expiry, pause and resume, two-node reconciliation, encrypted transition history, severity filters, and a transactional outbox. Operator-managed HTTPS delivery authenticates the exact bytes, disallows redirects, and uses stable event IDs, bounded retries and dead letters. | A deployed tenancy review, dashboard, institution-owned receiver validation, approved egress, monitoring retention and recovery drills, and a customer network latency exercise. [Worker guide](../../tools/presign-guard/MONITORING.md) |
| 5 · Quantum Assurance | Versioned offline inventory endpoint, deterministic RSA/ECC recommendations, parsed X.509 properties, asserted TLS declarations, signed reports and verified comparison of two historical snapshots. | Authorized negotiated-handshake evidence ingestion, managed inventory history, and customer-specific migration policies. |
| 6 · API and deployment | Versioned routes, OpenAPI, a TypeScript client, separate assurance bearer, configurable per-process request limits, liveness/readiness and single-tenant Docker recipe. The operator-scoped profile adds expiring credentials, seven roles, per-key quotas, and an isolated monitoring management API with transactional idempotency. A shadow evaluation profile provides live revocation and durable metering. | Hosted routing and deployment, central limits and metering across sites, distributed observability, approved billing and any Kubernetes deployment design. |
| 7 · Network scope | XRPL remains primary. The opt-in Stellar adapter now supports advisory preflight, reconciliation, watches and recovery for classic XLM and pinned Public Network USDC through two network-identified Horizon sources. | Full Stellar signer policy, muxed and nonclassic payments, customer-owned provider validation and deployed operating evidence. |
| 8 · Website | Ledger-styled Protect and Quantum Shield pages, synthetic expandable examples, OpenAPI download, links to the Trust Center and existing institutional evaluation form. | Public release authorization, a hosted private submission service and review of the evaluation form's routing for this offering. |
| 9 · Performance | Reproducible loopback measurements with signing and synced encrypted audit persistence. | Warm and cold hosted results, live RPC outage recovery, managed signing latency and monitoring alert measurements. |
| 10 · Validation | Automated unit/integration coverage for both signatures and downgrade refusal, key trust/revocation, wrong encryption keys, audit corruption/deletion, credential separation, quotas, malformed inventory and RPC disagreement, with a dedicated Node 24 workflow. | Independent assessment, authenticated testnet integration and 100+ replay cases with the customer's signer. |
| 11 · Commercial readiness | Deployment and integration instructions, key handling and audit migration, pilot gates below, separate CycloneDX inventories, and a vulnerability scan of the exact built image. | Release-time review of image findings, contract and support terms, data-processing approval, remediation ownership, and independent audit work. |

## Payment handoff and settlement · 2026-12-13

**Decision** — Continue isolated evaluation. Customer traffic and production remain on hold. [Review-to-delivery instructions](../../tools/presign-guard/INTENT.md#from-review-to-delivery) cover the scoped analyst API, wallet-side verifier and provider evidence contract.

- [x] `6ebb0396` checks two network IDs and reserve settings at preflight and binds the network to the signed receipt. Opt-in XRPL mainnet settlement and monitoring reconstruct both the signed transaction ID and the pre-signing hash. A second payment with the same invoice and a different sequence cannot meet that binding.
- [x] `d713532b` records a handoff digest with a local timestamp, derives a private invoice reference and verifies independently signed settlement evidence against recorded XRP and RLUSD intents. The optional credit assertion requires a separate trust registry and replay state. Evaluation tokens continue to be rejected on the analyst route.
- [x] Local Guard typecheck, 81 dedicated tests in 14 files, 103 focused regressions in five files and all 54 hosted-payment tests passed with the commands and temporary includes below. The npm lockfile audit reported zero vulnerabilities. These counts overlap CI. Signed API exchanges and provider assertions in the adapter tests used synthetic keys.
- [x] `node --use-env-proxy --use-system-ca tools/presign-guard/live-settlement.mjs` reproduced a historical mainnet CSC transaction at ledger 107587014 from two hosts. Signing hash MATCH, delivery EXCEPTION with UNDERPAYMENT and PARTIAL_PAYMENT_FLAG. The fixture reconstructs an earlier payment and does not evidence a historical NOSHASHI review. The separate live preflight probe at ledger 108969184 detected the missing tag and inconclusive simulation. No transaction was signed or submitted.
- [ ] Validate the actual wallet's transaction-ID provenance, provider credit assertions, clocks, key rotation and independent retention. Require replay and recovery tests with the institution, actual managed signing and an independent security review. The local adapter cannot enforce wallet behavior or confirm off-chain funds independently.

## Private host and ledger validation · 2026-12-13

**Decision** — Suitable for isolated synthetic evaluation. Hold customer traffic and production. The [private profile](../../tools/presign-guard/MANAGED_HOST.md) binds mutual hybrid TLS, short-lived evaluation access, a tested broker challenge, single-writer local storage and an authenticated checkpoint floor. The test broker used ephemeral software keys. A real institution, independently retained storage, a dedicated operating target and signed-off custody, incident and recovery drills are outstanding. Review image advisories, independent security findings and release authorization separately.

- [x] Add a mutual TLS Node client that independently verifies policy, transaction and inventory bindings. Exercise the [wallet handoff adapter](../../tools/presign-guard/INTENT.md) on 100 synthetic payments and 400 field mutations with separated signing roles, expiring provider statements and durable replay checks. This remains a local sandbox exercise pending real provider and signer validation.
- [x] Corroborate account flags at one validated XRPL hash across two distinct hosts. Include the hash in the receipt covered by both signatures. Require simulation ledgers within three of the anchor and RETRY on inconclusive queue-only answers. Simulations describe open-ledger conditions.
- [x] Reject malformed screening results and require a successful OFAC refresh within 48 hours, allowing one minute of forward clock skew. This is an engineering freshness default pending compliance review. The shared threat registry supplies no global freshness timestamp. Flag incomplete funding history for review. History comes from one responding source and covers up to three observed accounts.
- [x] Stop encrypted writes and readiness on detected live file drift. Verify missing or rolled-back checkpoint generations on archive directory changes in the managed profile. Test transport downgrade, foreign clients, missing broker, bad signatures, competing writers, history recovery and key permissions.
- [ ] Measure the connected profile on the approved persistent host with a real institution broker, customer receiver and independently administered checkpoints. Prove clock, backup, restoration, egress and alert policies. Resolve or formally disposition remaining image advisories. Obtain external review and explicit authorization.

Local verification on Linux x64 with Node 24.22.3 and OpenSSL 3.5.9 used Guard dependencies and a separate focused Vitest include list. The hosted full-suite results are tracked on PR #272.

| Command or scope | Observed result |
| --- | --- |
| `node_modules/.bin/tsc -p tools/presign-guard/tsconfig.json` | Passed |
| `node_modules/.bin/vitest run --config tools/presign-guard/hybrid-vitest.config.mjs` | 76 passed in 14 files |
| `node_modules/.bin/vitest run --config /tmp/protect-legacy.config.mjs` | 91 passed in 5 files. Temporary config included `tests/presign-guard.test.js`, `tests/protect-*.test.js` and `tools/presign-guard/*.test.ts` |
| `NODE_USE_ENV_PROXY=1 NODE_USE_SYSTEM_CA=1 NOSHASHI_LIVE=1 node_modules/.bin/vitest run --config /tmp/protect-hosted.config.mjs` | 54 passed, including live two-source partial payment. Temporary config included only `src/lib/desk/__tests__/payment-hosted.test.ts` |
| `npm audit --package-lock-only --audit-level=high --cache /tmp/nosh-protect-audit-cache` | Zero reported npm vulnerabilities |
| `GUARD_IMAGE=noshashi-protect:ci GUARD_ROOT=/srv/noshashi docker compose -f tools/presign-guard/managed.compose.yml config --quiet` | Compose v2.40.3 accepted configuration. Local Docker socket unavailable, no managed container started |
| `node --use-env-proxy --use-system-ca tools/presign-guard/live-read.mjs` | Read-only public fixture, ledger 108968201, matching anchor and destination controls, both lists readable, missing destination tag, limited history and two telCAN_NOT_QUEUE answers. No execution or transaction signatures |

`node tools/presign-guard/benchmark.mjs` measured the local software signer and encrypted audit on loopback. Startup took 15.66 ms and the first assessment 57.31 ms. At eight concurrent requests throughput was 268.8 requests/s, with a 99 MiB RSS sample. These are synthetic observations. The managed host, customer network and service-level commitments require separate measurements.

| Operation | Samples | p50 ms | p95 ms | p99 ms |
| --- | ---: | ---: | ---: | ---: |
| Warm inventory | 100 | 3.843 | 7.192 | 8.554 |
| Hybrid handshake and health | 40 | 3.147 | 5.005 | 5.477 |
| Hybrid signing with self-verification | 150 | 1.348 | 3.698 | 4.999 |
| Hybrid verification | 150 | 0.430 | 0.951 | 1.545 |
| Encrypt | 150 | 0.013 | 0.034 | 0.142 |
| Decrypt | 150 | 0.010 | 0.049 | 0.181 |
| Synthetic watch to durable HTTPS inbox | 100 | 8.864 | 15.976 | 27.541 |
| Immediate simulated RPC failure to fallback | 100 | 0.024 | 0.200 | 0.352 |

## Evaluation and operations update

The Vercel branch preview serves three fixed synthetic examples through
`GET /api/v1/protect/sandbox`. The preview build creates the examples with
ephemeral software keys. The missing-tag passport reports REJECT, conflicting
simulation results yield RETRY and the inventory is ASSESSMENT_ONLY. The
public examples accept no caller transaction data. A hosted check retrieved
each case and validated both signatures with its example public keys. The
first runtime-loading attempt returned 503, which prompted build-time
generation. Invalid and repeated scenarios returned 400 and POST returned 405.

A separate institution-hosted Guard can issue time-limited evaluation
credentials through the [operator procedure](../../tools/presign-guard/PILOT.md).
Each credential admits only diagnosis or inventory assessment. A private
SQLite registry persists quotas, total usage, expiry and revocations through
restarts. Rotation retains usage and expiry. A missing registry blocks service.
Only the operator controls issuance. A broker check exercises the two
signing formats with a fresh synthetic challenge and independently configured
verification keys.

The [monitor runbook](../../tools/presign-guard/MONITORING.md) covers backlog
metrics, the encrypted receiver inbox and verified backup/restore commands.
A synthetic drill restored one watch, a pending notification, two investigation
revisions and the idempotency record. Digest mismatch, wrong evidence keys,
damaged records and destination overwrite failed. Monitoring backups rely
on independent custody of the trusted digest and freshness information.

The strict Protect typecheck and 51 dedicated tests passed locally on Node
24.22.3 with OpenSSL 3.5.9 on Linux x64. A standalone benchmark measured
100 synthetic watch creations through encrypted local storage, an immediate
simulated RPC conflict, authenticated loopback HTTPS delivery, durable inbox
commit and readback. Median latency was 7.274 ms, p95 was 10.302 ms, and
p99 was 15.526 ms. Running alongside tests increased p95 to 38.405 ms.
These figures exclude external polling, customer infrastructure and WAN
latency. Measure the end-to-end alert target at the institution.

## Controls and trust boundaries

- The authority for execution remains the institution's signer. Advisory and reconciliation evidence carry `authorizationGranted: false`. Check what happens when the signer receives a timeout, 503, declined read, or unavailable audit mount before enabling enforcement.
- The two RPC origins are operator-selected. Require distinct operators and monitor endpoint ownership. Matching upstream results do not establish validator consensus or identify the recipient's beneficial owner. Protect logs settlement status and evidence digests without logging the invoice reference on that route.
- Keep the assurance bearer separate from the transaction-check bearer. A leaked assurance bearer cannot use the transaction-check routes. Deploy one institution per process and isolate config, key material, log volumes and network identity. Scoped deployments add institution-bound credential digests and audit context. Tenancy still relies on separate configured service boundaries.
- The inventory is offline. It parses public certificate bytes and separates those properties from customer claims. It does not validate certificate ownership, trust paths, actual deployment, or actual negotiated settings.
- Hybrid TLS is key establishment. Certificate authentication retains its configured algorithm, and XRPL and Stellar account algorithms remain unchanged. Hybrid evidence requires two signatures over versioned data with independently obtained verification keys.
- Missing signed evidence, data-source disagreement, or an audit write error withholds authorization. Audit startup validates the local chain against the latest authenticated archive head when configured. Keep later checkpoints and the minimum pin under independent custody to detect rollback beyond the retained boundary.
- Protect has a bounded JSON body but it does not provide upstream admission control or cross-instance quotas. Deploy ingress limits, network restrictions and operational logging paces. Persistent callback-replay controls and tenant audit locks still need a validated deployment design.
- Monitor state is bound to one institution, network, evidence key and optional receiver URL. The worker encrypts payment and event payloads. Local service-user commands and the scoped management API handle administration. Use a private local volume and explicit egress restrictions. Preserving the receiver's deduplication state is required for retry safety.

## Test and audit evidence

Initial PR #272 head `b1d87425` passed the two ordinary verify jobs, the two Continuity and SQL jobs, the quantum workflow and the Vercel preview. The narrowly scoped Intel macOS job was skipped by its branch condition. The ordinary workflow's audit step is advisory by design. A fresh local audit identified four high classifications arising from the single transitive `ws` advisory [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr). Updated `ws` from 8.22.0 to 8.23.2 using the existing `^8.20.0` constraint. `npm ci` checked the new lockfile integrity. A repeat `npm audit --omit=dev` reported zero findings across the current production JavaScript graph.

The full audit then surfaced five development-tool findings. Compatible lockfile updates refreshed Vite, the nested Vitest Vite dependency, Vitest and source-map-js, and removed an obsolete optional Terser dependency. A clean `npm ci` and full `npm audit` reported zero findings. These updates did not change the production dependency graph.

The first local website build failed to fetch the pinned ISO using Node's
direct egress. In a network that requires an HTTPS proxy, run Node 24 with
`NODE_USE_ENV_PROXY=1 npm run site:build`. Keep the existing asset download
verification enabled. The Tiny Core URL served bytes matching
`778fc3788d9df3de72970827968b2b195aca827401db6f6f9cbdb737d4300bda`.

| Check | Local result |
| --- | --- |
| `npm test` | 2,211 passed and 4 skipped across the full repository suite |
| `npx tsc --noEmit` and `npx tsc --project tools/presign-guard/tsconfig.json` | Both passed |
| `npx vitest run --config tools/presign-guard/hybrid-vitest.config.mjs` | 10 passed on Node 24.22.3, including Node TLS and OpenSSL CLI 3.5.7 |
| `npm run build`, `npm run site:build`, and `npm run noshrepair:build` | All passed, with the site using the trusted HTTPS proxy |
| `npm run check:academy-web` | Passed from a clean checkout on CI's Node 20.20.2. Output produced during a full site build had caused an initial dirty-checkout mismatch. |
| Chromium browser checks | Products navigation, keyboard controls, OpenAPI, and both product pages at 320, 390, 768 and 1,440 pixels passed |
| `npm sbom --omit=dev --sbom-format=cyclonedx` | CycloneDX 1.5 generated with 101 components |
| Single-tenant Docker | GitHub Actions built the image and passed the network-isolated nonroot smoke test. It verified hybrid TLS, rejection of classical-only negotiation, scoped authentication, both report signatures, and encrypted audit readback. The local workspace's VFS storage limit remains an environment constraint. [CI run](https://github.com/Ignosha/noshashi/actions/runs/48796327652) |

The local suite used synthetic data and loopback endpoints. It does not replace
an institution's sandbox replay, a physical macOS run, or a managed-KMS test.
On CI images with an OpenSSL CLI older than 3.5, the standalone CLI case is
skipped and the Node-linked OpenSSL handshake cases still run.

### Continuous monitoring validation

On Linux x64 with Node `24.22.3`, `npx tsc --project tools/presign-guard/tsconfig.json`
passed and `npx vitest run --config tools/presign-guard/hybrid-vitest.config.mjs`
passed all 20 checks. The 10 monitoring checks cover encrypted persistence across
restart, scope and key mismatch, concurrent leases, bounded retries, dead letters,
severity filters, webhook tampering and freshness, trusted loopback HTTPS,
receiver deduplication, redirect rejection, RPC conflict and outage, and CLI
file permissions. The full repository suite passed 2,211 tests and skipped
four. A fresh `npm audit --audit-level=high` reported zero findings.

A read-only end-to-end worker tick on XRPL Testnet used two public RPC origins,
validated ledger `402737` and an expectation derived from a public Testnet
payment. The final tick recorded a corroborated `MATCHED` event in 1,127 ms
with delivery disabled. An earlier run against ledger `402686` took 1,226 ms.
Hosted alert latency, throughput and operation against institution-owned
endpoints await measurement.

### Scoped pilot validation

A Node 24.22.3 Linux x64 run passed the strict Protect typecheck and the full
repository suite (2,211 passed, four external opt-in tests skipped). The dedicated
Protect suite passed 23 tests, including a two-installation access exercise,
concurrent and conflicting watch creation, expired credentials, per-key rate
limits, managed-signature verification and failure injection, 100 synthetic
Fireblocks-compatible shadow callbacks, and signed checkpoint verification
against complete log deletion. The managed broker used a local Unix socket,
ephemeral software keys and synthetic credentials. npm audit reported zero
JavaScript dependency findings.

The [pilot guide](../../tools/presign-guard/PILOT.md) documents independent socket
and key boundaries, signer acceptance checks, and checkpoint custody. A production
pilot still needs an authorized customer signer and HTTPS receiver, deployed
tenant-isolation review, a compatible managed key provider and independently
retained checkpoint history.

### Checkpoint archive and isolation validation

The strict Protect typecheck and all 27 dedicated Protect tests passed locally on
Linux x64 with Node 24.22.3. New checks covered concurrent first publication,
idempotent retries, stale forks, foreign context, signature mutation, retired
and revoked keys, missing generations, and rollback below an independently
pinned checkpoint. The existing synthetic broker drill also published a signed
extension and verified refusal on Guard startup after complete log loss or an
unavailable archive. The repository suite passed 2,211 tests with four opt-in
external cases skipped. npm audit reported zero JavaScript dependency findings.

GitHub's offline container workflow includes a read-only archive mount and a
two-container scoped isolation smoke test. A local archive enforces append-only
publication through the publisher and authenticated recovery through the reader.
Institution-enforced retention, actual customer identity and key custody, an
independent assessment, and a customer deployment exercise remain release gates.
[Checkpoint archive runbook](../../tools/presign-guard/CHECKPOINT_ARCHIVE.md)

### Recovery coordination validation

The dedicated Node 24 Protect suite passed 32 tests. The five recovery checks
covered distinct and repeated hashes, contradictory or stale observations,
exact-decimal expectation comparisons, partial and failed payments, encrypted
case evidence after restart, review and closure rules, concurrent revisions,
idempotent retries and institution-scoped access. A match to the asserted
payment leaves internal credit unconfirmed. The API and assessments always
withhold transaction authority.

The HTTP fixture now creates its database through the normal service startup
and asserts mode `0600`; all 32 tests passed with `umask 022` after correcting the
fixture. Root TypeScript passed. The repository suite passed 2,211 tests with
four opt-in live tests skipped, and npm audit reported zero published JavaScript
dependency findings. A read-only XRPL Testnet exercise used two public RPC
origins and a synthetic invoice at ledger `409901`. The missing deposit remained
credit unconfirmed. A second watch on the same hash yielded one distinct match
and `HOLD`. The two polls and case creation took 2,144 ms in this one exercise.

The API runs on the existing monitoring listener. It adds no outbound service
connections and reads the current observations from explicitly linked watches.
The [recovery runbook](../../tools/presign-guard/RECOVERY.md) documents the API
and the checks operators must perform in their own credit and recovery systems.

### Stellar settlement validation

The strict Protect typecheck and 39 dedicated tests passed locally. The
Stellar regression cases cover exact amounts and memo IDs, canonical issuer
identity, malformed and unsupported operations, wrong networks, ledger or
provider disagreement, Horizon outage and body limits, analyst scope, and
purpose-bound hybrid receipts. The existing Stellar withdrawal route retains
its prior wire format and shares the original amount and account validators.

A bounded read-only exercise with public Stellar Development Foundation and
LOBSTR Horizon origins corroborated one Public Network USDC payment at ledger
`65952191` and one Public Network XLM payment at ledger `65952212`. Assertions
were derived from public ledger records. Whole-reconciliation samples were
1,387 ms and 1,647 ms. One separate XLM observation on SDF's public Testnet
Horizon at ledger `6200822` verified single-origin parsing and network binding.
A second independent Testnet provider was outside the exercise.

The [Stellar evaluation runbook](../../tools/presign-guard/STELLAR.md) documents
the network, asset and operation boundaries. That first settlement revision covered reconciliation. The subsequent lifecycle revision adds watches and recovery. Institution-approved Horizon
routing, historical coverage and production key custody still need validation.

### Stellar lifecycle validation

The configured Guard now checks a fresh corroborated account snapshot before
a classic Stellar payment, including the authorization and available capacity
of the pinned USDC trustline. The result is advisory. A separate institution-
and network-bound monitoring database retains Stellar operation watches and
recovery revisions without changing existing XRPL watch payloads or database
bindings. Recovery groups by Stellar operation ID so two distinct operations
can match the same invoice even within one transaction.

The strict Protect typecheck and all 44 dedicated tests passed locally under
`umask 022`. The new cases cover exact trustline arithmetic, disagreement,
stale and changing snapshots, signature purpose and scope, the webhook queue,
per-network storage and operation-level duplicate handling. A read-only
Public Network exercise returned two unresolved snapshots during provider
drift and then `READY_FOR_REVIEW` for a synthetic USDC amount at ledger
`65953156`. A second exercise used two public Horizon origins to monitor an
XLM operation at ledger `65953208`. It left internal credit unconfirmed and
counted repeated watches as one operation. Both exercises used synthetic
expectations, with alerts disabled in the watch exercise.

Reviewed scope and configuration are in the
[Stellar runbook](../../tools/presign-guard/STELLAR.md). Production still
requires institution-side sender and receiver validation, managed custody,
independent retention and independent security review.

### Reproducible benchmark

Run `node tools/presign-guard/benchmark.mjs`. This was a synthetic Linux x64,
3-vCPU Xeon Platinum 8573C workspace using Node 24.22.3 / linked OpenSSL
3.5.9. The assessment contains one declared inventory asset. The loopback
endpoint uses hybrid TLS, signs and verifies each report, and writes to an
AES-GCM encrypted local audit file with a flush on append.

| Operation | Samples | p50 ms | p95 ms | p99 ms |
| --- | ---: | ---: | ---: | ---: |
| Warm Quantum Assurance HTTPS assessment | 100 | 3.366 | 5.534 | 7.493 |
| Fresh hybrid TLS handshake and health request | 40 | 3.160 | 5.669 | 6.393 |
| Hybrid evidence sign including self-verification | 150 | 1.438 | 3.545 | 5.750 |
| Hybrid evidence verification | 150 | 0.386 | 0.813 | 1.177 |
| Evidence encryption | 150 | 0.014 | 0.075 | 0.189 |
| Evidence decryption | 150 | 0.028 | 0.079 | 0.137 |
| Immediate synthetic RPC error and fallback | 100 | 0.023 | 0.304 | 0.520 |

Listen startup was 12.745 ms, the first assessment 32.237 ms, and measured
throughput was 283.3 requests per second at concurrency 8. The process
reported 95 MiB RSS. These results exclude process-launch time before the
benchmark's startup measurement, external RPC, managed KMS and WAN latency.
The 250 ms p95 and 750 ms p99 targets remain unverified for institutional
traffic. Healthy live failover within 5 seconds and monitoring alert latency
within 2 seconds remain targets.

## Pilot, recovery and due diligence

1. Begin in isolated shadow mode with synthetic accounts and an institution-owned signer sandbox. Verify the exact payload path, the two RPC operators, audit mounts and checkpoint retention. Identify the role responsible for reviewing HOLD and changing policy.
2. Replay at least 100 representative cases. Acceptance requires zero false approvals in the seeded critical cases, all signed-payload mutations blocked at the signer, no duplicate side effects, and reproducible verification of evidence and expiry. Measure reviewer agreement, false holds, and end-to-end latency before quoting performance.
3. Record explicit fail-closed behavior for audit errors, unavailable sources, wrong keys, anomalous settlement and tenant boundaries. Capture a verified backup/restore drill and an operator-approved rollback procedure before moving beyond shadow mode.
4. Share the threat boundaries, OpenAPI, key rotation procedures, dependency audit, benchmark scope, CycloneDX inventories and exact-image vulnerability report. Verify the image ID across those records and review vulnerability findings before releasing that image.
5. Set written retention and destruction limits for each audit, receipt and backup. Enforce legal holds independently. Treat invoice references and transaction metadata as sensitive, and publish only synthetic evidence outside the evaluation.
6. SOC 2 Type II preparation starts with control ownership, access reviews, change approvals, dependency triage, monitoring, evidence retention and incident exercises. Agree the scope and observation period with an independent auditor.

**Readiness decision.** Suitable for isolated developer evaluation after
applicable CI passes. An institutional pilot also needs institution-owned
test infrastructure, a validated signer configuration, approved data
retention and recovery procedures, and an independent security review
plan. Production enforcement remains a no-go pending tested hosted tenant
access controls, operational monitoring and recovery exercises, deployment
and managed key custody validation, independent assessment, and explicit
release approval.

## December 25 branch integration and network binding

Reconciled the evaluation branch with main at `ea04e9e0`, preserving
both the Protect synthetic sandbox and Replay Check dispatch routes.
No production merge is authorized by this integration. The private Guard
now checks the network of both selected XRPL sources for **every**
settlement request, including requests without an expected signing hash.
The direct Guard endpoint is Mainnet-only; a separately configured monitor
can use its operator-selected XRPL network. A missing or conflicting network
produces UNRESOLVED before transaction evidence is read. The corroborated
network ID is included in the receipt digest; the wallet verifier requires
Mainnet network ID 0 for a matched recorded handoff. A valid hybrid signature
on a wrong-network or unbound-network response is insufficient.

Regression tests reproduced wrong-network MATCHED before the fix. The full
integrated local suite passed 2,268 tests (4 skipped). Guard TypeScript
checks passed. Dedicated hybrid tests executed 79 successfully; two
managed-broker cases could not bind Unix sockets in this execution
environment (EPERM). The GitHub quantum workflow must run those cases
without that restriction. The synthetic wallet handoff tests also verified
that signed foreign-network and missing-network receipts stay on HOLD.
Live read-only probes may be unresolved when either public endpoint times
out; that is not evidence that the payment failed. No customer signer,
customer HTTPS receiver, managed key custody, or independently retained
checkpoint archive was provisioned. Production remains HOLD.

## December 25 follow-up — pre-sign source domain and TLS controls

Synced the evaluation branch with main at `26899d0a` (#305). This is
not a production merge. The direct pre-sign evidence reader must agree on
XRPL Mainnet (network ID 0) and the same validated ledger at two distinct
configured hostnames before it sends an unsigned transaction for simulation.
It refuses an explicit transaction NetworkID field because Mainnet requires
omission. Port and trailing-dot hostname aliases no longer count as distinct
providers in pre-sign, corroboration, settlement and monitor configuration.
Distinct DNS names are not proof of independent ownership; institution-side
operator qualification remains required. Ledger and screening reads require
clean HTTPS endpoints. Disabling Node's TLS certificate verification causes
ledger/screening evidence to be withheld, Horizon requests to abort, and
notification delivery to fail safely rather than send evidence.

Five original failing cases reproduced unsafe APPROVE decisions for wrong
network and aliased sources, prohibited NetworkID fields, and acceptance of
a duplicate-source monitor configuration. Two additional cases reproduced
APPROVE with a cleartext provider and with TLS certificate verification
disabled. The corrections retain read-only and shadow-mode boundaries.
These are local synthetic regression tests, not a customer signer exercise.

### #271 acceptance status

- Versioned intent, signature binding, beneficiary proof and evidence export
  implemented for the bounded evaluation scope; the beneficiary proof is not
  independently established legal identity.
- Read-only settlement and monitoring are implemented; provider corroboration
  does not establish internal credit. Recovery operations are coordination,
  not transaction reversal, custody, or funds movement.
- Prior 100 synthetic matching cases, mutation/replay checks, hybrid evidence,
  encrypted audit and restricted-container isolation do not replace the
  required 100+ institution-supplied representative cases, measured reviewer
  agreement, false holds, authorization path and monitored failover.
- An institution-owned signer sandbox, managed key custody, a customer-owned
  authenticated HTTPS receiver, independent checkpoint retention, operational
  restoration and independent security review remain mandatory.
- The five Debian stable advisories from the exact-image scan remain
  unresolved as of December 25. No suppression, cross-release package
  substitutions, or waiver is permitted; see CONTAINER_SECURITY.md.

### Institution receiver deduplication gate · 2026-12-25

Continue isolated evaluation, not production. A reference webhook receiver
previously created missing tables on startup, so deletion of its deduplication
database or table could be mistaken for new deployment. Provisioning is now
an explicit, exclusive operator action; reopening requires the existing bound
schema. A missing/damaged file or table prevents startup instead of losing
the deduplication boundary. Authenticated malformed event evidence is also
rejected, including a purported match with missing corroboration hashes,
unknown fields, impossible observation timing and an invalid verification
clock. Delivery retries still share the same durable event identity. No
payment or recovery action is performed.

Local Node 24.24.0 Guard typecheck passed. The full dedicated suite passed
87/90; two existing broker tests could not listen on local Unix sockets
(EPERM) and the subprocess-heavy CLI fixture timed out under shared load.
The focused monitor rerun with more test-runner time passed all 14 tests
without changing test assertions, and all five container security checks
passed. The loopback benchmark recorded and read back 100 synthetic watch
notifications over HTTPS (p95 13.681 ms; not a customer SLA). Exact candidate
CI and image scan remain required.

Debian's official tracker continues to mark trixie stable/security affected
by [CVE-2026-95619](https://security-tracker.debian.org/tracker/CVE-2026-95619),
[CVE-2026-102010](https://security-tracker.debian.org/tracker/CVE-2026-102010),
[CVE-2026-120664](https://security-tracker.debian.org/tracker/CVE-2026-120664),
[CVE-2026-146837](https://security-tracker.debian.org/tracker/CVE-2026-146837)
and [CVE-2026-146838](https://security-tracker.debian.org/tracker/CVE-2026-146838).
No supported stable remediation was available at the check; no scanner
exceptions or base-image downgrades were introduced. Receiver rollback to a
plausible older state still requires independently retained evidence;
customer-controlled signer, HTTPS delivery, key custody, independent
retention, deployed tenancy and security review remain open acceptance gates.
