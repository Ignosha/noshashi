# NOSHASHI continuation handoff

Updated 2026-12-02. This document is for the next coding session, including a different assistant if usage runs out. Inspect the actual checkout and PR before acting; this is a work-in-progress checkpoint, not a completion report.

## Start here

- Repository: Ignosha/noshashi.
- Active worktree in this environment: `/workspace/noshashi-fintech`.
- Branch: `feat/fintech-ledger-refinement`.
- Existing draft PR: https://github.com/Ignosha/noshashi/pull/245.
- Source base: main `9832c5d`, commercial evolution PR #243.
- Last code commit when this checkpoint was written: `f1f7f0a1`.
- Policy API work is separate, draft PR #244; do not merge it or copy it into this design branch. Policy Decision remains planned here unless main genuinely changes.

Run `git status --short`, inspect the diff and check the PR state. At this checkpoint, expanded page styling, beta, pointer interaction and initial workstation markup exist as **uncommitted local work**. A remote checkout may not contain those changes yet: verify files rather than assuming this document means they were pushed. Do not discard local changes, reset the branch, amend or force-push. Update this checkpoint when code is committed and verified.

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

## Next coding task: finish the Console workstation

The owner requested an interactive browser operating-system-style Console with NOSHASHI branding, a list of instruments, graphical workspaces and a working terminal.

**Incomplete:** `buildConsole` in `scripts/build-products.mjs` contains new workstation markup (GUI/Terminal tabs, open-instrument strip, terminal form/log, footer). The corresponding behavior in `site/assets/console.js` and workstation styling are not implemented at this checkpoint. Do not claim the terminal works or publish inert controls as finished.

Implement a restricted command interface reusing actual `TOOLS`, existing field validation and requests. Suggested commands: `help`, `tools`, `open <id>`, `fields`, `set <field> <public value>`, `example`, `run`, `report`, `gui`, `clear`. This is not an OS shell: no eval, arbitrary URLs, filesystem commands, signing or fund movement. Reject secret-looking input before echo/history; never expose the GUI API key. Use textContent, bounded log/history and in-memory public workspace state only. Custom receipt verification and assistant tools may direct users to their existing GUI.

Use proper tab keyboard/ARIA behavior, real selectable/closable instruments and mobile-accessible controls. Fix result races when switching tools: capture the requested tool, associate results with it, and prevent stale receipt-verification callbacks overwriting the active workspace. Keep actual read-only requests, authorization and limits intact. No fabricated successful responses. Add meaningful tests for command restrictions, credentials, keyboard behavior, workspace switching and real existing form behavior.

## Commercial proposal requested next

Prepare a concrete pilot-first proposal, then annual service billed monthly or paid upfront. Include scope, included usage, support boundaries, measurable success criteria, pilot-to-contract review and any proposed pilot credit. These are proposals, not accepted agreements or live plans.

The owner's enterprise hypothesis is $300,000–$500,000 per year, including a possible $30,000 monthly option ($360,000 annual revenue before expenses/taxes, not profit). Buyer willingness, costs and support capacity are unvalidated. Do not silently apply a discount or change live billing. Annual upfront payment covers an annual term, not perpetual access. Any actual offer still needs an agreed scope and owner approval.

Research additional APIs separately after the Console. Audit existing settlement/reconciliation tools before proposing duplicates. Start with read-only evidence that agreed payment conditions were met; do not implement transaction execution or smart-contract deployment. Verify findings against official XRPL documentation: partial payments/delivered_amount, robust payment monitoring, escrow and token freezes. These are integration/operational risks to investigate, not proof of demand or a $300k contract.

## Verification and honest status

Pre-workstation logs in `/tmp/noshashi-system-*.log` recorded 2,083 passing unit tests (four skipped), 90 page/theme/viewport checks and 36 axe scans with zero violations. Those checks **predate the incomplete workstation changes** and do not certify the current final state. Re-run relevant checks after completing it; report actual output. Automated axe results do not establish full WCAG conformance.

Commands from repository root:

```bash
npx vitest run
npm run site:build
node scripts/check-continuity-site.mjs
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
