# NOVA-X Life OS mobile 0.1.0

Native React Native / Expo SDK 55 app. Android APK target; same source supports a future native iOS build. No WebView. Existing web/PWA and production database remain in place. The app uses HTTPS and a dedicated mobile bearer session stored in platform SecureStore; the web continues to use HttpOnly cookies. Public registration is controlled by the backend and remains closed unless mail verification is configured. The mobile app and web share records within the same environment/account.

## Build after deploying backend 1.0.0-mobile.1

From the cloned GitHub repository on a supported Node 22+ development environment:

```sh
cd apps/life-os-mobile
npm install
npx expo install --fix
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest build --platform android --profile preview
```

Accept creation/linking of the Expo project and generation of an Android keystore on the first interactive build. The EAS build URL is where the APK will be downloadable once successful. Use the same Expo project and signing key for later updates. Never commit keystore files, account tokens, or passwords. Commit package-lock.json and app.json once the project ID and versions are generated. The Expo free build quota/queue may apply. EAS cloud builds don't require a local Android SDK. If Termux cannot install the CLI/dependencies, use a supported desktop or Linux CI runner instead; this package has not been tested on Termux itself.

## Implemented

- Native login, conditional registration, email-verification gate and logout; mobile token revocation uses existing sessions.
- Command Hub; schema-backed create/edit/trash/restore for tasks, events, habits, goals, journals, plans, routines, reminders; task and planner completion; habit check-ins; goal progress and current streaks.
- Seven-day Life Analytics and achievements calculated with existing shared model code.
- Ten read-only ecosystem progress dashboards with existing-data/not-connected states and future download placeholders.
- Basic profile display/name edit, pull-to-refresh and refresh on foreground, web account/recovery link.

## Limits and acceptance

No native APK has been built here. The npm registry DNS is unavailable here; dependencies, Metro bundling, EAS signing, actual Android/iOS rendering and device behavior remain unverified. Backend tests run on SQLite; PostgreSQL integration skipped. Device testing is mandatory before public release. This is a first native candidate, not complete web-feature parity: calendar is a date-filtered list; reminders are server records, not native OS alarms; offline edits and persistent record cache, push/local notifications, attachment upload, native account security screens, deep links and full registration/recovery flows are deferred. No APK download link is enabled until an actual release exists. Native iOS signing/distribution remains deferred; web PWA is unchanged.

Acceptance: verify /health version; sign in with a dedicated production test account, create a task on mobile, find it on web, edit on web and refresh mobile; check task recurrence, habit totals, trash/restore, journal, calendar, planner, goal and reminder records; verify all service dashboards, app restart/session persistence, logout and session revocation. Test on two accounts; do not use real sensitive data before acceptance. Preserve main baseline rollback commit d8e9452e9e20fda683c8737764475964f142920a. No new database required. Do not connect the future beta variant to production. To support future beta builds use a distinct package ID, EAS project/build profile and isolated API origin.

## 1.33.3 branded release (production)
Display name VEYLQON Life OS, Android package `com.novax.lifeos`, version
1.33.3 and Android versionCode 6. The existing EAS project ID and package ID
are unchanged. Use the linked project and its ORIGINAL Life OS Android
keystore; do not create a new key or substitute Health's key unless the
certificate is proven identical.

From the existing project directory, the already-configured EAS production
profile can build an APK with the original EAS credentials:
`npx eas-cli@latest build --platform android --profile production`.
If EAS asks to generate a new signing key, stop and recover the existing key.
The optional GitHub Actions Life OS workflow uses distinct Life OS signing
secrets and the expected previous signing certificate SHA-256 for safety.
Once a signed APK installs over the previous version and account/data checks
pass, publish a regular non-draft, non-prerelease GitHub Release:
tag `life-os-android-v1.33.3`, asset `VEYLQON-Life-OS-1.33.3.apk`.
The existing update checker and website registry discover the release.
