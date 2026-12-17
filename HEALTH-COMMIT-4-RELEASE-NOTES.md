# NOVA Health v1.4.0 — Commit 4 visual foundation

## Implemented in this archive

- Midnight Performance palette: #080F15 background, #142430 surfaces, #00D9FF primary cyan, #00D46A reserved for streak/success indicators.
- Ice Performance light palette: #F5F9FF background, #E6EEF5 surfaces, #008FAF primary cyan, #008F59 green.
- Appearance preference in Settings: Dark / Light / System; persists locally in SQLite and follows Android system changes when selected.
- Theme-sensitive common surfaces, controls, navigation, calendar and activity metrics. Android status bar adapts to active theme.
- Cumulative full repository source from Commit 3; recorder, identity and backend code retained.
- Version 1.4.0, Android versionCode 15.

## Validation

- Node automated test suite: 22 tests passed in this working environment.
- TypeScript JSX syntax parser: no syntax diagnostics.
- ZIP integrity and completeness verified against Commit 3.
- Expo native Android build and on-device tests **not performed**. Do not publish as production-ready without testing.

## Still pending / not fully implemented

- Authenticated social posts, following feed, stories, reactions and comments.
- Mutual-follower messaging, group chats and moderation.
- Clubs with 3-club cap and 15 accepted members/14-day auto-delete enforcement, plus real events.
- GPS-verified public circuits and ranked leaderboards, robust route builder and offline maps.
- Live Safety/SOS, contact links, inactivity checks, session expiry.
- Health Connect, Bluetooth/wearable sync, FIT/GPX/TCX import and deduplication.
- Complete AI coach, personalized verified training plans and server-backed progression.
- Centralized notifications, private previews and quiet hours.
- Seven-day account/service deletion recovery and three-stage global deletion.
- Full calendar recurrence, advanced analytics/PDF export and camera-based exercise counting.

Existing workout recording and local data workflows must be verified on device after installation. Theme choice is local to the app, not yet synced across NOVA services.
