# AIR 1.36.2 — independent voice audition (private only)

Base main: `3e9c9e211975f967cfb09f4588f22b456cbad0fe`. AIR only: versionName 1.36.2, versionCode 13602, package com.veylqon.air and signing path unchanged. Life OS, Health, Learn, Shop and the production backend stay at 1.36.1. No database migration, new permission, deployment or public release.

## Voice
The approved reference is short character dialogue, used as an artistic reference for a natural, controlled male tactical delivery. No game/actor audio is bundled, cloned or used to train the model. The voice is a separate trained British male voice. It is not a verified likeness and needs Hemanth's own listening test.

The private audition APK bundles a SHA-256-pinned [Sherpa ONNX Northern English Male Piper model](https://k2-fsa.github.io/sherpa/onnx/tts/all/English/vits-piper-en_GB-northern_english_male-medium.html). It reuses the previously pinned Sherpa 1.12.34 native runtime, CPU-only, one speaker, 22,050 Hz. Its compressed download is about 67 MB; extracted pack is about 81 MB. This is deliberately separate from the normal APK because it is larger. No downloaded actor clip is in the repo or APK.

Model weights and data are unmodified. The archived model card describes OpenSLR 83 (CC BY-SA 4.0; [dataset source](https://www.openslr.org/83/)) and Lessac training base ([Lessac terms](https://www.cstr.ed.ac.uk/projects/blizzard/2013/lessac_blizzard2013/license.html)); eSpeak NG phoneme data has upstream licensing obligations. The private audition includes source attribution and model card. **Public redistribution requires checking all model, base training data, phoneme-data and runtime license requirements**, including corresponding source obligations, before publishing. No commercial clearance or public distribution authorization is claimed.

## Behavior
- One process-shared model, prepared asynchronously at authenticated sign-in or service startup, guarded by available device memory. No separate model selector.
- English speech uses the dedicated model when ready, including wake, replies and background speech. One fixed wake acknowledgment is precomputed privately in memory on the user's device. AudioTrack streams generated sentences and waits until playback drains. Cancellation and timeout stop playback before command capture resumes.
- No previous exaggerated pitch, EQ, or system mix alteration. If loading fails, device RAM is insufficient, or another language is selected, the configured device's natural offline TTS is used. A failure after audio starts does not repeat the reply through another voice.
- Settings → Voice → Neural voice status; English Preview refuses to silently play the fallback. When ready, it speaks “Copy, sir. AIR online. Systems operational. Awaiting your orders.”
- Model preparation time and real-device warmth/latency, audio quality, memory and long reply behavior still need on-device tests. Device fallback may not be male. Existing speech recognition, owner checks, permissions and cloud reasoning remain unchanged.

## Build and audition
Apply the accompanying patch to the exact base; run `gh workflow run veylqon-air-android.yml --ref main -f air_neural_voice=true`. Keep owner/notification research inputs false. Download the artifact `veylqon-air-voice-audition-signed-apk`, not the standard AIR artifact. Install over the earlier signed APK, sign in, wait for voice status to say ready, preview and compare with the reference. Test wake/reply in foreground and background, including airplane mode and device memory. Keep the audition private until approval and license review.
