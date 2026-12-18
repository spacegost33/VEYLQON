# NOVA Health Update 6 — v1.6.0

This is a cumulative source snapshot based on v1.5.0. No Git history or dependencies are included.

## Implemented
- Authenticated text-only social posts, Public/Followers/Only Me visibility, Following/Discover feeds, pagination.
- User search and follow, post likes, comments, own-post deletion. Post deletion does not affect workouts.
- Backend relational tables, indexes and additive migration on server startup; privacy enforcement server-side.
- Home feed UI, post composer, visibility selection, follow search, likes and comments.
- No GPS coordinates, activity IDs, photos or videos published via this API.

## Required deployment
- The existing NOVA server must be redeployed with the updated server code before the mobile social UI can work.
- Existing `DATABASE_URL` on the server must be retained. Tables are created automatically at server startup.
- The mobile app uses existing `EXPO_PUBLIC_API_ORIGIN`; no new mobile environment variables.

## Not implemented in this update
- 24-hour stories, media uploads, mutual-only story replies, moderation/reporting, activity-linked publishing, rich discover algorithms, realtime notifications and messaging.
- This is not a finished social product. The API has not been load-tested or penetration-tested. A final native Android build and device tests remain necessary.

## Validation
- Server suite: 158 passed, 1 skipped; Health mobile suite: 27 passed.
- New privacy/visibility tests: 2 passed.
- Android APK compilation not performed.
