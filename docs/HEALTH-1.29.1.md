# NOVA Health 1.29.1 — automatic offline model setup

- Download, verify, install, activate and enter Offline Coach automatically. No post-download confirmation or configuration.
- Remember the selected installed model in app-private SQLite; reopening Offline Coach opens the chat directly if a supported installed model is available.
- Models button still provides manual switching and removal. Missing or removed preferred pack falls back to another installed pack; otherwise display the download manager.
- Native runtime loads automatically when the user sends their first question and releases after each reply. No unnecessary model memory is reserved merely by opening a screen.
- Internet is still required for the initial consent-based model download. No credentials, manual file paths or server/provider setup are required.
- Same runtime, device compatibility, privacy and safety limitations as 1.29.0. Validate inference on a physical Android ARM64 phone before publishing.
- Release tag: health-android-v1.29.1; APK: NOVA-Health-1.29.1.apk; Android version code 41.
