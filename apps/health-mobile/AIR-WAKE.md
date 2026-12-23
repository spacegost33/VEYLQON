# Local AIR wake word (Android integration candidate)

AIR supports two explicitly selected microphone modes in an optional build: in-app only and background. It starts only while the app is visible, after the operating system grants mic and visible notification permissions. It uses the Sherpa ONNX English GigaSpeech keyword model without calling STT, an API, writing audio, or keeping transcripts before wake. Buffers are transient and overwritten. No paid API key is needed.

The service posts an ongoing microphone notification with a Turn off action. The permission preference defaults to off and is saved per account and API origin on this device. Enable or revoke it in the dedicated wake settings prompt. Android microphone and notification grants are still required. The native keyword microphone only starts while the verified app is visible. In-app mode stops when the app is no longer visible. Background mode continues with its notification; if a Health speech panel opens, its keyword recording is suspended while the existing user-started foreground service remains alive. It can resume that same service after the turn even if Health has been minimized. It never creates a new microphone foreground service from the background, and never automatically starts at boot.

### Floating AIR (opt-in)
First save Background wake. Then allow Display over other apps in Android settings, return to Health, and explicitly enable Floating AIR and hands-free speech. This separate opt-in authorizes the small draggable, non-focusable bubble (only over unlocked screens outside Health) and one bounded on-device command recognition turn after the wake phrase. It does not grant screen access, accessibility, or actions in other apps. The notification and bubble show status and include a stop action (the bubble × turns wake off). The keyword detection stream is discarded in memory, no transcript is kept before activation.

After Hey AIR or Hello AIR, wait for the bubble to show Listening — speak now, then say a command. On Android 12+ with an installed on-device recognizer and the selected language available, the command is captured for at most 12 seconds. There is no network speech fallback in the floating bubble. If the screen is locked, another app silences the microphone, the overlay is unavailable, or the offline language is missing, AIR offers the safe notification handoff or reports the problem. This does not guarantee same-breath recognition. A local English clock/date request can be answered in the bubble with an installed offline speech voice; an explicit supported Health/Open AIR command may bring Health to the foreground where the normal scope checks and action confirmations apply. Other questions offer Open Health to continue; there is no blanket permission to control other apps. Android or device vendor background policies may still suspend or block the service, overlay or activity handoff.

