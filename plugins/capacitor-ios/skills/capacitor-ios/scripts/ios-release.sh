#!/usr/bin/env bash
# Archive a Capacitor iOS app with manual App Store signing and upload it to
# App Store Connect. Run on a Mac with Xcode, from the project root.
#
# Required environment:
#   TEAM_ID              Apple team ID
#   BUNDLE_ID            the app's bundle identifier
#   PROFILE_NAME         App Store provisioning profile name (installed)
#   ASC_KEY_ID           App Store Connect API key id
#   ASC_ISSUER_ID        API key issuer id
#   ASC_KEY_P8           the .p8 private key contents (PEM). Inject from a secret store.
# Optional:
#   SIGNING_KEYCHAIN     path to a keychain holding the distribution identity
#   SIGNING_KEYCHAIN_PW  its password (unlocked before archiving)
#   BUILD_NUMBER         default: UTC yyyymmddHHMM
#   SCHEME               default: App
set -euo pipefail
: "${TEAM_ID:?}" "${BUNDLE_ID:?}" "${PROFILE_NAME:?}" "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}" "${ASC_KEY_P8:?}"
SCHEME="${SCHEME:-App}"
BUILD="${BUILD_NUMBER:-$(date -u +%Y%m%d%H%M)}"
OUT="${OUT_DIR:-build/ios-release}"
mkdir -p "$OUT"

if [ -n "${SIGNING_KEYCHAIN:-}" ]; then
  security unlock-keychain -p "${SIGNING_KEYCHAIN_PW:?}" "$SIGNING_KEYCHAIN" >/dev/null
fi

log() { local name=$1; shift; "$@" >"$OUT/$name.log" 2>&1 || { grep -E "error:|rovisioning" "$OUT/$name.log" | tail -20; echo "failed; see $OUT/$name.log" >&2; exit 1; }; }

(cd ios/App && log archive xcodebuild -project App.xcodeproj -scheme "$SCHEME" -configuration Release \
  -destination generic/platform=iOS -archivePath "$PWD/../../$OUT/App.xcarchive" \
  CURRENT_PROJECT_VERSION="$BUILD" archive)
echo "archived build $BUILD"

auth="$(mktemp -d)"; trap 'rm -rf "$auth"' EXIT INT TERM
umask 077
printf '%s\n' "$ASC_KEY_P8" >"$auth/AuthKey.p8"
cat >"$OUT/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>signingStyle</key><string>manual</string>
  <key>signingCertificate</key><string>Apple Distribution</string>
  <key>teamID</key><string>$TEAM_ID</string>
  <key>provisioningProfiles</key><dict><key>$BUNDLE_ID</key><string>$PROFILE_NAME</string></dict>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
log upload xcodebuild -exportArchive -archivePath "$OUT/App.xcarchive" -exportOptionsPlist "$OUT/ExportOptions.plist" \
  -exportPath "$OUT/export" -authenticationKeyPath "$auth/AuthKey.p8" \
  -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID"
if grep -q "BEGIN PRIVATE KEY" "$OUT/upload.log"; then rm -f "$OUT/upload.log"; fi
echo "uploaded build $BUILD; processing usually takes 3-15 minutes"
