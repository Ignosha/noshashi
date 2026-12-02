# Fintech Ledger refinement

Review branch based on main `9832c5d` (Commercial Platform Evolution, #243).

The circular emblem, existing font families and Ledger identity remain. The owner’s follow-up restores the original near-black, graphite and silver palette, with the neutral paper light theme. Financial state colors remain reserved for actual signals. A scoped stylesheet adds crisp table rules and compact controls. No new packages or financial values were added.

The Console now opens with a compact heading, optional onboarding and credentials disclosures, a grouped workspace list and an investigation reading guide. On a first phone visit the list is collapsed so the form is immediately accessible; an explicit saved choice wins thereafter. The command palette, credential storage and public examples retain their existing behavior. Phone inputs use 16px text to avoid automatic input zoom.

The homepage opens with an unboxed assurance headline, the existing sans-serif/italic treatment and a pill-shaped Explore anchor. The headline, description and button stay together as one compact group, centered horizontally and vertically in a large hero that fills the viewport below the header. Short screens can grow vertically to avoid clipping. A soft silver/graphite halo sits behind the group, with a corresponding shadow treatment in the light theme. Fine-pointer hover adds slow, counter-moving waves using only CSS transforms and opacity over the static gradients; the blur and gradients themselves do not animate. Motion pauses in place on exit and resumes from the same phase on re-entry. Touch and reduced-motion settings keep the static halo. There is no new JavaScript loop, asset or dependency, and the layers cannot intercept pointer input. The hero has no ripple image. The ledger connection bar follows the hero. The bordered assurance workspace, enterprise API call to action, Console and featured Continuity workflow all sit beneath it. The original circular brand mark remains in the header; it is not used inside the conceptual document illustration.

The owner supplied [Cirform by Ronald Olsen / Awsmd](https://dribbble.com/shots/26684193-Cirform-AI-Finance-Website) as a layout and motion reference. Its media, text, branding and example figures are not included. Below the hero, connected document forms map to the existing Authority, Liquidity and Evidence controls and tool links, including on phones. Document emphasis responds to selection; a short hover/focus transition respects reduced motion. This conceptual illustration explicitly shows no financial data.

API discovery uses a compact family index and more readable contract tables. Pricing uses the shared header and saved theme without changing its plans, amounts or billing actions. Policy Decision stays planned on this branch: the independent API PR is not included.

## Verification

- `npx vitest run`: 166 files passed, one skipped; 2,083 tests passed, four skipped. Existing module-format warnings and a non-fatal git fixture diagnostic appeared.
- `npm run site:build`: completed, including portal, account and Continuity browser packaging. Public source reads were permitted; no production deployment was requested.
- `npx tsc --noEmit`: completed without errors.
- `node scripts/check-continuity-site.mjs`: homepage and narrow-window static checks passed.
- `CHROMIUM_PATH=/usr/bin/chromium node scripts/check-fintech-refinement.mjs`: checks built pages at 320, 390, 768, 1024 and 1440px in both themes, no horizontal overflow or JavaScript exceptions, centered/unboxed hero without the ripple image, pill-shaped Explore navigation, status/details ordering, saved theme, keyboard-operated reading paths and tool links, Console palette, public example, keyboard disclosure, phone menu and persisted workspace visibility. No financial API or billing action is submitted by this script.
- `CHROMIUM_PATH=/usr/bin/chromium node scripts/check-hero-motion.mjs`: passed in both themes. Verifies idle pause, hover play, frozen phase on exit, smooth resume, transform/opacity-only keyframes, stable foreground geometry, reduced-motion removal, static touch fallback and Explore navigation. These are bounded browser checks, not a performance score or a guarantee about every device.

Screenshots and detailed browser/accessibility outputs are review artifacts outside git. The latest homepage-only revision is checked with axe-core 4.10.3 in both themes at 390px and 1440px (four scans, zero violations). Earlier in the branch, 32 scans across homepage, Console, APIs, pricing, developers, documentation, research and support reported zero violations. Axe runs outside the repository, with no dependency added. Automated scans are bounded evidence, not a claim of full WCAG conformance. Existing deterministic calculations, server authorization, billing and production configuration were not changed or newly certified by this visual review.

## Reverting

This refinement is isolated in its own PR. If it is merged and the owner requests a revert, revert the PR merge commit with a new commit and review it. Do not reset main or force-push. Before merging, closing this draft leaves the current production design in place. No database, billing or migration rollback is required.

Generated HTML is excluded except the intentionally updated homepage. Source templates and shared shell reproduce the refinement during the normal site build.
