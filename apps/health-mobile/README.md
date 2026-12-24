> Android 1.35.1 moves AIR wake, microphone and models to the standalone AIR app. Earlier embedded-Health assistant setup instructions below are historical. See ../../docs/VEYLQON-CENTRAL-AIR-1.35.1.md.

# VEYLQON Health — 1.33.2

Android Health retains package ID com.novax.health and its original signing
identity. Android voice update 1.33.2 preserves the server 1.33.0 configuration. Original production setup is in
[VEYLQON 1.33.0](../../docs/VEYLQON-1.33.0-RELEASE.md). Health AIR listens
only inside Health; the separate VEYLQON AIR APK provides phone-wide Silk.
See [Health AIR setup](AIR-WAKE.md). After waking, AIR listens for follow-ups after each reply, ending after silence (15s), up to eight replies / two minutes, or “go to sleep.” Optional enhanced sensitivity may help brief phrases but can false-trigger. This is not owner-voice verification. Never create a new Health signing key
or uninstall the existing app to update.

## Historical setup notes (not the current release procedure)
### Initial NOVA Health Mobile 1 (0.1.0)
Additive patch for NOVA-X Mobile 1 + Downloads 1. No existing files are replaced; no database migration or new Render service is required. Requires deployed backend supporting `/api/mobile/login`, `/api/health/activity-session`, `/api/schemas`, `/api/records`, `/api/health/schedule` and `/api/health/quest-checkin`. Uses the production URL from EAS profile. Independent `com.novax.health` app ID. Motion Peak artwork is a simplified original vector recreation of selected concept.

## Android cloud build (Termux)
From repo root: `cd apps/health-mobile`, `npm install`, `npx expo install --fix`, `npx expo-doctor@latest`, `npx eas-cli@latest init` (create NEW nova-health project, not Life OS project). Then `EAS_SKIP_AUTO_FINGERPRINT=1 npx eas-cli@latest build --platform android --profile preview`. If new signing key requested, create Health's key. Keep it for updates. Commit app.json and package-lock.json after reviewing. Never commit credentials or node_modules. APK compilation and physical testing are required before publishing. Free cloud quota applies.

## Test before release
1. Existing NOVA ID login, verify email if required, compare web records. New account registration remains on website. Test with dedicated account.
2. Grant precise foreground then background location. Start outdoors, confirm route and elapsed time, lock screen for 5–10 minutes; unlock and verify route continued and foreground service displayed. Test on target Android OS and battery settings. Stop/pause/resume, compare distance with known route, ensure paused travel not counted.
3. Disable mobile data during a recording, pause, reopen app, reconnect and finish. Retry after network failure: same session ID is used to avoid duplicate GPS records. Verify history and Life OS overview. Force-stop may stop tracking; never assume service survived. GPS data is stored locally in app-private SQLite; uninstall removes drafts. Drafts are not encrypted separately and stay account-scoped. Sign-out requires network for revocation. Map requests are opt-in, online only; route coordinates stored on shared server after sync.
4. Verify hydration, sleep, workouts, quests and training plans. Step counter is live session only (not daily persisted), no Health Connect. Basic general training templates only. Map rendering and background task native behavior unverified. No social feed, segments, leaderboards, camera rep counting, wearables, swimming GPS, offline maps, calorie estimation, full daily step tracking or full Strava/Pacer parity. No automatic uploads while offline; press Finish & sync after reconnecting.
5. Existing server caps routes at 4000 points and 200 KB; app stops accepting points near 3999 or 185 KB, so long/ultra sessions need a future server/route-storage upgrade. 24-hour max. GPS timing and elevation estimates are not race-certified.
6. Once tested, publish Health APK separately on GitHub Releases; keep Health web download disabled until actual public release exists. Do not modify Life OS download URL.

Tests: `npm test` uses Node's test runner and needs no native libraries. JS/JSX transpilation and logic tests do not verify SDK/Gradle compilation or device behavior.

A command turn retains a single bounded 15-second listening window. Transient early no-match, speech timeout, busy and audio-capture results retry locally rather than immediately minimizing AIR. Fatal speech/language/permission errors remain visible for setup; AIR never silently enables online speech.
