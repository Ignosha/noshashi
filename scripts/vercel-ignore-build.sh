#!/bin/sh
# Vercel's "Ignored Build Step" for the website (vercel.json ignoreCommand).
# Exit 0 skips the deployment; exit 1 builds it.
#
# Skipping saves the build, not the deployment: the free plan's limit of
# 100 deployments a day counts a skipped one too, because Vercel creates
# it before this runs. What saves the quota is creating fewer. The
# frontend/ and backend/ Vercel projects belonged to an earlier product
# whose code was removed on 2026-09-29; each directory keeps only the
# vercel.json that stops its project deploying (git.deploymentEnabled).
# Without it every push cost three deployments, which ran the quota out
# twice on 2026-09-24.
#
# The rule is an allowlist, so a mistake here costs a deployment and
# never a stale website. It skips only when EVERY changed file is known
# not to reach the site. The site build (scripts/build-site.mjs) reads
# templates/, site/, api/, docs/api/, CHANGELOG.md, SECURITY.md and three
# JSON files under src/lib. Browser builds also import shared components and
# TypeScript under src/lib. Changes to shared sources must rebuild the site. Anything
# unlisted, or a diff that cannot be computed, builds.

base="${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}"
changed=$(git diff --name-only "$base" HEAD 2>/dev/null) || exit 1

# Nothing changed means a redeploy of the same commit (the refresh hook,
# or a manual redeploy): always build it.
[ -z "$changed" ] && exit 1

app_only='^(\.claude/|outreach/|src-tauri/|src/App\.tsx$|src/main\.tsx$|src/.*__tests__/|tests/|\.github/|supabase/|frontend/|backend/|index\.html$|vite\.config\.mts$|vite\.noshx\.ts$|docs/IOS\.md$|HANDOFF\.md$|scripts/i18n-wip/|scripts/learn-videos/|scripts/noshx-model/|deploy/app-preview/|scripts/ad/)'

if printf '%s\n' "$changed" | grep -qvE "$app_only"; then
  exit 1
fi

echo "Only desktop-app files changed since $base; the website is unaffected, so this deployment is skipped."
exit 0
