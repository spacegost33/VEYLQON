# NOVA Health Update 17 — release-readiness checkpoint

This cumulative source package is **not approved as a production release**.

## Changes
- Run founding-club expiration every minute while the API server is active, not only at startup or when a club endpoint is visited. The existing deadline logic and deletion behavior are reused.
- Wait for any in-progress club expiry before closing the database on shutdown.
- Remove Android REQUEST_INSTALL_PACKAGES permission. The application does not need to install APKs.
- Advance Expo app version to 1.17.0 and Android versionCode to 28.

## Release blockers
- Live Safety SOS does not notify contacts or emergency services; do not market it as an emergency alert system.
- Deletion requests are stored, but actual automatic erasure and account suspension are not implemented.
- GPX/TCX imports do not create verified activities; Android file picking, FIT, Health Connect and Bluetooth remain incomplete.
- GPS recorder still has a 24-hour / 4,000-point cap, unsuitable for reliable multi-day ultras.
- No verified Android EAS build, installed-device regression, or production load/security review has been performed.
- Some originally requested features (full route builder, club chat, rich media, real push notifications, Coach AI) remain incomplete.

Do not claim all 20 approved specifications are complete. Do not rely on this source for safety-critical use.
