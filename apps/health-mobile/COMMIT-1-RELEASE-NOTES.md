# NOVA Health v1.1.0 — Commit 1 (UI foundation)

## Included
- Dark Midnight Performance palette with restrained cyan and angular cards.
- Five bottom tabs: Home, Maps, Record, Groups, You.
- Home weekly progress, consistency/streaks, today’s training, XP and achievements, and activity feed after scrolling.
- Maps entry with recorded route access; Groups entry linking existing personal challenges and community.
- Preserves existing recorder, local draft recovery, login, and API integration.

## Not yet included / not represented as functional
- Complete Light Mode, route generation, public social backend, clubs, leaderboards, wearables, messaging, deletion recovery, and other later requirements.
- Following feed only shows honest unavailable state until social API exists.

## Checks
- Existing 8 Node recorder tests passed. Android/Expo native compilation and device behavior have NOT been verified.

## Build environment
- EAS preview profile includes EXPO_PUBLIC_API_ORIGIN=https://nova-x-ecosystem.onrender.com.
- Verify backend URL is live and supports the mobile endpoints before testing.
- No new environment variables for this commit.
