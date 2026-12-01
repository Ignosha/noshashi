# Fintech Ledger refinement

Review branch based on main `9832c5d` (Commercial Platform Evolution, #243).

The circular emblem, existing fonts, editorial hierarchy and Ledger identity remain. A scoped stylesheet introduces warm paper and graphite surfaces, restrained brass selection cues, crisp table rules and compact controls. No new packages, decorative assets or financial values were added.

The Console now opens with a compact heading, optional onboarding and credentials disclosures, a grouped workspace list and an investigation reading guide. On a first phone visit the list is collapsed so the form is immediately accessible; an explicit saved choice wins thereafter. The command palette, credential storage and public examples retain their existing behavior. Phone inputs use 16px text to avoid automatic input zoom.

The homepage keeps the original explanatory diagram and Continuity workflow. API discovery uses a compact family index and more readable contract tables. Pricing uses the shared header and saved theme without changing its plans, amounts or billing actions. Policy Decision stays planned on this branch: the independent API PR is not included.

## Verification

- `npx vitest run`: 166 files passed, one skipped; 2,083 tests passed, four skipped. Existing module-format warnings and a non-fatal git fixture diagnostic appeared.
- `npm run site:build`: completed, including portal, account and Continuity browser packaging. Public source reads were permitted; no production deployment was requested.
- `npx tsc --noEmit`: completed without errors.
- `node scripts/check-continuity-site.mjs`: homepage and narrow-window static checks passed.
- `CHROMIUM_PATH=/usr/bin/chromium node scripts/check-fintech-refinement.mjs`: checks built pages at 320, 390, 768, 1024 and 1440px in both themes, no horizontal overflow or JavaScript exceptions, saved theme, Console palette, public example, keyboard disclosure, phone menu and persisted workspace visibility. No financial API or billing action is submitted by this script.

Screenshots and detailed browser/accessibility outputs are review artifacts outside git. Axe-core 4.10.3 reported zero violations in 32 scans: homepage, Console, APIs, pricing, developers, documentation, research and support, in both themes at 390px and 1440px. It ran outside the repository, with no dependency added. Automated scans are bounded evidence, not a claim of full WCAG conformance. Existing deterministic calculations, server authorization, billing and production configuration were not changed or newly certified by this visual review.

## Reverting

This refinement is isolated in its own commit and PR. If it is merged and the owner requests a revert, revert that commit (or the PR merge commit) with a new commit and review it. Do not reset main or force-push. Before merging, closing this draft leaves the current production design in place. No database, billing or migration rollback is required.

Generated HTML is excluded except the intentionally updated homepage. Source templates and shared shell reproduce the refinement during the normal site build.
