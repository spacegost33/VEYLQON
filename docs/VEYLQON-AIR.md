# VEYLQON AIR
One assistant across VEYLQON, with one scoped integration at a time. Health is the first integration, not the boundary of the product.

## Web and PWA
AIR is in the header on every signed-in workspace, including Life OS, Learn, Finance, and Health. It is not available to signed-out or unverified accounts. No brand, hostname, account recovery, or environment migration is needed to integrate it.

- **Agent:** In AIR, turn on workout control for this panel only. Tap the mic and say “Hey AIR, record my run,” or use the text field/command buttons. In the foreground tab, the existing Health recorder requests location permission. AIR distinguishes requesting GPS from acquiring a fix and recording. Continue browsing inside the same tab and use the visible activity bar to return to the recorder. Pause and resume are supported; finishing and saving require using the Health recorder. New browser GPS saves are private and are not posted to the Health feed.
- **Coach:** Switch to Health Coach, dictate or type, and review the question. Choose a configured model and consent before sending. Training context is a separate opt-in. Use “Hear reply” or turn on spoken replies. The authenticated Health Coach API stores the conversation as it does on Android.
- **Device limits:** Web voice depends on the browser's speech service; typed commands work without it. Browser GPS is intended for an open, visible tab and pauses on tab/page exit where the browser notifies the app. Use native Android Health for screen-off tracking. Active browser and native drafts do not transfer between devices. The Android handoff from the web only offers to open the AIR panel in Health and never starts tracking by itself. The signed-in Life OS Android header also links to that same panel; no account token or workout action is passed in the link.

## Android preview
1. In the signed-in Health app, open **Talk to AIR** on Home or on the workout screen.
2. Enable **Allow AIR to start, pause or resume my run** for the current panel session and allow microphone access when asked.
3. Tap the mic and say “Hey AIR, record my run.” On first use Android may ask for precise location and background location. After granting them, try the command again. AIR confirms only after Health reports a running workout and explicitly tells you if it is waiting for GPS.
4. Open AIR again to pause or resume your run. Finish and save through the existing Health controls. AIR never deletes or shares a workout.
5. Say “open coach” or tap **Talk to coach**. Dictate a question, review it and send through the existing provider consent screen. Enable **Read new replies aloud** for a spoken response, or tap **Hear reply** on an individual message. Sharing training summaries is optional and separate from microphone access.

This version is push-to-talk in the foreground, with an editable text fallback. “Hey AIR” can prefix a command once the mic is active; it is not a wake-word listener. Android's speech service may process audio, depending on the device. The preview does not record audio files or send audio to the VEYLQON coach backend. Coach chat sends its text to the provider only after existing confirmation. Native microphone and GPS flows must be tested on a signed-in Android device before release.

## Service integration contract
| Capability | Permission | Confirmation |
| --- | --- | --- |
| Health run start/pause/resume | User-granted Health workout-control scope for the session, plus Android permissions | An explicit command; existing unfinished activities are protected |
| Health coaching | Provider consent; training context separately opt-in | Review and send the transcribed question |
| Life OS task / reminder | Future separate scope | Preview, edit, then confirm creation |
| Learn next lesson / study plan | Future separate read and write scopes | Read-only navigation can be direct; review before creating a plan |
| Connect send message | Future separate sending scope | Preview exact recipients and content, then confirm |
| Pay checkout | Future separate scope, if a compliant integration is available | No voice-only payment; use a separate explicit checkout and required identity verification |

Keep trusted action definitions and their parameters separate from coach text or provider output. Default to denied. Sign-in and permission must be rechecked by each service before a protected read or write; remote services must enforce those checks on the server. Allow grants to be revoked and expire. Don't reuse microphone consent as service access, or grant permissions across services. Add actions individually to the registry with typed inputs, permission enforcement, verification and tests. Prefer a separate opt-in local wake-word detector if hands-free activation is built later.

## Release check
Run the root tests, stage the Pages bundle, run mobile tests, generate the Android project, and bundle. Then test permission denial, first-time GPS access, a GPS fix, interruption/cancel, paused or different workouts, and coach playback on a physical Android device. Run the existing Android workflow on a test branch to generate an APK; no website release, account recovery change or domain change is needed for this preview. The signing and APK size checks in the workflow still apply.

## Integrated development release — 1.32
The signed-in web header now opens AIR across the ecosystem. Life OS for Android can hand off to Health (the existing `novahealth://air` link opens UI only), and Health can open the Life OS day planner via the existing `novax://air-day-plan` application link. Links grant no permission and carry no token. The Android day planner offers its own session read permission and draft/confirm controls. The web AIR panel also opens day planning and task/reminder drafting.

AIR supports English, Kannada, Hindi and mixed transcripts. The visible microphone language selector selects a device-dependent speech service. Common run phrases and time queries can be answered locally. When separately consented, the configured AI provider interprets other text or answers general questions; no private account context is attached by default. Model output is restricted to a typed action allowlist. Locally recognized run requests use the workout-control grant; model-inferred run actions require an additional confirmation. Unsupported services are not granted access. Speech recognition quality and actual TTS voices depend on the device. Time comes from the device clock, not model speculation.

The optional Android local wake detector adds Off / In-app / Background controls and a visible Stop notification. Enable its separate CI workflow input only for a test APK; the engine is not in the default build. It processes transient samples locally, detects Hey AIR / Hello AIR, does not store or send pre-wake audio, and stops on activation. In-app activation opens AIR for a subsequent speech turn. Outside the app the notification must be tapped before the command can be given. It is not yet a system-default assistant; seamless outside-app same-breath action is not implemented. APK size and physical microphone tests are required; see apps/health-mobile/AIR-WAKE.md.

Foreground web spoken reminders are separately opt-in and obey quiet hours, freshness limits, notification consent and generic private wording. Real phone calls are NOT available until a calling provider, cost limits, verified numbers, consent, and operational/regulatory checks are configured. See docs/AIR-REMINDERS.md. Nothing in this development release automatically dials a number.
