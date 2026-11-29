#!/usr/bin/env bash
# Build the Capacitor app for the iOS Simulator, install it, turn the software
# keyboard on, and run the XCUITest project in assets/uitest against it.
# Run on a Mac with Xcode and XcodeGen, from the project root.
#
# Required: APP_BUNDLE_ID   Optional: SIM_NAME (default "iPhone 17"), UITEST_DIR (default ios/UITests)
set -euo pipefail
: "${APP_BUNDLE_ID:?}"
SIM_NAME="${SIM_NAME:-iPhone 17}"
UITEST_DIR="${UITEST_DIR:-ios/UITests}"
OUT="build/uitest"; mkdir -p "$OUT"

SIM="$(xcrun simctl list devices available -j | python3 -c 'import json,sys; n=sys.argv[1]; d=json.load(sys.stdin)["devices"]; print(next(x["udid"] for v in d.values() for x in v if x["name"]==n))' "$SIM_NAME")"

(cd ios/App && xcodebuild -project App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator \
  -destination "id=$SIM" -derivedDataPath "$PWD/../../$OUT/app" CODE_SIGNING_ALLOWED=NO build >"../../$OUT/app-build.log" 2>&1) \
  || { grep error: "$OUT/app-build.log" | head; exit 1; }

# The software keyboard only appears with the hardware keyboard disconnected.
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcrun simctl boot "$SIM" 2>/dev/null || true
xcrun simctl bootstatus "$SIM" -b >/dev/null
xcrun simctl install "$SIM" "$OUT/app/Build/Products/Debug-iphonesimulator/App.app"

(cd "$UITEST_DIR" && xcodegen generate --quiet)
# TEST_RUNNER_<NAME> reaches the test process as <NAME>.
TEST_RUNNER_APP_BUNDLE_ID="$APP_BUNDLE_ID" xcodebuild test -test-timeouts-enabled YES -default-test-execution-time-allowance 180 \
  -project "$UITEST_DIR/UITests.xcodeproj" -scheme RunnerUITests -destination "id=$SIM" \
  -derivedDataPath "$OUT/tests" -resultBundlePath "$OUT/result-$(date +%s).xcresult" 2>&1 \
  | tee "$OUT/test.log" | grep -E "FRAMES|error:|Test Case .*(passed|failed)|\*\* TEST"
