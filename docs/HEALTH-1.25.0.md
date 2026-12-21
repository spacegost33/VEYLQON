# NOVA Health 1.25.0 — secure release candidate

Version code 36. Source is cumulative from the supplied v1.24.0 archive. No push, deploy, APK signing or release publication was performed by the author of this archive.

## What changed

- Coach: redesigned dashboard, race goal templates (5K, 10K, half marathon, marathon, Backyard Ultra, endurance, general fitness), review and explicit confirmation before replacing plan, 30-entry account-isolated plan history. A local deterministic weekly template is not an individualized adaptive training prescription; real AI questions require a configured existing external AI provider and per-request consent. The app does not send an athlete's health records automatically.
- Messages: inbox with avatar, unread marker, latest message preview, separate message requests with accept/decline; sender may make one request per recipient and up to ten requests per day. Blocking overrides messaging. Mutual follows still allow direct messages; non-mutuals require accepted requests. Group chat retains existing mutual-member creation protection. Thread read tracking respects the recipient's read-receipt privacy setting when returning receipts to a sender. Unsend/delete backend preserved. Instagram-inspired, not a pixel-perfect copy; full reply/reaction/media DM workflows are not part of this candidate.
- Notifications: Today/Earlier groups, actor names/avatars, unread markers, relevant post/profile/message navigation, block filtering, follow requests. Remote Android push is not verified and may require separate infrastructure.
- Global events/challenges: admin-only creation, registration without club membership, target distance per sport, join/leave, top 50 refreshed aggregate scores and completion indicator. Joining opts into aggregate scoreboard sharing for public profiles; private profiles and blocked athletes excluded from other users' boards. Server computes progress from GPS samples, rejects overlapping or implausible tracks and ignores client-reported total. This cannot prove that a device's GPS is authentic. Scores refresh when users open the challenge after synchronization; changed-record snapshots are excluded until refreshed. Requests are bounded to 24 MiB of candidate records; incomplete calculations are not ranked. Official entries need an administrator to publish them. Persistent collectible badge integration, certificates, non-distance targets and global event moderation are not implemented.
- Maps: shared MapLibre view now accepts licensed raster satellite imagery, day/night brightness, manual day/night control, attribution, existing GPS route overlays and street fallback when provider not configured. No satellite account/key supplied. Night uses adjusted aerial imagery rather than actual nighttime photography. Not an online/real-device map validation. For exact hybrid labels, a provider's licensed hybrid XYZ tiles are needed.
- UI: native dock retained with parent-tab selection, nested Back routing for Hub, Groups, Maps and profile editing; shared liquid tab and animated progress components; website mobile glow line moves between active tabs. Existing v1.24 OTP, spring button, activity deletion confirmation and profile shortcuts retained. 3D gradients/shadows are lightweight approximations, not all nine animations reproduced frame-for-frame; liquid rating, exact reaction dock, magnetic save and optical glass fidelity remain unverified/not fully implemented.
- Security: additive schemas, parameterized queries, explicit admin/owner checks, request throttling, block checks, score validation, read-receipt protection, erasure of new personal data tables. Existing v1.24 hardening retained. These are scoped controls, not comprehensive protection against all attack classes. No penetration test of production or staging was performed. No provider secrets were added.

## Configure satellite tiles (GitHub repository variables)

Open repository Settings > Secrets and variables > Actions > Variables. Set:

- `NOVA_SATELLITE_XYZ`: HTTPS licensed XYZ tile template containing `{z}`, `{x}`, `{y}`. Must be intended for public mobile-client access.
- `NOVA_SATELLITE_ATTRIBUTION`: exact provider attribution required by license.

Both variables are deliberately public build inputs, not secret storage. Never include private credentials in them; restrict public client tokens in the provider dashboard, and verify licensing, coverage, billing, quotas and attribution requirements. If missing, the app displays a labeled street map fallback; satellite mode is not active. The build workflow passes the variables to Expo and the release assembly. Reference: https://maplibre.org/maplibre-react-native/docs/components/map/ (mapStyle accepts URL or StyleSpecification).

## Configure AI on Render

Set an existing supported provider's API key and model as server environment variables (for example `GEMINI_API_KEY` and `GEMINI_MODEL`). Never set provider private keys as Expo public variables. Without them, deterministic plans and local adjustment preview work; external AI chat does not. Use explicit consent and review provider terms/privacy before sending health-related questions.

## Deploy and verify

1. Back up the PostgreSQL database and current deployment. Merge source into existing repo without overwriting signing secrets, local `.env` or `.git`.
2. Run server build and tests in CI; deploy backend to staging first. Additive new tables are created by server startup. Verify migration against a disposable PostgreSQL database (`TEST_DATABASE_URL`) before production migration. Run dependency and secret scanning with network access.
3. Configure map/AI provider if needed. Run **NOVA Health Android APK** workflow. Preserve signing key. Install over v1.24 on a test device without uninstalling. Verify GPS off prompt, pause/resume/finish and background recording, offline sync, cache isolation, full activity tap, nested Back, all five tabs, edit profile, coach replace/history, message request/accept/decline and block, notifications, satellite day/night, global event creation as admin, join/leave, challenge progress and cross-account privacy.
4. Run authorized staging penetration tests and verify configuration, DDoS mitigation, dependency vulnerabilities, backup restore, logs and rate limits. Do not test against other services or live users. Resolve all critical/high findings before public release. Native APK, exact motion, provider integration, PostgreSQL, device performance and production security remain release blockers until verified.
5. Only after passing, deploy production backend and publish signed APK. Release tag `health-android-v1.25.0`; asset `NOVA-Health-1.25.0.apk`; version code 36. No release is created by this archive.

## Tests in this environment

Node 22.16.0 with `--experimental-sqlite`; root `npm run build`, backend suite, mobile unit suite and TypeScript JSX syntax parse. npm package installation failed because registry DNS was unavailable. Expo bundle/prebuild, APK signing, real GPS, external service connectivity and dependency audit could not be tested here. See final test results accompanying the archive.
