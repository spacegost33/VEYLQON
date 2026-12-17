# NOVA Health v1.3.0 — Commit 3

This cumulative source snapshot includes Commits 1 and 2.

## Added
- Privacy-first CSV history export via native share sheet.
- Explicit activity-summary sharing without GPS coordinates.
- Per-sport session and distance breakdown from actual saved workouts.
- Data and privacy entry in Settings.
- Automated unit tests for CSV sanitization, privacy and metrics.

## Limitations
- The native share sheet shares CSV **text**; it does not create a .csv attachment.
- No public social backend, club membership, messaging, route leaderboard, or account-deletion recovery is implemented by this commit.
- Existing GPS recorder and server API are unchanged.
- Device testing and cloud Android build remain necessary.
