# NOSHX cloud explanation preview

Default: off. No new cloud hardware, subscription, training, model calls,
background jobs or automatic uploads are required for the built-in experience.

On the website, Support → Review this deposit → Explain this result.
The apps use synthetic sample outcomes, never an active case or conversation.
The hosted model selects between two case-specific explanations written in
the same versioned catalog. The server rejects free-form output, and the UI
independently checks the returned sentence. A failure returns the built-in
explanation with an explicit label. This does not replace any existing models
or providers used by general NOSHX chat.

## Enable a private pilot

1. Compare published regional electricity data and current latency/price for
   one small, scale-to-zero model service. Use one verified region and no
   cross-region failover for the pilot. Configure a hard provider-side quota or
   prepaid limit first; the gateway's local limiter is not a billing cap.
2. Set server-only environment variables on an isolated approved NOSHASHI
   deployment: `NOSHX_CLOUD_ENDPOINT` (full HTTPS chat-completions URL),
   `NOSHX_CLOUD_MODEL`, `NOSHX_CLOUD_KEY`, `NOSHX_CLOUD_REGION`, and
   `NOSHX_PREVIEW_TOKEN` (32–128 base64url characters). Never use a wallet
   key for any of these. Leave `NOSHX_CLOUD_ENABLED` unset until ready. Then
   set it to `true` and issue the preview token privately. Preview origin
   requests can be validated with the API directly before enabling the
   canonical UI. The desktop samples use the canonical host.
3. Test with synthetic cases. Record hosted vs built-in mode, the end-to-end
   Run `node scripts/noshx-cloud/benchmark.mjs` with no network; add `--hosted`
   only after provisioning a capped canonical pilot and setting its preview token.
   median and p95, provider-billed units and costs, plus the model's region.
   Estimate operational emissions only with actual energy measurements or
   provider estimates paired with observed local grid intensity over run
   times; otherwise mark emissions unknown. Compare against built-in and
   report if the model is slower, more expensive, or adds no useful value.
4. Turn the cloud toggle off and revoke the preview token after the test.
   Do not put the gated endpoint on a public pricing plan until there's
   account-level auth, distributed rate limiting, and a tested spend cap.

## Forecast planning

`pickWindow` is a pure planner for deferrable training/batch jobs only. Supply
hourly rows with `region`, `source`, `issued`, `start` (timestamps in epoch
milliseconds), and `gramsPerKwh`, from a single consistent grid-data source
and one latest forecast per region. Pass only approved regions, a deadline,
and the full estimated job duration. It rejects stale or incomplete windows,
never starts a job, and does not attach an emissions claim to the prediction.
Use a deadline/fallback appropriate to the job, not a policy gate for live reviews.

Sources: [Google Cloud region carbon data](https://cloud.google.com/sustainability/region-carbon)
and [Green Software Foundation Carbon Aware SDK](https://carbon-aware-sdk.greensoftware.foundation/docs/overview).
