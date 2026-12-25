# AIR 1.37.1 developer test candidate

This is a private research update, not a public release. Package `com.veylqon.air` and signing remain unchanged; versionCode 13701. Other apps and the backend release version are unchanged.

## Single-speaker voice

The prior release intentionally used a platform TTS fallback after a neural service fault. That could select a different speaker. This build uses only the bundled independent English male neural voice. It does not use or clone any game character's voice. English is the supported spoken language for this candidate; old speech preferences are migrated. If the private speech worker is unavailable, the app remains usable with text and a nonverbal wake cue, rather than speaking with another voice. The private speech worker reconnects and re-warms with bounded recovery and a health check after idle. A failed or partial utterance is not replayed automatically. Voice-pack redistribution rights must be reviewed separately before any public release.

## Offline device settings

Examples: “turn Wi-Fi on”, “disable mobile data”, “switch Bluetooth off”, “enable airplane mode”, “turn on battery saver”, “open control panel”, “mute media volume”. The first six open the relevant Android-owned settings surfaces; modern Android restricts direct changes to connectivity and power toggles by ordinary apps. The user flips the actual switch. Explicit media mute uses the existing granted media-volume scope and verifies the resulting volume. No new sensitive permission, arbitrary intent, or accessibility automation is introduced. Owner and account checks are unchanged.

## Device acceptance (required)

1. Build with `air_neural_voice=true` and `air_owner_experimental=true` (private Command Research APK). Install over the existing candidate using the existing signer. Sign in.
2. Preview the voice. Leave AIR inactive for 3–5 minutes; wake, ask a simple question, then another question. Repeat after a task swipe (where Android allows background mode). Confirm the same male voice throughout, and confirm a speech fault does not cause another voice or application crash. On a low-memory device, test readable status and recovery instead of expecting guaranteed speech.
3. Configure owner voice and separately authorize Command Mode and the relevant launch/volume controls per [1.37.0 setup](AIR-1.37.0-COMMAND-RESEARCH.md). Test the exact settings commands with internet unavailable. Check that the correct system panel opens, a switch has not been silently changed, and that off-account/unverified commands do not execute. Test media mute with a permitted audio stream. Do not expect these actions to operate on a force-stopped app or bypass the lock screen.
4. In the private cloud engine, verify GLM-4.7-Flash and Qwen3.8-27B using the approved own-account free-tier access described in [Python setup](../services/air-python/README.md). Do not assume deployment alone proves inference is configured. Test an authenticated reply, reviewed draft, unauthorized access and quota exhaustion; use local fallback on service failure. R2 storage is not required for the hosted models.

Keep the research APK private; an Android CI build is not evidence of physical speech playback, owner-recognition accuracy, or system-panel behavior.
