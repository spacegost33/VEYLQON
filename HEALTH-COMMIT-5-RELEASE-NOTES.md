# NOVA Health v1.5.0 — Commit 5 (foundation increment)

- Recovered GPS workout prompt with review, save/retry, and explicit double-confirmation discard.
- Previously submitted recordings cannot be discarded through the recovery prompt.
- Local sign-out clears credentials even if the server logout endpoint is unavailable; existing recording is stopped, not discarded.
- Five unit tests for recovery state copy/actions.

This is an incremental foundation commit, **not** the full specification 1/19/20 implementation. Google SSO, complete onboarding, deletion recovery and full navigation restoration remain pending. Native Android build and device behavior are unverified.
