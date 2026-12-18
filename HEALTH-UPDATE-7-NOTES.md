# NOVA Health Update 7 — v1.7.0

Cumulative source snapshot built from Update 6.

## Implemented
- Read-only local route inspection with GPS point counts, track segment counts, moving time/pace, and approximate elevation gain.
- Activity details show elapsed pace separately from moving pace and kilometre splits.
- Unit tests for malformed GPS data, route pauses, distance and oversized tracks.
- Maps tab no longer displays a private unfinished draft route as a saved route.
- Existing GPS recorder, 24-hour/4000-point limits, authentication and API contracts unchanged.

## Not implemented in this update
- Route discovery, navigation, route generation, offline map downloads, validated GPS leaderboard scoring, server route-privacy controls.
- No change to the GPS recording limits; do not rely on this version for 300 km continuous ultra events.

## Build status
Node unit tests run locally; no Android APK build or on-device GPS test.
