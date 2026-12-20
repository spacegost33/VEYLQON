# NOVA Health 1.24.0 · Android 35 version code

Use the manual NOVA Health Android APK workflow. Verify the selected commit first. Install over 1.23 with the same signing identity. Publish only after device acceptance using tag health-android-v1.24.0 and asset NOVA-Health-1.24.0.apk.

## Phone checks
- Sign in and reset with a fresh six-digit email code. Check paste, deletion, expiry, resend, wrong code and reduced motion.
- Tap Home → Maps → Groups → Profile and use hardware Back three times. Verify the previous tabs and check dialogs separately. History tracks top-level screens only.
- Check the profile cover, avatar, private account, activity durations, shortcuts, and edit/save.
- Tap the activity body, route and blank card area. Verify like, share, options and comment controls separately. Test cancel before deleting a disposable activity.
- Start with location disabled. Cancel and retry, enable precise location and wait for a fresh fix. Record, pause, turn GPS off, resume, lock screen and verify recovery and splits. Never use live emergencies as test cases.
- Check the existing four website destinations on small screens. The Health app keeps its five destinations.
- Check release progress using a signed test build.

## Server rollout
Run CI including PostgreSQL before deploying. Review production origin, proxy configuration and server-only secret storage. Limits are per process and reset on restart. Monitor 429 and 413 responses, especially for shared networks and long GPS imports. Headers and filename checks are defense in depth. The CI filename guard does not search file contents or Git history. This update does not certify security or replace a scoped independent review.
