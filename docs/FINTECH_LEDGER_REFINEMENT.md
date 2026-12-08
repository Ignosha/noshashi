# Fintech Ledger refinement

Review branch based on main `9832c5d` (Commercial Platform Evolution, #243).

The circular emblem, existing font families and Ledger identity remain. The palette is the original near-black, graphite and silver, with a neutral paper light theme. Financial state colors remain reserved for actual signals. A scoped stylesheet adds crisp table rules and compact controls. No new packages or financial values were added.

The Console now opens as a browser workstation with NOSHASHI chrome, GUI/Terminal tabs, open-instrument switching/closing, a compact heading, optional onboarding and credentials disclosures, a grouped workspace list and an investigation reading guide. Public form inputs and actual responses survive switching instruments in memory only. Instrument descriptions expand on demand. On a first phone visit the list is collapsed so the form is immediately accessible; an explicit saved choice wins thereafter. The command palette, credential storage and public examples retain their existing behavior. Phone inputs use 16px text to avoid automatic input zoom.

The homepage keeps its approved composition: an unboxed assurance headline, the existing sans-serif/italic treatment and a pill-shaped Explore anchor. The headline, description and button stay together as one compact group, centered in a spacious hero. The silver/graphite halo is exclusive to this homepage. Slow CSS waves animate transforms and opacity while the gradients and blur stay static. A small, dependency-free pointer controller adds smoothed parallax through the existing same-origin stylesheet's CSSOM. Its frame request stops once the target settles; it cancels when hidden, off-screen or reduced motion is selected. Touch keeps the static halo. Pointer positions remain local and are not collected or sent. The layers cannot intercept input and the text stays still. The ledger status, assurance overview, APIs, Console and Continuity workflow remain in their existing positions below it.

## Console command interface

The terminal is a restricted interface to the existing read-only tools, not a system shell. `help`, `tools`, `open`, `fields`, `set`, `example`, `run`, `report`, `gui` and `clear` reuse actual tool definitions and form validation. Unknown commands issue no request. Credential-like text is rejected before echo; no command history is persisted. Log entries and displayed JSON are bounded, and text renders with textContent. Existing optional GUI credentials are never printed by the command interface.

Requests capture their original instrument. Late results are cached for that instrument instead of being rendered under another; stale receipt-verification callbacks cannot overwrite the selected report. Concurrent standard requests are blocked by the shared run state. No arbitrary URL fetcher, eval, filesystem access, signing or fund movement was added. These restrictions are tested browser behavior, not an independent security assessment. Existing API keys/authentication and financial calculations retain their behavior.

## Site-wide design direction

- Inter headlines with Instrument Serif emphasis, IBM Plex Mono metadata, restrained rules and rounded primary actions carry the homepage's visual language into the primary navigation pages. Technical documentation articles retain compact headings; the Console keeps its controls near the top.
- API and pricing introductions use quiet backgrounds with no halo. Research, Developers, Documentation and Support use matching hierarchy and spacing. No third-party fonts or assets were copied.
- The API page introduces small teams/builders, treasury teams, exchanges/custodians, trading/liquidity desks and institutional/audit reviewers through workflow-specific links. Its native FAQ rows work with the keyboard.
- The current wordmark strip is labeled **Coverage & evidence** and describes XRP Ledger, RLUSD, USDC on XRPL and SHA-256 receipts. These are not customer or partner claims. A future moving partner-logo strip requires confirmed relationships, approved assets and permission; no placeholder partners are published.
- Research includes a dated “Referenced in reporting” entry linking the original CryptoSlate analysis, which explicitly cites NOSHASHI data. It makes no customer, partnership or endorsement claim. The homepage is unchanged by that addition.
- `/beta/` provides browser-first evaluation, three public demo routes and a feedback link to the existing contact form. It adds no database, signup endpoint, auth provider or automatic enrolment. Dedicated testing and paid access remain separately approved.

Official visual references reviewed: [Ledger](https://www.ledger.com/), [Mercury](https://mercury.com/) and [Stripe Treasury](https://stripe.com/treasury), alongside the owner's supplied finance-layout images. These informed restraint, page rhythm and product discovery; their banking claims, balances, customer logos and media are not used.

The owner supplied [Cirform by Ronald Olsen / Awsmd](https://dribbble.com/shots/26684193-Cirform-AI-Finance-Website) as a layout and motion reference. Its media, text, branding and example figures are not included. Below the hero, connected document forms map to the existing Authority, Liquidity and Evidence controls and tool links, including on phones. Document emphasis responds to selection; a short hover/focus transition respects reduced motion. This conceptual illustration explicitly shows no financial data.

API discovery uses a compact family index and more readable contract tables. Pricing uses the shared header and saved theme without changing its plans, amounts or billing actions. Policy Decision stays planned on this branch: the independent API PR is not included.

## Verification

- `npx vitest run`: 166 files passed, one skipped; 2,083 tests passed, four skipped. Existing module-format warnings and a non-fatal git fixture diagnostic appeared.
- `npm run site:build`: completed, including portal, account and Continuity browser packaging. Public source reads were permitted; no production deployment was requested.
- `npx tsc --noEmit`: completed without errors.
- `node scripts/check-continuity-site.mjs`: homepage and narrow-window static checks passed.
- `CHROMIUM_PATH=/usr/bin/chromium node scripts/check-fintech-refinement.mjs`: 90 page/theme/viewport checks passed at 320, 390, 768, 1024 and 1440px in both themes. Covers all main navigation pages and beta, no page-wide overflow or exceptions, homepage-only halo, audience links, keyboard FAQs, beta demo routes, no new beta form, Console controls and navigation. No financial API or billing action is submitted.
- `node scripts/check-console-workstation.mjs`: restricted commands, public-input preservation, validation, keyboard tabs, safe text rendering, unsupported-request rejection and asynchronous workspace isolation passed. Its HTTP 503 fixture is explicitly a transport-error test, not invented ledger data.
- `CHROMIUM_PATH=/usr/bin/chromium node scripts/check-hero-motion.mjs`: verifies idle pause, hover play, phase preservation, pointer movement in both directions, settling, off-screen pause, stable foreground geometry, reduced-motion removal, static touch fallback and Explore navigation. These are bounded browser checks, not a performance score or a guarantee about every device.

An actual terminal request through the existing public rippling endpoint returned HTTP 200, verdict CLEAR, ledger 108707339 on 2026-12-02. This is one observed response, not a guarantee about future ledger state or availability.

Screenshots and browser/accessibility outputs are review artifacts outside git. Axe-core 4.10.3 reported zero violations in 36 page scans plus four additional terminal-panel scans: all main navigation pages plus beta, in both themes at 390px and 1440px. Axe runs outside the repository, with no dependency added. Automated scans are bounded evidence, not a claim of full WCAG conformance. Existing deterministic calculations, server authorization, billing and production configuration were not changed or newly certified by this visual review.

## Reverting

This refinement is isolated in its own PR. If it is merged and the owner requests a revert, revert the PR merge commit with a new commit and review it. Do not reset main or force-push. Before merging, closing this draft leaves the current production design in place. No database, billing or migration rollback is required.

Generated HTML is excluded except the intentionally updated homepage. Source templates and shared shell reproduce the refinement during the normal site build.
