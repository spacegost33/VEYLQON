# NOVA Health Update 14 — Import review foundation

Adds authenticated GPX/TCX XML preview, explicit confirmation, deduplicated private import metadata, history and deletion. XML is validated server-side; raw GPS coordinates are not stored by this import workflow. Imported metadata is not a recorded workout and never counts for XP, verified PRs, or leaderboards.

**Not implemented:** Health Connect, Bluetooth sensors, FIT parsing, file-picker integration, real wearable connections, automated syncing, GPS track persistence, native device permissions or activity conversion. These require separate native integrations and testing.
