# NOVA Health — Update 16 (v1.16.0)

## Integration hardening: athlete discovery

- Athlete search now respects the account-level Health `discoverable` setting **on the backend**.
- Only athletes with an explicit **Public** profile and an explicit `discoverable: true` preference appear in search.
- Missing, invalid, or legacy privacy settings fail closed (not discoverable).
- Block restrictions remain enforced by the existing query.
- Search response omits internal visibility state and returns at most 30 matches.
- Added unit tests for the privacy gating behavior.
- Updated Expo version and Android versionCode; **no APK was built**.

## Important remaining integration gaps

This update is a focused privacy/integration fix, **not** complete end-to-end validation or all-feature completion. In particular, privacy settings must still be audited across social posts, GPS route sharing, activity exports, and messages. Health profile deletion is not yet automatically finalized; safety alerts are not sent to contacts. Native device integration, push notifications, and real-device GPS validation remain pending.

## Deploy / test

Run `npm test` in the repository root and `npm test` in `apps/health-mobile`. Deploy backend before testing athlete discovery in the mobile app. Do not use this as a production safety or privacy certification.
