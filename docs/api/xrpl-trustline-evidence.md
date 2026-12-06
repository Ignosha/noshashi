# Pinned RippleState trust-line evidence (research)

`scripts/xrpl-trustline-evidence.mjs` provides an offline, fail-closed parser and two-provider comparator for XRPL `RippleState` ledger objects.

- Request must identify **issuer**, **holder**, **currency**, and a specific **validated ledger hash**.
- Requires the returned `RippleState` LowLimit and HighLimit issuer accounts and currencies to match the requested pair. It interprets **issuer-side** flags based on which account is the low or high party.
- RippleState freeze and authorization flags are side-specific. The issuer authorization bits are `lsfLowAuth` (`0x00040000`) and `lsfHighAuth` (`0x00080000`). The owner reserve bits `0x00010000` and `0x00020000` have no authorization meaning. [XRPL RippleState flags](https://xrpl.org/docs/references/protocol/ledger-data/ledger-entry-types/ripplestate#ripplestate-flags)
- Missing, unvalidated, contradictory or wrong-ledger responses remain **UNKNOWN**. Two agreeing RPC observations are **not independent cryptographic authentication**.
- The authorization flag being unset does **not** by itself mean a payment is prohibited: `lsfRequireAuth` on the issuer's AccountRoot must be checked separately before drawing an authorization-policy conclusion.
- The issuer's global freeze is a separate AccountRoot control. The RippleState parser reports each party's deep-freeze flag. NoRipple, asset transfer eligibility, and signatures are outside its scope.

`scripts/xrpl-trustline-lookup.mjs` sends pinned `ledger_entry` requests to two fixed HTTPS providers, caps response size and time, and returns UNKNOWN when the providers fail or disagree. Mocked tests cover both issuer orientations and authorization set and clear. Public fixture coverage is documented below.

Run: `node --test scripts/xrpl-trustline-evidence.test.mjs scripts/xrpl-trustline-lookup.test.mjs scripts/case-ledger-controls.test.mjs`.

`lookupPinnedPaymentControls` now optionally accepts a currency and queries the destination-holder trust line with the explicit issuer; the composed read-only Case Review flags differences against supplied control claims. Missing trust-line evidence remains UNKNOWN and all case verdicts remain HOLD. This does not determine payment eligibility without issuer RequireAuth, global freeze, transfer restrictions, asset identity and authenticated institutional approval.

This is not a production preflight or evidence of institutional approval.

## Issuer RequireAuth interpretation

The pinned AccountRoot parser also observes `lsfRequireAuth` (0x00040000). The payment-controls composition exposes `issuerRequireAuth` and `issuerAuthorizationConditionMet`: the latter is only true when the issuer's RequireAuth flag is **known false**, or RequireAuth is **known true** and the issuer-side RippleState authorization bit is set. Missing issuer policy evidence leaves the condition UNKNOWN and prevents full corroboration. This field is **not** a transfer approval or authorization to release funds. Case Review flags active issuer freeze, trust-line freeze, and unmet issuer authorization condition but always remains HOLD.

Independent ledger-header authentication remains open.

## Opt-in live trust-line diagnostic

The read-only script `node scripts/xrpl-trustline-live-diagnostic.mjs` requires all four explicit environment variables: `NOSHASHI_TRUSTLINE_ISSUER`, `NOSHASHI_TRUSTLINE_HOLDER`, `NOSHASHI_TRUSTLINE_CURRENCY`, and `NOSHASHI_TRUSTLINE_LEDGER_HASH`. Use a **known existing** public trust line and a validated ledger hash that both fixed RPC providers retain. Without all four, it prints `SKIPPED` and makes no request. No private keys, credentials, transaction signing, or provider URL overrides are supported.

The script prints per-provider reason codes and an overall `UNKNOWN` when evidence is missing or conflicting. This diagnostic is intentionally not counted as a live pass by CI until a verified public fixture and observed provider interoperability are established. CI only checks the script syntax. Never interpret an `OBSERVED` or `CORROBORATED` RPC response as a cryptographic proof of ledger consensus.

### Mandatory diagnostic mode

Set `NOSHASHI_REQUIRE_LIVE_TRUSTLINE=1` alongside the four fixture variables to make missing fixture configuration, UNKNOWN evidence, or diagnostic exceptions exit nonzero. This is an opt-in local verification gate. Record the exact fixture source, validated ledger hash, provider diagnostics and exit status. The opt-in autopsy smoke checks a public RLUSD trust line at ledger 108,533,744. Both RPC sources returned `Flags=0x04920000` with the issuer on the high side. Issuer freeze, deep freeze, and owner reserve were set, and issuer authorization was clear. The [readiness report](../commercial/enterprise-readiness-continuation.md) records the fixture and other corroborated observations.

The standalone RippleState report includes `issuerDeepFrozen` and `holderDeepFrozen` as separate observations. Provider disagreement on either flag produces UNKNOWN. These fields describe raw ledger flags. The case review surfaces a separate reason code for either side observed set while keeping the outcome on HOLD. Three-character currency codes preserve letter case. Hexadecimal spellings use uppercase for comparison.

Corroboration requires both providers to report the same low-side account and the same complete `Flags` value. A disagreement leaves freeze and authorization unknown even when the decoded issuer-side bits happen to match.

### Positive issuer-side authorization fixture

At validated ledger 108674259 (hash `1B88A032F6E4FADAA2417CCC827D9BD0E02488422898BE08B5475C03125550D1`), InFTF and Honeycluster returned the same RippleState flags, `0x00190000`. The high-side issuer was `rBBJjs9N54719B12jgqidAK22Z8eiiX9LM`, the holder was `ra27urhCHkzz9BRMmtZctxFxnm2QYqZp9t`, and the currency was `424C41434B4F5554000000000000000000000000`. The issuer authorization bit was set and the issuer freeze bit was clear. Both pinned account_info responses separately reported issuer AccountRoot flags `0x40980000`, with RequireAuth clear. The live autopsy smoke checks the trust-line observation.

At validated ledger 108674298 (hash `D4F70D049BE0F09BFCEBAFC67942A90CEEACBF0EC214E725CB292F0FD7FA5814`), both providers also reported a positive RequireAuth fixture. Issuer `rDgoZHy4SLPs4jhJZqkyaXX4iEsEUkCAVp` had AccountRoot flags `0x80840000`. Its trust line with `rEjyLAVdnb5KGpemb7M6x9iKWcsXLuMij3` in currency `444C442D32352D5452452D313031362D4D000000` had flags `0x00260000`, including low-side authorization. The smoke test checks the composed condition and requires payment authorization to remain false.

AccountRoot corroboration requires the same full flags value from both providers at the pinned ledger. Any disagreement leaves the destination tag, global freeze, and RequireAuth observations unknown.

To verify a positive issuer global-freeze observation, run `NOSHASHI_FREEZE_ACCOUNT=<issuer> NOSHASHI_FREEZE_LEDGER_HASH=<validated-hash> node scripts/xrpl-account-root-live-diagnostic.mjs` with the actual public values. Exit zero requires matching pinned observations with global freeze set. Offline tests use synthetic provider responses.

Positive AccountRoot fixture observed December 4, 2026: account `rwHc31GfWbVMVfPThJ8GfAsAoWDBc6SXJK`, validated ledger `108763018`, hash `05CC6328ECC920F4145F6A2C56D1575885CF0D4FB8E3D1D600D04ECA1D9087DF`. InFTF and Honeycluster returned identical flags `0x00440000`, with global freeze set. This fixture establishes account-level control evidence. Issuance of a specific asset remains unverified.

The AccountRoot diagnostic includes the corroborated ledger index and issuer RequireAuth flag in its JSON output. Unknown evidence leaves these values null.

The live smoke uses the BPG XAU issuer `rcoef87SYMJ58NAFx7fNM5frVknmvHsvJ` at the same validated ledger and hash. InFTF and Honeycluster returned AccountRoot flags `0x00ca0000`, including global freeze, and the same XAU RippleState for holder `r9jYnFWi6btRmUSCmqGroyfA4wo5vfX3cQ`. The issuer occupies the low side and the balance of `-0.097 XAU` represents `0.097 XAU` held on this line. This fixture establishes an outstanding balance on one line at the pinned ledger. Source for the issuer's delisting notice: https://support.gatehub.net/hc/en-us/articles/24697584224530-Discontinuation-of-BPG-GateWay-and-Delisting-of-XAU-Token
