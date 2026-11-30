# Signing, archiving, uploading

## Project settings (Release config of the App target only)

```
CODE_SIGN_STYLE = Manual
DEVELOPMENT_TEAM = <TEAM_ID>
CODE_SIGN_IDENTITY = "Apple Distribution"
PROVISIONING_PROFILE_SPECIFIER = "<Profile Name>"
```

Edit `ios/App/App.xcodeproj/project.pbxproj` in the `XCBuildConfiguration`
block named `Release` that belongs to the App target (it has
`PRODUCT_BUNDLE_IDENTIFIER`). `cap sync` does not overwrite it.

## Keychain

If the distribution identity lives in its own keychain (recommended on a
shared build machine), unlock it in the same session before `archive` and
`-exportArchive`: `security unlock-keychain -p "$PW" <path>.keychain-db`.
Pass the password on stdin from a secret store, never as an argument.

## ExportOptions.plist for upload

```xml
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>signingStyle</key><string>manual</string>
  <key>signingCertificate</key><string>Apple Distribution</string>
  <key>teamID</key><string>TEAM_ID</string>
  <key>provisioningProfiles</key><dict><key>com.example.app</key><string>Profile Name</string></dict>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
```

## API key roles

| Role | Upload | Read builds/apps | Create bundle IDs, profiles, apps, tester groups |
| --- | --- | --- | --- |
| Developer / App Manager | yes | yes | partly (varies); app records never via API |
| Admin | yes | yes | bundle IDs and profiles yes (automatic signing works) |

App records are created in the App Store Connect website regardless of role.

## After upload

- `processingState` goes `PROCESSING` → `VALID` (minutes). A build that
  never appears usually failed validation: check the email Apple sends the
  account holder.
- Status "Ready to Submit" with no testers means no group: create an internal
  group with automatic distribution.
- Builds expire after 90 days.
