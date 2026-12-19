# NOVA Health 1.19.0 — Specification 2
Android com.novax.health, versionCode 30. Signing configuration and API origin unchanged.

## Delivered
- Home: compact rolling seven-day activity record based on saved workouts, scrolling stories and Following/Discover posts, logo/search/coach/notifications/messages, fixed Home/Maps/Record/Groups/Profile navigation.
- Stories: text, photo, workout, explicit audience, 24-hour expiry, unique viewers, author-only viewer list, likes, mutual-follow replies, delete/report.
- Post composer: captions, compressed gallery images, own workouts, audience, optional normalized route shape (no raw GPS coordinates, times or street map). Default Followers; route off.
- Post detail: comments and replies, like/unlike, owner edit/delete, report. No sample posts; use two real test accounts.
- Launch: bundled mountain-running artwork with neon curves, original logo, random one of ten quotes, animated loading spinner.
- Registration and recovery: shared NOVA identity Gmail API codes, five minute expiry, 60-second resend delay, five guesses per issued code, single use. Password reset revokes previous sessions. Current web UI also uses codes; existing link endpoints retained for older clients.
- No new environment variables. Additive schema upgrades at backend startup; retain existing database. Discovery requires public athlete profile and explicit discoverability privacy setting.

## Verification before release
Run npm run build and npm test in root. Run npm ci, npm test and Expo Android export in apps/health-mobile. GitHub Actions still produces the signed native APK manually. Test on a real Android device before publishing a GitHub release:
1. Cold launch, verify artwork and quotes. Register a fresh account using Gmail code. Test wrong code, resend timer, expiry and password reset; sign in again.
2. Confirm seven fixed days; record an activity to fill the circle.
3. With two verified test accounts, enable public athlete discovery in privacy/profile settings, find and follow; check Following/Discover and visibility.
4. Add story with a photo or workout; view, like, reply after mutual follow, view owner-only viewer list, delete.
5. Create post with/without photo and workout; verify caption, audience, routes opt-in, comments/replies, editing/deleting/reporting.
6. Confirm old app updates in-place using the same signing certificate; confirm Maps, Record, Groups and Profile still open.
Reports are persisted, but a moderator review dashboard has not been implemented. Stories currently support photos/text/workout summaries, not video. Route sharing is a relative shape, not an exact GPS map. Device rendering, physical GPS behavior, live Gmail against production, PostgreSQL migration and signed APK installation require deployment/device verification. Do not publish the public release until the owner approves the tested APK.
