#!/bin/bash
set -euo pipefail

if [ "$(uname -s)" != "Darwin" ]; then
  echo 'This build requires macOS with Apple Command Line Tools or Xcode.' >&2
  exit 1
fi
TASK_ROOT="$(cd "$(dirname "$0")" && pwd)"
TASK_DIST="$TASK_ROOT/dist"
TASK_APP="$TASK_DIST/NOSHASHI Operator.app"
TASK_SDK="$(xcrun --sdk macosx --show-sdk-path)"
TASK_REPO="$(cd "$TASK_ROOT/.." && pwd)"
# Version and build number: CI sets these from the workflow run, so every
# release has a higher build number and installed apps update to it.
TASK_VERSION="${OPERATOR_VERSION:-0.2.0}"
TASK_BUILD="${OPERATOR_BUILD:-1}"
TASK_NAME="NOSHASHI-Operator-$TASK_VERSION-macOS12-universal"

mkdir -p "$TASK_DIST" "$TASK_DIST/objects"
if [ -e "$TASK_APP" ]; then
  echo 'App output already exists; use a clean dist directory for a new build.' >&2
  exit 1
fi
# The add-on (Today, leads ledger, voice, menu bar panel, NOSHX) is built
# from operator-desktop/web with the repository's packages (npm ci first).
(cd "$TASK_REPO" && node operator-desktop/web/build.mjs)
mkdir -p "$TASK_APP/Contents/MacOS" "$TASK_APP/Contents/Resources"
cp "$TASK_ROOT/Info.plist" "$TASK_APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $TASK_VERSION" -c "Set :CFBundleVersion $TASK_BUILD" "$TASK_APP/Contents/Info.plist"
# One-click Google sign-in: when the build has NOSHASHI's own OAuth client
# (GitHub secrets OPERATOR_GOOGLE_CLIENT_ID and OPERATOR_GOOGLE_CLIENT_SECRET),
# stamp it into Info.plist. Both are checked and never printed. Without them
# the app asks for an OAuth client in Voice & accounts, as before.
if [ -n "${OPERATOR_GOOGLE_CLIENT_ID:-}" ] && [ -n "${OPERATOR_GOOGLE_CLIENT_SECRET:-}" ]; then
  if printf '%s' "$OPERATOR_GOOGLE_CLIENT_ID" | grep -Eq '^[0-9]{6,30}-[A-Za-z0-9_]{8,64}\.apps\.googleusercontent\.com$' \
     && printf '%s' "$OPERATOR_GOOGLE_CLIENT_SECRET" | grep -Eq '^[!-~]{8,200}$'; then
    /usr/libexec/PlistBuddy -c "Add :NOSHASHIGoogleClientID string $OPERATOR_GOOGLE_CLIENT_ID" \
      -c "Add :NOSHASHIGoogleClientSecret string $OPERATOR_GOOGLE_CLIENT_SECRET" "$TASK_APP/Contents/Info.plist" >/dev/null
    echo 'Built-in Google sign-in: on.'
  else
    echo 'Built-in Google sign-in: the OAuth client secrets are malformed; building without them.' >&2
  fi
else
  echo 'Built-in Google sign-in: off (no OAuth client secrets in this build).'
fi
for TASK_FILE in index.html style.css app.js plus.js plus.css menubar.html menubar.js; do
  cp "$TASK_ROOT/ui/$TASK_FILE" "$TASK_APP/Contents/Resources/"
done
cp "$TASK_ROOT/SETUP.html" "$TASK_ROOT/THIRD_PARTY.md" "$TASK_APP/Contents/Resources/"
if [ -f "$TASK_ROOT/assets/AppIcon.icns" ]; then
  cp "$TASK_ROOT/assets/AppIcon.icns" "$TASK_APP/Contents/Resources/AppIcon.icns"
elif [ -f "$TASK_REPO/src-tauri/icons/icon.icns" ]; then
  cp "$TASK_REPO/src-tauri/icons/icon.icns" "$TASK_APP/Contents/Resources/AppIcon.icns"
else
  echo 'Missing NOSHASHI app icon.' >&2
  exit 1
fi

for TASK_ARCH in arm64 x86_64; do
  xcrun swiftc -swift-version 5 -parse-as-library -O \
    -sdk "$TASK_SDK" -target "$TASK_ARCH-apple-macos12.0" \
    -framework AppKit -framework WebKit -framework Security -framework AVFoundation -framework Speech -framework Network -framework CryptoKit \
    "$TASK_ROOT"/Sources/*.swift "$TASK_ROOT/Tests/NativeSmoke.swift" \
    -o "$TASK_DIST/objects/NOSHASHIOperator-$TASK_ARCH"
done
xcrun lipo -create "$TASK_DIST/objects/NOSHASHIOperator-arm64" "$TASK_DIST/objects/NOSHASHIOperator-x86_64" \
  -output "$TASK_APP/Contents/MacOS/NOSHASHIOperator"
chmod 755 "$TASK_APP/Contents/MacOS/NOSHASHIOperator"
# Ad hoc signing makes the bundle internally consistent. It does not verify a publisher or notarize the app.
codesign --force --sign - --timestamp=none --options runtime --entitlements "$TASK_ROOT/Operator.entitlements" --identifier com.noshashi.operator "$TASK_APP"
codesign --verify --deep --strict --verbose=2 "$TASK_APP"
"$TASK_APP/Contents/MacOS/NOSHASHIOperator" --native-self-test
python3 "$TASK_ROOT/verify-bundle.py" "$TASK_APP" > "$TASK_DIST/compatibility.json"

TASK_STAGE="$TASK_DIST/dmg-staging"
mkdir -p "$TASK_STAGE"
ditto "$TASK_APP" "$TASK_STAGE/NOSHASHI Operator.app"
ln -s /Applications "$TASK_STAGE/Applications"
cp "$TASK_ROOT/INSTALL.md" "$TASK_STAGE/Read before opening.txt"
hdiutil create -volname 'NOSHASHI Operator' -srcfolder "$TASK_STAGE" -format UDZO -ov \
  "$TASK_DIST/$TASK_NAME.dmg"
ditto -c -k --sequesterRsrc --keepParent "$TASK_APP" "$TASK_DIST/$TASK_NAME.zip"
(
  cd "$TASK_DIST"
  shasum -a 256 $TASK_NAME.dmg $TASK_NAME.zip > SHA256SUMS.txt
)
# The manifest the installed app reads to update itself (Sources/Updater.swift).
TASK_ZIP_SHA="$(shasum -a 256 "$TASK_DIST/$TASK_NAME.zip" | cut -d' ' -f1)"
python3 - "$TASK_DIST/operator-update.json" "$TASK_VERSION" "$TASK_BUILD" "$TASK_NAME.zip" "$TASK_ZIP_SHA" "${OPERATOR_NOTES:-}" <<'PY'
import json, sys
out, version, build, zipname, sha, notes = sys.argv[1:7]
json.dump({"version": version, "build": int(build), "zip": zipname, "sha256": sha, "minimumSystemVersion": "12.0", "notes": notes[:500]}, open(out, "w"), indent=2)
PY
echo 'Built universal macOS 12+ app, DMG, ZIP, compatibility evidence and SHA-256 checksums.'
