# NOVA Health Commit 2 — v1.2.0

Cumulative complete repository snapshot: includes all Commit 1 files and the entire NOVA-X project.

## Added
- Dedicated Consistency & Streaks screen reachable from Home and You.
- Accurate daily training streaks (including yesterday grace), longest streak and total active days.
- Month calendar with workout-day indicators, previous/next month navigation and account-date aggregation.
- Eight-week training distance and session summaries.
- Pure testable consistency model and seven automated edge-case tests.
- Android versionCode 13 and app version 1.2.0.

## Preserved
- Existing GPS recorder, account authentication, activity sync, local goals, personal challenges and previous app modules.

## Not yet implemented
- Authenticated social feed, messaging, club creation, global verified leaderboards, wearables, offline map downloads, full theme switching and account deletion recovery. These require additional UI/backend work and real-device testing. Do not publish as a complete production release.

## Verification
- `npm test` passes 15 tests in the source environment.
- No native Android build, device test or server deployment was performed here.

## Configuration
- No new environment variables. Existing EXPO_PUBLIC_API_ORIGIN and EAS signing configuration remain unchanged.
