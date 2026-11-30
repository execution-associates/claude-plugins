---
name: capacitor-ios
description: Wrap a web app (Effect UI, React, Vue, Svelte, plain Vite) in Capacitor and ship it to iOS through TestFlight without the classic WebView traps, above all the software keyboard covering inputs in bottom sheets, modals and forms pinned to the bottom of the screen. Covers project setup with Swift Package Manager, safe areas, native plugins behind a service, manual App Store signing from the command line, the one-time App Store Connect setup, and verifying layout in the iOS Simulator with an XCUITest that drives the installed app. Use this whenever someone wants to turn a web app into an iPhone/iPad app, build or sign a Capacitor app, upload to TestFlight, or reports that the keyboard hides a text field, a sheet jumps off screen when typing, or layout breaks on a notched iPhone, even if they don't mention Capacitor by name.
---

# Capacitor on iOS

Capacitor puts your built web app in a WKWebView inside a native shell. Most
of it works first time. What doesn't is predictable: the keyboard, safe
areas, signing and Apple's account setup. This skill is the path that works
plus the checks that prove it before a person installs the build.

## 1. Set up the web build for a native shell

- `base: "./"` in Vite (assets load from `capacitor://localhost/`).
- **Hash routing**, or a memory router: there's no server to rewrite deep
  paths.
- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`,
  then pad with `env(safe-area-inset-*)`. Define `--safe-top` etc. as CSS
  variables defaulting to `env(...)` and use those everywhere, so previews and
  tests can override them.
- Inputs at `font-size: 16px` or more, or iOS zooms the page on focus.
- Put device features (haptics, preferences, status bar, device info) behind
  one service with a Capacitor implementation and a web or in-memory one.
  Components never import a plugin. Most official plugins have web fallbacks,
  so the same build still runs in a browser.

## 2. Add iOS

```bash
npm i @capacitor/core @capacitor/keyboard        # plus the plugins you use
npm i -D @capacitor/cli @capacitor/ios
npx cap init "<App Name>" <bundle.id> --web-dir dist
npx cap add ios          # Swift Package Manager project; works on Linux too
npx cap sync ios         # after every web build
```

The generated `ios/App/CapApp-SPM/Package.swift` points into `node_modules`
by relative path. If you build on a different machine than the one that ran
`cap sync`, copy `ios/` together with each plugin's package folder at the
same relative path (pnpm keeps them under `node_modules/.pnpm/...`).

`capacitor.config.ts`, the parts that matter:

```ts
const config: CapacitorConfig = {
  appId: "com.example.app",
  appName: "Example",
  webDir: "dist",
  ios: {
    contentInset: "never",      // draw edge to edge; the app pads itself
    scrollEnabled: false        // see section 3; requires the app to scroll inside its own containers
  },
  plugins: {
    Keyboard: { resize: "native", resizeOnFullScreen: true },
    StatusBar: { overlaysWebView: true }
  }
}
```

## 3. The keyboard (read this before shipping any form)

**Symptom:** tap a text field in a bottom sheet (or any `position: fixed;
bottom: 0` UI) and the keyboard covers it. Then a "fix" that lifts the sheet
by the keyboard height makes it overshoot: the form flies off the top with a
blank gap above the keyboard.

**Why:** by default WKWebView lays the keyboard *over* the page without
resizing it, *and* scrolls the page to reveal the focused field. Fixed
elements are attached to a layout viewport that doesn't shrink. Lifting them
by the keyboard height (from `visualViewport`, or a UI kit's keyboard-inset
variable) stacks on top of iOS's own scroll, so the keyboard is counted twice.

**Fix (works):**

1. `@capacitor/keyboard` with `Keyboard: { resize: "native" }`: the web view
   itself shrinks to the space above the keyboard. Anything fixed to the
   bottom now sits on top of the keyboard with no math.
2. `ios.scrollEnabled: false`: stops iOS panning the whole page. Your screens
   must scroll inside their own containers (`overflow-y: auto` on a body
   region with `height: 100dvh` on the screen), which is good practice anyway.
3. Keep a library's keyboard tracking (such as Effect UI Kit's Drawer
   `virtualKeyboard`, or a `visualViewport` hook) for mobile Safari. In the app
   it measures zero once the web view resizes, so it doesn't double-count.
4. Size sheets with `max-height: calc(100dvh - var(--safe-top) - 24px)` and
   `overflow-y: auto`. With `resize: "native"`, `dvh` follows the keyboard.

Do not ship a keyboard fix you haven't seen working. Section 6 shows how to
check it in the Simulator.

More detail, the alternatives and their failure modes: `references/keyboard.md`.

## 4. Sign and archive from the command line

- Put manual signing on the **app target's Release configuration in the
  Xcode project** (`CODE_SIGN_STYLE = Manual`, `DEVELOPMENT_TEAM`,
  `CODE_SIGN_IDENTITY = "Apple Distribution"`,
  `PROVISIONING_PROFILE_SPECIFIER = "<profile name>"`), not on the
  `xcodebuild` command line. Command-line settings also reach the Capacitor
  Swift packages, which can't take a provisioning profile, and the archive
  fails.
- Set only the build number on the command line:
  `CURRENT_PROJECT_VERSION=$(date -u +%Y%m%d%H%M)`.
- Add `ITSAppUsesNonExemptEncryption = false` to `Info.plist` (if true for
  your app), or every build waits on an export-compliance question.
- Upload with an App Store Connect API key: `xcodebuild -exportArchive` with
  an ExportOptions plist (`method app-store-connect`, `destination upload`,
  `signingStyle manual`, `provisioningProfiles` mapping bundle ID to profile
  name) plus `-authenticationKeyPath/-authenticationKeyID/-authenticationKeyIssuerID`.
  Keep the `.p8` out of the repo, out of argv and out of logs: write it to a
  mode-600 temp file and delete it on exit.

`scripts/ios-release.sh` does archive and upload with all of this; it takes
its settings from environment variables. Details: `references/signing-and-testflight.md`.

## 5. One-time App Store Connect setup per app

An API key with less than the Admin role can upload and read but cannot
create these. Each new app needs them once, on Apple's websites:

1. Register the bundle ID (Certificates, Identifiers & Profiles → Identifiers).
2. Create an **App Store** provisioning profile for it with an Apple
   Distribution certificate whose private key is on the build Mac. Name it
   exactly what the project's `PROVISIONING_PROFILE_SPECIFIER` says. Install
   it under its UUID in `~/Library/MobileDevice/Provisioning Profiles/` (and
   `~/Library/Developer/Xcode/UserData/Provisioning Profiles/`).
3. Create the app record in App Store Connect (name must be unique on the
   App Store; SKU is yours).
4. In TestFlight, create an **internal group with automatic distribution**
   and add the testers. Without a group, an uploaded build is "Ready to
   Submit" and nobody can install it. With automatic distribution, every later
   upload reaches testers with no web step.

These steps need a signed-in Apple account with 2FA. If you're operating a
browser for someone, the verification code goes to *their* devices and
expires in minutes: have them ready before you start, and never retry a
rejected code repeatedly.

An Admin-role key allows `-allowProvisioningUpdates` (automatic signing),
which removes steps 1 and 2.

Processing after upload usually takes 3–15 minutes. Check with the App Store
Connect API (`GET /v1/builds?filter[app]=…`) until `processingState` is
`VALID`.

## 6. Verify in the Simulator before a human installs it

Run an XCUITest that drives the **installed** app by bundle ID, with the
hardware keyboard disconnected so the software keyboard appears as on a
phone. It taps real elements in the web view, waits for the keyboard and
asserts geometry:

```swift
let app = XCUIApplication(bundleIdentifier: "com.example.app")
app.launch()
app.webViews.buttons["New task"].firstMatch.tap()
let title = app.webViews.textFields.firstMatch
title.tap()
let keyboard = app.keyboards.firstMatch
XCTAssertTrue(keyboard.waitForExistence(timeout: 10))
XCTAssertGreaterThanOrEqual(title.frame.minY, 0)                 // not pushed off the top
XCTAssertLessThanOrEqual(title.frame.maxY, keyboard.frame.minY)  // not under the keyboard
```

`assets/uitest/` has a ready project (host app plus UI-test bundle, generated
with XcodeGen, so the app's own project is untouched). Copy it to
`ios/UITests/`, set the three element labels at the top of
`KeyboardTests.swift`, then run `APP_BUNDLE_ID=com.example.app scripts/run-uitest.sh`:
it builds the app for the Simulator, installs it, disconnects the hardware
keyboard and runs the tests. Add a test per sheet or bottom-pinned form.

Notes from practice:

- Accessible names are what XCUITest queries: give icon buttons an
  `aria-label` ("New task") and they become `app.webViews.buttons["New task"]`.
- Screenshots (`app.screenshot()`, `simctl io screenshot`) can hang a
  headless Simulator in recent Xcode. Assert on frames instead and make
  screenshots opt-in for when a Simulator window is visible.
- Computer-use tools can't always drive the Simulator UI (newer Xcode versions
  ship it under another name); XCUITest doesn't depend on that and is
  repeatable.
- Test on the smallest and the largest phone you support; the keyboard leaves
  much less room on a small phone.

## 7. Before you call it done

- [ ] Web build has `base: "./"`, hash/memory routing, `viewport-fit=cover`, 16 px inputs
- [ ] Keyboard plugin with `resize: "native"`, `scrollEnabled: false`, screens scroll internally
- [ ] Every bottom sheet or bottom-pinned input checked with the keyboard up, in the Simulator
- [ ] Signing in the project's Release config, build number from the command line
- [ ] `ITSAppUsesNonExemptEncryption` set
- [ ] Build `VALID` in App Store Connect and assigned to a tester group
