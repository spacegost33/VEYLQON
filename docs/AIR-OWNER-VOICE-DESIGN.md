# AIR private owner-voice and lock-screen design (experimental only)

## Release acceptance
- Wake by short "Hey AIR", "Hello AIR", "Hi AIR", "Wake up AIR"; optional bare phrase only with explicit opt-in.
- On wake, immediately acknowledge, then open one bounded speech turn. After speaking each response, listen for a follow-up; after silence, timeout, "go to sleep", cancellation, permission revocation or app lifecycle changes, return to keyword-only idle. No open recording during synthesized speech, no continuous conversational capture.
- Health in-app only; standalone AIR may use the user-started, visible foreground service while other apps are open. Retain explicit permissions, account-bound access, and on-screen approval for messages. No background mic after permission revocation or force-stop; no app-launch or private action on secure lock screen.
- Test actual physical acoustic behavior (quiet, noise, near/far, fast/slow phrases, multiple languages, repeat wake, device locked, battery saver, simultaneous Health). A green APK build is not a device result.

## Owner voice is separate from wake-word detection
KWS answers "what phrase"; an embedding answers "who spoke". Existing Android speech recognizer results are text, not voice; Android's onBufferReceived callback is not guaranteed. Audio source injection is optional in API 33+ and not universally supported. Do not treat recognizer confidence, language, or a matched keyword as speaker identity. To enforce owner-only mode, use one owned recording pipeline and run both ASR and speaker matching over the same utterance; a short wake phrase is insufficient alone. If enrollment, model, sufficient utterance audio, or matching fails, refuse the voice action. No silent fallback in owner-only mode.

Design:
1. Explain private on-device biometric-style matching and obtain explicit user opt-in. Require Android credential/biometric confirmation before creating/replacing an enrollment. Collect multiple short prompted enrollment utterances from the owner in quiet and ordinary conditions; only while explicitly recording. No enrollment from incidental/background speech. Do not upload voice, raw audio, or embeddings.
2. Use an independently pinned licensed speaker-embedding model (Sherpa-ONNX, CPU; existing AAR includes SpeakerEmbeddingExtractor) with a locally stored, encrypted template tied to account+installation. Zero PCM buffers after inference; store normalized vectors only; delete on revocation/account removal; backup disabled. Model version and threshold must be bound to enrollment.
3. In owner-only mode, capture bounded ephemeral PCM for each spoken command (including follow-ups), perform offline ASR and speaker match on same audio; reject low quality/too short and mismatches before routing. Do not assume a successful wake authorizes later speakers; don't disclose data on a mismatch. Use neutral "Voice not verified" feedback; do not indicate which user matched. Keep typed/manual action paths with normal account permissions. Refuse if offline ASR cannot verify audio provenance. Local ASR model availability, quality across English/Hindi/Kannada and low-end performance need device validation.
4. Voice match is convenience, not secure authentication. Recorded audio/replays, synthesized voices, noisy rooms and similar-sounding people can cause errors. For sensitive actions require device credential/biometric and review; never unlock device through voice. Do not weaken Keyguard, request accessibility merely for lock bypass, or imply speaker recognition is Android biometric authentication.
5. Default Android assistant role / VoiceInteractionService is a longer-term platform supported route for wake and lock-screen experiences. Must be selected by owner. Background hotword hardware availability differs by device; no privileged-only capture permission assumed. On lock screen allow safe generic response/request unlock; no private transcript/notification preview or privileged actions. If user means a command to lock the screen, implement only after confirmation with a legitimate explicitly authorized OS mechanism.

## Primary documentation
https://developer.android.com/reference/android/speech/RecognitionListener
https://developer.android.com/reference/android/speech/RecognizerIntent
https://developer.android.com/reference/android/service/voice/VoiceInteractionService
https://developer.android.com/identity/sign-in/biometric-auth
https://k2-fsa.github.io/sherpa/onnx/speaker-identification/
https://support.google.com/googleplay/android-developer/answer/10964491

This is a design and research checkpoint, not an implemented security guarantee. Prior v1.33 AIR Play Protect appeal still pending; do not hide the existing service or distribute by bypassing device protections.

## First real model experiment
Pinned Sherpa-ONNX 1.12.34 Python package; official ERes2Net speaker model (38 MiB, SHA-256 f1ee61be04000b50392a63442e5dd9feaea7e81dddd494d3647cf1c3d88a1498) and upstream demonstration archive (SHA-256 c93d331b0a43f8e8c920790ed45d5c8b00d8356b5e97197cc11aeac73277e233). Used two enrollment utterances from the upstream anonymous speaker-1 demo and held-out same/different speaker recordings, English and Chinese. No user voice or private data used. Results in OWNER-VOICE-EVALUATION.txt.

The same-speaker score varied 0.092–0.341 for 0.8-second crops and 0.510–0.598 for full utterances. Different-speaker scores were lower on this tiny fixture, but replay of an enrolled recording scored 0.739. This confirms why a brief wake phrase alone is not sufficient, and why this model must never be used as an unlock credential. Full-duration inference took ~0.75–1.32 s per sample on this CPU; low-end Android speed still unknown. Do not use the demo scores to set a security threshold, and do not ship the weights until model-specific redistribution license and target-language validation are checked. Explore smaller English/cross-language embedding candidates for low-end devices and calibrate using consensual owner, non-owner, replay, language and noise trials.

## Implementation follow-up
Signed owner-test APKs can be built separately from normal releases; standard APK default is disabled, with local encrypted per-account enrollment and same-PCM speaker/ASR matching only in explicit research builds. Read OWNER-VOICE-PROTOTYPE.md for configuration, thresholds and reproducible model results. Actual user voice enrollment, false-accept/reject and replay trials, performance, model redistribution rights, and signed device test remain outstanding. Do not publish owner-test APKs as public releases.
