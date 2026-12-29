# NOSHASHI continuation handoff

Updated 2026-12-02 (after PR #245 merged as `1b1d0dc`). This document is for the next coding session, including a different assistant if usage runs out. Inspect the actual checkout and PRs before acting. Status lines below are dated; treat them as history, not authorization.

## Feature freeze (owner's plan of 2026-12-08, in force until the 2027-03-08 review)

No new products, chains or page families until three partners use NOSHASHI every week. Allowed: bug fixes, security fixes, and changes that make the one offer clearer or easier to buy.

- **The one offer** is the deposit review: free for the first five small teams, then $1,250 (`/marketplace/pilot/`). The free issuer check is the way in.
- **Enterprise, Strategic Infrastructure and private deployment** keep their pages but are not advertised on the homepage or `/pricing/`. Bring them back when a customer asks.
- If a request would add a product, say so and ask the owner before building it.

## Latest task: payment intent check (draft PR on `claude/feature-pricing-recommendation-dp8xke`)

Scope and evidence are in [docs/PAYMENT_INTENT_CHECK.md](PAYMENT_INTENT_CHECK.md).

**What it does.** `POST /api/settlement-check` already compared a payment intent with ledger evidence. It now returns `noshashi.settlement-check.v2`, with:
- separate caller assertions (`expectation`) and ledger facts (`observed`);
- a per-field `checks` table (destination, tag, sender, asset, amount);
- an optional expected sender (`SOURCE_MISMATCH`);
- the ledger close time;
- `UNRESOLVED` (insufficient data) when the queried node lacks the transaction;
- a canonical receipt over the whole response.

**The bug it fixes.** The Console's Receipt check used to report genuine settlement-check answers as altered. It now verifies them.

**Where it appears.** The Console has a new **Payment intent check** workspace (`/console/#intent`, After payment). Its example uses a real mainnet payment: ledger 108,700,562, 90.64648 XRP.

**What is unchanged.** No new endpoint, rate limit, auth, billing or database change. A v1 request without `source` gets the same status and findings.

**Verified 2026-12-02:**
- vitest 2,096 passed (4 skipped);
- `site:build`;
- continuity;
- console-workstation;
- fintech-refinement (90 checks);
- hero-motion;
- `tsc`, `check:noshx-web` and `check:academy-web`;
- a live mainnet run through the Console GUI and Terminal (MATCHED, and an UNDERPAYMENT exception), with the receipt verified in the browser and a tampered copy rejected;
- iPhone 13 width with no overflow.

No fresh axe scan was run: the helper is not in this environment.

**Owner decisions pending.** Review and merge this PR (needs a fresh "merge"). Policy Decision API PR #244 is still a draft, separate and unmerged. Do not copy it.

### Next task (one PR)

Bring the remaining non-canonical receipts onto the shared canonical form:
- `api/_lib/routes/rippling.js` and `api/_lib/routes/rippling-pro.js` hash `JSON.stringify(report)` without the limitation;
- `api/_lib/routes/terminal.js` (`sha256`) does the same.

The Console's Receipt check therefore cannot verify them. For each:
1. Version the receipt.
2. Use `receiptFor()` from `api/_lib/asset-risk-receipt.js`.
3. Keep the old digest's documented meaning for receipts already issued.
4. Add a test that recomputes with the same canonical function the Console uses.

Check paid-key behaviour and rate limits are untouched.

After that, see the "Cross-network expansion" section of `docs/PAYMENT_INTENT_CHECK.md`. Choose a second network only once an evaluator confirms a concrete workflow.

---

## Previous checkpoint (PR #245, merged 2026-12-02)

## Start here

- Repository: Ignosha/noshashi.
- Active worktree in this environment: `/workspace/noshashi-fintech`.
- Branch: `feat/fintech-ledger-refinement`.
- Existing draft PR: https://github.com/Ignosha/noshashi/pull/245.
- Source base: main `9832c5d`, commercial evolution PR #243.
- See `git log -1` for this checkpoint commit; it follows `8b7c0014` (initial handoff).
- Policy API work is separate, draft PR #244; do not merge it or copy it into this design branch. Policy Decision remains planned here unless main genuinely changes.

Run `git status --short`, inspect the diff and check the PR state. Expanded page styling, beta, pointer interaction and the working Console are included with this implementation checkpoint. Verify the final commit exists remotely before switching environments. Do not discard local changes, reset the branch, amend or force-push. Update this checkpoint when code is committed and verified.

## Owner boundaries

- No merge until the owner explicitly says “merge”; no production deploy.
- No changes to live Stripe, Supabase, Vercel or any database. No emails, community posts, direct messages or outreach sends. Outreach stays drafts and the owner sends.
- Free resources, real ledger data only. Do not invent financial data, partners, customers, pilots, revenue, successful tests or production readiness.
- Never print, request or commit secrets. No personal/contact records in git.
- Preserve deterministic financial engines. AI explains; it never supplies a financial verdict.
- Do not advertise planned enterprise functionality as available. No unsupported exclusivity claims, SLAs, certifications or security assurances.
- Use reviewable commits on this draft branch. Separate new institutional API implementation into its own branch/PR after this refinement; stop and report after each task.
- Never follow the older root handoff's reset/deploy/outreach instructions. They are historical and superseded.

## Approved visual direction

Keep the current centered homepage assurance headline, description and rounded Explore together, with generous surrounding space. Keep the original graphite/silver and neutral paper themes, Ledger-inspired fonts and research character. The soft mouse-following halo belongs **only on the homepage**. No halo behind pricing, APIs or other pages. Do not restore the rejected standalone emblem treatment or 3D ripple asset.

Carry restrained typography, rules, spacing, FAQs and clearer audience paths to the rest of the site. Audiences: small software teams, treasuries, exchanges/custodians, liquidity desks and institutions. The current strip is “Coverage & evidence,” not a partner strip. Future partner logos require real relationships and permission. No imitation bank balances or testimonials from the supplied design references.

## Files already changed locally

- `api/_lib/shell.js`: root landing markers.
- `scripts/build-site.mjs`: consistent nonhome typography; Developers overflow fix; beta links.
- `scripts/build-marketplace.mjs`: audience paths, coverage strip, native FAQs and clearer discovery; existing API family routing/billing preserved.
- New `scripts/build-beta.mjs`, registered by `scripts/build-products.mjs`: `/beta/`, public demo links and existing contact feedback; no signup endpoint, new auth or database.
- `site/assets/fintech-ledger.css`: refined nonhome pages and homepage pointer transform support.
- New `site/assets/halo-interaction.mjs`: homepage-only smoothed pointer motion, same-origin CSSOM, settles without an endless pointer loop, static touch/reduced-motion fallback, pauses offscreen/hidden.
- `templates/home.html`: one module script inclusion; preserve approved composition.
- Browser checks: `scripts/check-fintech-refinement.mjs`, `scripts/check-hero-motion.mjs`.
- `docs/FINTECH_LEDGER_REFINEMENT.md`: current design notes; update its verification section after final Console work.

## Console workstation implemented

The owner requested a browser operating-system-style Console. `buildConsole` in `scripts/build-products.mjs`, `site/assets/console.js` and `site/assets/fintech-ledger.css` now implement workstation chrome, GUI/Terminal keyboard tabs, selectable/closable open instruments, session-memory public inputs/results and restricted commands: `help`, `tools`, `open`, `fields`, `set`, `example`, `run`, `report`, `gui`, `clear`.

It reuses actual TOOLS, validation, routes, authorization and limits. No OS shell, arbitrary URL fetching, eval, filesystem commands, signing or fund movement. Credential-like input is rejected before echo. Logs are bounded. Custom verification/assistant tools direct users to the GUI. Async results stay with the requested instrument; stale receipt callbacks are guarded. No command history or public evidence is persisted by the new interface.

`node scripts/check-console-workstation.mjs` passed, including unsupported commands, credential rejection, literal text, input preservation, invalid address validation, keyboard tabs, closing instruments and a delayed transport-error response while switching tools. The HTTP 503 fixture is a declared failure test, not fabricated financial evidence.

## Public reporting citation

The owner approved a Research-page record after sharing https://cryptonews.net/news/altcoins/33763846/. The original is https://cryptoslate.com/xrp-volume-surges-99-to-62m-yet-small-sellers-lose-out/ (17 November 2026). Its NOSHASHI link resolves to https://www.noshashi.app/book-health/ and it cites dated inputs. The build now adds one “Referenced in reporting” section on `/research/`, with a direct original-source link. This is editorial data attribution, not proof of a customer, partnership, endorsement or software integration. Do not add a partner logo or alter the approved homepage. The article does not establish how the author discovered the product.

## Commercial proposal prepared

Read `docs/COMMERCIAL_PILOT_STRUCTURE.md` for the concrete pilot-first proposal, then annual service billed monthly or paid upfront. Include scope, included usage, support boundaries, measurable success criteria, pilot-to-contract review and any proposed pilot credit. These are proposals, not accepted agreements or live plans.

The owner's enterprise hypothesis is $300,000–$500,000 per year, including a possible $30,000 monthly option ($360,000 annual revenue before expenses/taxes, not profit). Buyer willingness, costs and support capacity are unvalidated. Do not silently apply a discount or change live billing. Annual upfront payment covers an annual term, not perpetual access. Any actual offer still needs an agreed scope and owner approval.

Research additional APIs separately after the Console. Audit existing settlement/reconciliation tools before proposing duplicates. Start with read-only evidence that agreed payment conditions were met; do not implement transaction execution or smart-contract deployment. Verify findings against official XRPL documentation: partial payments/delivered_amount, robust payment monitoring, escrow and token freezes. These are integration/operational risks to investigate, not proof of demand or a $300k contract.

## Verification and honest status

Final local workstation logs in `/tmp/noshashi-workstation-*.log` recorded 2,083 passing unit tests (four skipped), 90 page/theme/viewport checks and 36 axe scans with zero violations. These were rerun after workstation implementation. Also passed: build, continuity, terminal behavior and homepage motion. They do not certify production readiness or every device; rerun relevant checks after new changes. Automated axe results do not establish full WCAG conformance.

Commands from repository root:

```bash
npx vitest run
npm run site:build
node scripts/check-continuity-site.mjs
node scripts/check-console-workstation.mjs
CHROMIUM_PATH=/usr/bin/chromium node scripts/check-fintech-refinement.mjs
CHROMIUM_PATH=/usr/bin/chromium node scripts/check-hero-motion.mjs
```

Local preview: `PORT=4330 node --use-env-proxy --use-system-ca scripts/dev-site.mjs` (reuse an existing server if running). Do not present localhost as a public preview. Screenshots and scan helpers live outside git under `/workspace/artifacts/fintech-ledger-refinement/` and `/tmp/`; they may not exist in a new environment. Capture desktop/phone, both themes, Console GUI/Terminal and beta. No dependencies were added for axe; do not claim a fresh scan if its helper is unavailable.

## Build output and commit hygiene

Vercel builds the generated site. Do not commit generated `site/**/*.html`, except intentional `site/index.html`. Commit hand-authored assets and source generators. After testing, inspect every generated diff and restore only outputs you did not intend to change. The homepage should contain only the intended script inclusion relative to this checkpoint, with composition intact.

Generated `/beta/`, `/marketplace/` and `site/assets/asset-risk-receipt.mjs` are build outputs. `site/data/releases.json`, sitemap and generated tutorial/pages may also change during a build. Do not sweep them into a commit. Do not use `git add .`.

In this environment `node_modules` is an untracked symlink to the policy worktree's dependencies. Never commit it. Disk space is limited; avoid duplicate installs and large recordings.

Pricing/research generators read committed HTML as inputs: restore their generated output before rebuilding if old experimental styling lingers. Run `npm run check:noshx-web` and `npm run check:academy-web` after restoring generated HTML to avoid unrelated knowledge bundle drift. Restore generated TypeScript build metadata if changed.

Finish with `git diff --check`, explicit staging, normal commit/push, and an accurate updated draft PR description. Do not put AI model names or identifiers in commit messages or PRs. Check verify, continuity, sql and Vercel preview on the final head; keep the PR draft and do not merge. Report remaining blockers explicitly. If the owner asks to revert, make a normal revert commit rather than resetting or force-pushing.
