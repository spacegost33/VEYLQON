# Current 1.37.2 independent AIR branding and private in-app owner voice setup
For owner enrollment use Settings → Voice → Record my owner voice. The private research build downloads the fixed, verified model files after consent; no ZIP selection required. See [the branding and enrollment setup](../../docs/PRODUCT-BRANDING-2026-12-25.md). See [1.37.1 setup and device acceptance](../../docs/AIR-1.37.1-VOICE-AND-SETTINGS.md) and [Command Mode enrollment](../../docs/AIR-1.37.0-COMMAND-RESEARCH.md). All non-voice features remain as in [1.36.1](../../docs/AIR-1.36.1-RELEASE-CANDIDATE.md). The following is historical architecture documentation; version references below do not specify the current artifact.

# VEYLQON AIR 1.33.5 — standalone Halo candidate
Separate package `com.veylqon.air` and launcher icon. Health remains `com.novax.health`. Both may be installed side by side, using the team's existing signing secrets. AIR does not install Health's map, exercise recorder, location permission or Llama runtime. Initial build targets ARM64 Android devices supported by Expo 55; tested older/lower-memory device behavior and 32-bit support are not yet established.

**Manual signed build:** on GitHub Actions open `VEYLQON AIR Android APK`, select the tested branch (`main` or `beta`), and Run workflow. Separate artifacts `veylqon-air-production-signed-apk` and `veylqon-air-beta-signed-apk` contain `VEYLQON-AIR-1.33.5.apk`; correct branch API origin is built in. No automatic push build, store publication or deploy. Existing Health workflow is separate.

Local wake model is retained. The standalone AIR HUD now uses nine original transparent Halo sprites; Health keeps its own separate assistant design. Native opt-ins and install remain independent. Wake starts only after a visible AIR permission flow, then background operation is a visible microphone foreground service; no automatic service restart from boot/background and no permission bypass.

## Device test checklist
1. In AIR settings select In AIR only or Background wake, grant microphone and visible notification; enable display-over-apps, then Enable Floating AIR separately. Confirm wake model ready, phase wake, and permission status. Sleeping AIR shows no floating HUD; the visible Android microphone notification indicates the enabled detector. When a wake phrase is recognized, Halo appears at the top-center. Drag to reposition while active. The HUD close control returns AIR to sleep; notification Turn off disables wake.
2. Say Hey AIR / Hello AIR / Hi AIR / Wake up AIR / AIR wake up and wait for the acknowledgment before speaking a short command. Same-breath wake plus command is not guaranteed. Optional “AIR” and “wake up” are off by default because they can false-trigger. Re-enable explicitly if you previously allowed bare “wake up”. All matches only wake listening, including early short matches of longer phrases. Silence returns to wake state; stop via notification or settings. Enhanced sensitivity is experimental and off by default; enable only if the standard detector misses short phrases. It can increase false wakes and never verifies who is speaking. AIR can retain an explicitly opted-in, already-running Background wake service after removal from Recent apps. Existing users must select Background wake again and accept the updated disclosure; Inside AIR only still stops on departure. Android force-stop, active-app Stop, OEM battery restrictions, process termination, lock screen, competing microphone or missing recognition pack can stop/limit behavior. Use Turn off in the visible microphone notification to stop listening, even without the AIR screen.
3. AIR speaks only through the bundled, checksum-pinned independent English male neural model in the private voice/Command Research APK. Android speech recognition is English-only and may use the platform recognizer only with your separate opt-in. There is no Android system speech synthesis or substitute speaker: unsupported language, missing pack, low memory or voice-worker failure leaves text/nonverbal cues available. The isolated service re-warms with bounded retries, checks the worker after idle, and accepts a fresh preview/retry demand after cooling down. Both wake cues use the identical cached voice. The standard APK without the pack intentionally does not speak. This is not the exact game-character voice; voice-pack redistribution rights need review. Typed replies remain visible.
4. Open Instagram/Spotify, set an explicit alarm/timer or control media only after granting that scope. Scrolling other apps is not available: this release contains no Accessibility Service. Message scope only opens a composer after explicit recipient/text review; user sends it personally. No unrestricted app access, screen reading, direct message sends or model-driven actions.
5. Optionally enable the Health connection. Run, walk, cycle and hike requests open a fixed review URI in the separate Health app; its existing account, permissions and confirmation remain necessary. Health lifecycle signal uses signature-protected permission, parking standalone wake while Health is visible; reopening AIR clears stale park if Health crashes. Do not keep the previous Health global background wake APK enabled; update Health to the foreground-only AIR release first.
6. Optional connected model answers require separately signing into the VEYLQON account and granting text-only consent. The app sends only the current unhandled question to the first-party streaming endpoint. Backend must be configured; no trained model or hosting is claimed by the app. Revocable permissions are independent; clearing latest command doesn't revoke wake. No conversation history persisted in app. Native transcript handoff is volatile, one-time account-scoped UUID; no raw transcript in notification/URL. The signed APK, Kotlin compilation and actual wake, latency, device support and third-party app behavior require the workflow/device tests.

