# Fitvyn 1.42.0 — follow-up to the 136-screen Stitch release

Base: `20fd9e808bb950bf228151acc18f0f57053a012d`. Android application ID unchanged: `com.novax.health`, version code 58. All 118 original consumer screens and 18 admin screens, screen asset hashes and Stitch layout/stylesheet preserved. Only behavior bindings and native/backend functionality changed. No database reset, table migration, or production deployment is required by this source patch beyond deploying its compatible Worker. New storage values use existing owner-scoped tables and SecureStore.

## Completed in this release
- FIT binary activity-file preview and confirmed private import (up to 1.5 MB, at most 10,000 timed GPS points). FIT definitions, little/big endian, checksums and compressed timestamps supported. GPX/TCX retained; duplicate imports serialized per owner. The current import architecture stores **unverified private metadata only**, not a verified workout, leaderboard score or GPS achievement. Indoor-only FIT files without timed positions are rejected. Include import records in account data export.
- Real personal athlete QR, save as a PNG to a chosen Android folder, and photo-based camera QR scanning. QR carries an opaque Fitvyn profile ID, not credentials or contact info. Camera permission requested on explicit scan; local image decoding, only canonical Fitvyn athlete IDs accepted, no arbitrary URL execution, profile API enforces audience and blocks, no automatic follow. Camera/SAF actions still require real-device testing.
- One active default gear item per sport, default set/changed/retired atomically by the owner; new manual/GPS records auto-tag, explicit empty gear means no gear; previous activities unchanged.
- Account-specific screen-awake option in both original recording settings and display preferences. Applies only while the live recorder screen is foreground; released on navigation, background or sign-out. No battery optimizations disabled.
- GPS completion receipt uses the server's deterministic record ID, and sync verifies that exact activity rather than incorrectly treating zero pending items as proof of a cloud save. Local outbox/draft preservation retained.
- Correct audience calculation on edit respects account activity privacy; 400m start/end masking does not incorrectly imply hiding the entire route. Current GPS visibility restrictions still apply.
- Personal JSON export now includes track import archive and accessible own sent/received messages plus own comments, excludes unsent/locally deleted messages and other accounts' conversations.
- Product-scoped admin MFA, membership, pricing, coupons, public moderation and catalogue flows preserved.

## Verification
- 166 Android JS tests (including generated QR/JPEG roundtrip and hostile QR rejection).
- 18 focused server/admin/import/identity/design tests, plus separate privacy regression on live disposable HTTP database.
- Existing 136-screen identity and original asset hashes verified; generated core/advanced wiring exactly matches source.
- Original compiled DOM workflow: file preview/confirm, setting default gear, QR generation/scan navigation/save, two keep-awake settings. Native bridge actions simulated; real HTTP disposable backend and real QR generation used. Full Chromium test retained but browser binary was unavailable and download blocked in this environment.
- Hermes Android bundle and Expo native prebuild performed. Signed APK/physical handset startup, GPS, camera, SAF and background behavior still require actual GitHub/phone checks. No claim of hardware tests.

## Still not operational or deferred
- Paid subscriptions/payment settlement: merchant onboarding, credentials, verified provider webhooks and reconciliation required. Full-discount coupons remain supported. No fabricated transactions.
- Real Health Connect / Garmin / watch synchronization, BLE heart-rate devices, and device permissions/hardware verification; no fabricated readings.
- Google sign-in and SMS OTP require supported configured OAuth/SMS provider and account policy. Contact discovery requires separate opt-in privacy design.
- Native map tile rendering/attribution, extended live route navigation, offline map storage; provider permissions/hosting required. Route outlines remain real coordinate-based.
- Voice split cues, native lock-screen widget, activity photo upload/retry, all-screen imperial conversions, named geographic privacy zones, detailed devices/notifications and scheduled admin pricing/coupons require further development/testing. Do not present disabled controls as operational.
- User/admin app install and initial admin MFA remain physical/production verification actions; admin cannot edit private athlete records.

## Order
Apply patch on exact main base; test and push one commit. Run CI and production Worker preview (deploy=false) before production deployment. Then generate signed Fitvyn APK via the existing GitHub workflow. Install over existing app without uninstalling. No SQL script or destructive reset.