A temporarily silenced or disconnected microphone is retried at most three times (2, 5 and 10 seconds) from the existing foreground service, with visible retry status, then stops if still unavailable. No new foreground service is started in background. Wake status in the Manage screen distinguishes engine assets, microphone and notification permission, engine phase, last wake time in the current service, floating overlay grant, Android offline speech availability, and battery optimization. The keyword threshold has been adjusted from 0.35 to 0.30 (Sherpa's documented default is 0.25); this may improve sensitivity but requires actual device false-positive and missed-wake testing. No automatic battery settings bypass is attempted.

## Integration
Expose `AirWakeSettings({account,enabled})` in the signed-in Health screen. Call `useAirWake({account,enabled,retainBackground,onWake,onError})` with the verified account id. The separate retainBackground flag must be true only for a verified signed-in account. Disable the hook while a foreground command capture/response is active; call `suspendAirWake(account)` before opening AIR manually or accepting a native handoff. Stop/revoke on sign-out and never restart a service from the background. `setAirWakeSpeechLanguage(account,language)` synchronizes the existing selected locale to the native device-scoped setting; open AIR settings once after upgrade to synchronize an earlier selection. Off in settings and native Turn off explicitly revoke the saved preference. Validate notification links with `consumeAirWakeLink(account,url)`: a valid one-use result is `{transcript:string|null}`, otherwise false. The nonce expires in two minutes; no transcript is inserted in a URI, notification, saved preference or log. A native transcript must be passed through the existing guarded intent flow, not an unverified action executor.

## Build asset preparation
The GitHub Android workflow now includes AIR wake and floating support by default. An explicit build with AIR wake disabled omits the foreground service and detector; the UI says the engine is unavailable. To build the wake engine locally, obtain the official Sherpa ONNX AAR for v1.12.34 and official English GigaSpeech model archive (see references); verify release hashes independently. The optional script pins the SHA-256 of the official v1.12.34 AAR HTTPS download and the official GigaSpeech archive. It requires Python sentencepiece 0.2.0. Both downloads matched the official upstream `v1.12.34/checksum.txt` and `kws-models/checksum.txt` manifests. Model tokenization is also pinned; script produces the two distinct keyword labels. Run:
```
python -m pip install --only-binary=:all: sentencepiece==0.2.0
python scripts/prepare-air-wake.py
AIR_WAKE_ENABLED=1 npx expo prebuild --platform android --clean --no-install
```
Inspect generated Android project and enable the existing Android build with AIR_WAKE_ENABLED=1 also present during prebuild. The asset preparation script includes the verified Sherpa Apache 2.0, ONNX Runtime 1.23.2 MIT license and third party notices, and model README attribution in the optional APK's assets. Do not commit binaries or model assets. Use the existing signed APK workflow only after verifying generated project and adding explicit wake asset build stage; select optional `air_wake: true` in the Health APK workflow. The workflow downloads the pinned assets into the runner only, prebuilds with the native plugin, and enforces the existing APK size and signature checks before artifact publication. The optional plugin includes the Sherpa JNI R8 keep rule and excludes the two ARM64 C/C++ API libraries, which are not dependencies of its JNI library (ELF dynamic dependencies inspected).

Verified asset sizes: approximately 5 MB model files, 46 MB AAR (all ABIs), approximately 9 MB compressed ARM64 JNI+ONNX runtime before APK compression/alignment. The prior wake-only beta APK was built; the new overlay changes need the signed APK build and physical device validation. A 69.9 MB baseline may exceed the 80 MB limit with these additions, particularly if JNI libraries are stored uncompressed. ARM64-only app packaging may make the model feasible, but the extra Sherpa runtime could exceed the project's existing 80 MB restriction. Do not release unless the actual signed artifact passes the existing size check. If size is over the cap, move wake model to an optional verified download or revise inference runtime; do not ship oversize.

## Required device checks
- Off and mic permission denial: no recording service.
- In-app: enable, detect each phrase, verify command microphone opens automatically and the keyword detector suspends. Close the AIR panel after speech completes and verify wake detection re-arms. Switch apps without speaking and verify the notification/mic disappear, then reopen and verify auto-rearm.
- Background without overlay: save Background wake and switch apps. Verify the ongoing notification, detect each phrase, test the tap-to-speak notification handoff, and verify no automatic command microphone capture while locked.
- Floating AIR: grant Android overlay and explicitly enable Floating AIR. Confirm bubble appears outside Health but not over Health. Wake it, wait for Listening, speak a local clock/date request, and check response and re-arm. Then request a Health action; confirm the native nonce opens the guarded command review rather than auto executing. Ask a general question and check the offer to continue in Health. Confirm × and notification Turn off revoke wake. Deny overlay and offline language in Android settings and confirm fallback.
- While background wake is active, open foreground AIR, complete a command, and minimize without closing Health. Verify the foreground service was retained while the keyword recorder was suspended, and resumes only when the command mic and TTS finish. Force stop, task swipe, or sign out must stop the service.
- Check the diagnostic status for a missing language, silenced microphone, missing model or notification permission. Exercise on several Android versions and battery optimization conditions; no screen-reading or unrestricted third-party app control is implemented.
- Speak ordinary conversation in local languages, hold incidental similar phrases; measure false positives. Do not use a voice recorder or continuous STT for this.
- Revoke mic and sign out; verify wake stops. Sign in to a different account (or build pointing to the other API origin), and verify it has no inherited permission. Reboot and force-stop must not automatically re-arm until the signed-in app is visibly opened again.
- Verify no alert/action starts workout or changes plans before the independent service permissions.

References: Android docs for microphone foreground services https://developer.android.com/develop/background-work/services/fgs/service-types ; restrictions https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start ; Sherpa ONNX KWS https://k2-fsa.github.io/sherpa/onnx/kws/index.html ; AAR release https://github.com/k2-fsa/sherpa-onnx/releases/tag/v1.12.34 ; models https://github.com/k2-fsa/sherpa-onnx/releases/tag/kws-models .

## Lumen companion — approved Silk design
The character uses the approved 02 Silk visual: flowing, interlocking satin-silver
ribbons, a curly sweeping top feather, and the pale sage core. At rest the
ribbons wrap the face like a blanket, then unfurl around the same face. The
actual device assets are nine transparent 256px sprites derived from the
approved design's image-generated animation atlas (not a simplified live 3D
mesh). The atlas is supplied in the upgrade ZIP; scripts/slice-silk.sh reproduces
the runtime textures. This lightweight approach avoids a continuous 3D renderer.
The wrapped feather cloak is the resting state, not proof that the microphone is on.
The in-app resting companion and Android external overlay are draggable.
On actual Hey AIR / Hello AIR activation the curved feather cloak opens over ~260 ms.
AIR says a short acknowledgment in the selected language, then listens; the
external path uses offline TTS and its listening cue. If offline TTS is absent
or slow, the acknowledgment times out after 1.8 seconds and capture proceeds.
Wait for the listening indicator/cue. Do not speak during the greeting; this
prevents AIR from transcribing its own voice. Continuous same-breath recognition
is still not guaranteed on Android. A microphone permission prompt can precede
the greeting on first use. Thinking and speaking use separate expression frames;
the feather cloak closes when the conversation is minimized and idle. Reduced motion
disables transition animation. No new permission, model download, or network
call is required for the character itself. The external overlay still needs
explicit wake and display-over-other-apps permission, offline speech support and
a running microphone foreground service. Wake and overlay behavior need testing
on the actual phone.