### Hands-free follow-up window
After an explicit wake, AIR acknowledges locally, then opens one short speech
recognition turn. Once the spoken reply finishes, AIR listens again (no wake
phrase needed). Say “go to sleep”, “stop listening”, or remain silent to return
to wake-only detection. A session continues while you ask follow-up questions. The 90-second safety window is renewed by accepted speech and foreground reply completion; a
15-second recognition slice with up to four fresh capture windows after silence (never extending the 90-second inactivity bound), app exit from foreground,
permission revocation, lost overlay, lock screen, or Health microphone takeover re-arms or stops listening.
A foreground reply must finish (or be stopped); speech recognition never runs
concurrently with AIR speech. A background turn may continue only in an unlocked
interactive screen with the opted-in visible overlay; unsupported queries use
the existing one-time handoff. Private message drafts and Health review close
the session. A locked screen receives at most a generic open/unlock notification;
AIR does not bypass the Android lock screen, expose private data or execute
phone controls while locked. Android OEM speech/FGS restrictions still apply.

The keyword engine now requests one trailing blank and 50ms audio chunks to
reduce detector latency while retaining the existing threshold and exact
wake words. Actual miss/false-positive rates, brief “Hey AIR” pronunciation,
background handling, and latency need signed-APK tests on representative phones.

### OwnerTest (private only)
The OwnerTest workflow requires per-account voice enrollment and explicit activation before any spoken command executes. Guest, unenrolled, unavailable or rejected voices cannot fall back to unrestricted recognition; typed commands are disabled in OwnerTest. A generic wake acknowledgment can still be triggered by anyone. The standard build does not provide owner-only voice recognition. This is a research filter, not strong biometric authentication: real phone calibration and replay resistance are unverified. Do not publish the OwnerTest APK as production.

Transient empty/no-match or busy/audio failures retry within a single 15-second command window; no extra permission or new wake phrase is needed. Fatal errors remain explicit; owner-mode never falls back to general speech recognition.

### Sign-in required (1.33.3)
AIR now starts with a dedicated VEYLQON sign-in screen. A valid account and any
required email verification must be confirmed before voice or phone actions are
enabled. The existing production mobile login, session and email-code APIs are
used. The secure saved token is checked on cold launch; a fresh connection is
required then, and pre-1.33.3 saved sessions need one new sign-in. Local commands
can continue offline during an established session, subject to each consent.
When the seven-day session expires, or you sign out, the native wake service,
speech, overlay and pending handoffs stop. Phone permissions are account-scoped;
legacy device-global grants are not carried forward. OwnerTest still additionally
requires the experimental per-account voice enrollment before spoken actions.

### Contextual reasoning (1.33.3 combined)
Basic commands and greetings are handled locally without a language model.
For general questions enable the VEYLQON hosted text model, and separately
enable the recent conversation-context switch. The latter sends only the last
three completed hosted-model question/answer pairs in that session and is off
by default. Model replies stream to speech one sentence at a time; they never
execute actions. The history is held in memory, not persisted, and clears on
sign-out, sleep, backgrounding or disabling the permission. The hosted model
must be configured and the main API deployed; without it AIR still handles
supported local commands, but cannot generate arbitrary reasoning answers.

### Marketplace updates
AIR checks the public VEYLQON release catalog on launch and periodically while
in the foreground, including while signed out. It shows only a strictly newer,
verified, branded public AIR APK, never private OwnerTest files. An update
opens the download in the browser and requires Android's normal confirmation;
no silent install or extra installer permission. Keep package ID and existing
signing key unchanged so a signed update can preserve local app data.
Publish regular signed APKs with tags `air-android-v1.33.3` and
`health-android-v1.33.3` and exact branded asset names. The registry updates
the website and compatible installed apps automatically. Earlier standalone AIR
versions missing this feature require one manual website update.

## Existing standalone Agent capabilities (introduced in 1.33.4)

See [AIR Agent architecture, permissions, model host and rollout checks](../../docs/VEYLQON-AIR-AGENT.md).
The current signed candidate build uses versionCode 13305 and
`VEYLQON-AIR-1.33.5.apk`. Existing published APKs stay unchanged until
the operator verifies the candidate and explicitly creates the new release.

### AIR experience (updated in 1.33.5)
The optional three-step setup, dashboard, Session, Tools and grouped Settings use the same account-scoped grants and approved transparent Halo assets. No permission is granted by simply opening AIR. The OwnerTest guided voice flow requires Android credentials, explicit consent, three ordinary answers and an independent fourth match sample; a final Save confirmation precedes storing the encrypted template. Its model pack remains private research-only. No raw enrollment audio is retained or uploaded. An unmatched voice cannot change the template. Normal public AIR does not claim owner authentication.

## 1.33.5 transparent Halo and user-directed workspace
The Android overlay is absent in idle, starting, retry, paused, suspended, and
off states. Wake detection still runs when permitted in the existing foreground
microphone service. It reveals Halo before accepting speech on an unlocked
background screen; attachment gets a bounded 400ms wait, with explicit
notification handoff if the platform does not make the HUD visible. It never
uses the overlay to bypass the lock screen or disabled permissions. Native
speech recognition amplitude changes the displayed waveform, and reduced
motion uses static frames. Speech reply animation indicates speaking, not a
measurement of synthesized audio. Idle or explicit sleep cancels the active
turn and hides Halo. Physical background wake, latency and OEM behavior remain
acceptance tests, not guaranteed by a native compile.

Version 1.33.5, versionCode 13305, same package and signing identity. Standard
artifact VEYLQON-AIR-1.33.5.apk; OwnerTest remai