# Local AIR wake word (Android integration candidate)

AIR supports two explicitly selected microphone modes in an optional build: in-app only and background. It starts only while the app is visible, after the operating system grants mic and visible notification permissions. It uses the Sherpa ONNX English GigaSpeech keyword model without calling STT, an API, writing audio, or keeping transcripts before wake. Buffers are transient and overwritten. No paid API key is needed.

The background service posts its own ongoing notification with a Stop action. Mode is process/session-scoped and off by default; no automatic restart after wake, stop, app destruction, or boot. In-app mode stops when app is no longer visible. The in-app wake event opens AIR; background activation shows a notification. A tap is required to open AIR from the background, and then the user initiates speech capture. Same-breath command capture and automatic outside-app execution are **not included in this candidate**. Android restricts starting microphone foreground services from the background; there is no full-screen intent, boot receiver, or OS bypass. Wake is not a grant to access other services.

## Integration
Expose `AirWakeSettings` in a signed-in Health settings area. Import `useAirWake` in the Health root; pass `enabled` only for signed-in users, onWake opens existing AIR UI, onError shows the message. Before opening AIR manually, starting ordinary speech recognition, or signing out, call `stopAirWake()`; this also makes sure the microphone stops on logout. Wake only activates AIR UI, not GPS or any other action. The existing deep link `novahealth://air` is used by the activation notification. For the user, close settings after enabling and do not open ordinary speech recognition until the detector is stopped.

## Build asset preparation
Default builds do not add the foreground service or detector. The UI says the engine is unavailable. To build the optional wake engine, obtain the official Sherpa ONNX AAR for v1.12.34 and official English GigaSpeech model archive (see references); verify release hashes independently. The optional script pins the SHA-256 of the official v1.12.34 AAR HTTPS download and the official GigaSpeech archive. It requires Python sentencepiece 0.2.0. Both downloads matched the official upstream `v1.12.34/checksum.txt` and `kws-models/checksum.txt` manifests. Model tokenization is also pinned; script produces the two distinct keyword labels. Run:
```
python -m pip install sentencepiece==0.2.0
python scripts/prepare-air-wake.py
AIR_WAKE_ENABLED=1 npx expo prebuild --platform android --clean --no-install
```
Inspect generated Android project and enable the existing Android build with AIR_WAKE_ENABLED=1 also present during prebuild. The asset preparation script includes the verified Sherpa Apache 2.0, ONNX Runtime 1.23.2 MIT license and third party notices, and model README attribution in the optional APK's assets. Do not commit binaries or model assets. Use the existing signed APK workflow only after verifying generated project and adding explicit wake asset build stage; select optional `air_wake: true` in the Health APK workflow. The workflow downloads the pinned assets into the runner only, prebuilds with the native plugin, and enforces the existing APK size and signature checks before artifact publication. The optional plugin includes the Sherpa JNI R8 keep rule and excludes the two ARM64 C/C++ API libraries, which are not dependencies of its JNI library (ELF dynamic dependencies inspected).

Verified asset sizes: approximately 5 MB model files, 46 MB AAR (all ABIs), approximately 9 MB compressed ARM64 JNI+ONNX runtime before APK compression/alignment. Final APK is not yet verified. A 69.9 MB baseline may exceed the 80 MB limit with these additions, particularly if JNI libraries are stored uncompressed. ARM64-only app packaging may make the model feasible, but the extra Sherpa runtime could exceed the project's existing 80 MB restriction. Do not release unless the actual signed artifact passes the existing size check. If size is over the cap, move wake model to an optional verified download or revise inference runtime; do not ship oversize.

## Required device checks
- Off and mic permission denial: no recording service.
- In-app: enable, detect each phrase, verify AIR opens, and mode switches off. Switch apps without speaking and verify notification/mic disappear.
- Background: enable, app background, persistent stop action; use each phrase and tap wake notification. Deny notification, verify start refuses. Verify the mic stops after detection.
- Speak ordinary conversation in local languages, hold incidental similar phrases; measure false positives. Do not use a voice recorder or continuous STT for this.
- Revoke mic and sign out; verify wake stops. Reboot and force-stop must not automatically re-arm.
- Verify no alert/action starts workout or changes plans before the independent service permissions.

References: Android docs for microphone foreground services https://developer.android.com/develop/background-work/services/fgs/service-types ; restrictions https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start ; Sherpa ONNX KWS https://k2-fsa.github.io/sherpa/onnx/kws/index.html ; AAR release https://github.com/k2-fsa/sherpa-onnx/releases/tag/v1.12.34 ; models https://github.com/k2-fsa/sherpa-onnx/releases/tag/kws-models .
