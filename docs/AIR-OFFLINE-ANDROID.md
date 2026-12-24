# Standalone AIR — on-device answers and outage fallback

## What works without a hosted model

The existing bundled, trained AIR intent classifier and reviewed command
grammars stay on-device. Within a live verified signed-in session, time,
date, arithmetic, conversions, supported alarms/timers, approved app launches
and other scoped local tools do not require AI inference or connectivity.
The target app may need internet for its own service (e.g. music playback).
AIR's hosted language model is optional. Online answer failure falls back to
the local answer path; the ordinary read-only stream aborts if no visible text
arrives in eight seconds. A 30-second in-memory backoff avoids repeatedly
sending unanswered questions to an unreachable provider. This does not retry
messages, task writes or other external actions. Local and hosted model turns
are separate, short-lived, and never shared with each other automatically.

## Optional real on-device language model

From first setup or Settings > Tools > Offline answers, users can explicitly
download **AIR Local Lite**. No model weights are bundled in the APK. It uses
the official Qwen2.5-0.5B-Instruct Q4_K_M GGUF, Apache 2.0 (Qwen), with
llama.rn 0.13.0 (MIT; llama.cpp binding). Runtime dependencies are pinned in
the APK's package lock file. Official model reference:
https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/blob/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf

- Size: exactly 491,400,032 bytes.
- SHA-256: 74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db.
- 64-bit ARM phone; approximately 3 GB advertised system RAM and at least
  750 MiB available at install/inference. At least 800 MiB free disk for download.
- Explicit user-confirmed download to app-private storage, no account data,
  credentials or prompt content sent with that model-weight request.
- File size and SHA verification, then an actual small inference startup test
  on the device, before moving to the installed path. A partial or failed
  download is discarded. The first inference in each process also verifies
  installed integrity. Disable/remove controls remain available.
- CPU-only, 2 threads, bounded context and output, one native operation
  at a time. Leaving the app stops generation. Timeouts cannot release native
  ownership until the actual operation has returned and been released.
- The small model can give some general text answers, may be inaccurate and
  is not a substitute for the hosted model's reasoning or code workspace.
  It never receives notification data, task records, account secrets or
  phone-control capabilities. It cannot run commands, send, read, save,
  execute, or change anything; known action-completion claims are rejected.
  Model responses are labeled on-device and may be inaccurate. No online
  factual, coding accuracy, or voice response-time guarantee.

## Cold offline launch

AIR must still verify a signed-in account online before enabling native
microphone, owner voice, phone, notification, messaging, or account functions.
If an already verified and unexpired cached account opted in previously, and
account verification fails specifically because transport/the server is
unavailable, a limited **Offline text mode** lets the user type informational
requests using built-in time/date/math or the enabled installed small model.
It receives no account token and installs no authenticated native gate.
Server rejection, an invalid/expired token, or missing opt-in never authorizes
this mode. Reconnect and verify online to regain signed-in controls. This does
not claim offline cold-start voice activation or account authorization.

## Release checks

- Source and fixture tests exercise consent, resource/hash guards, startup
  failure handling, separate local/hosted context, read-only timeout and
  ordinary local phone command routing, and unauthenticated cold offline screen.
- Expo prebuild registers the new narrow resource/hash native module and CPU
  runtime with the same proguard keep rule as Health.
- Require signed APK to contain arm64 librnllama.so and librnllama_v8.so.
- Physical device verification before public release: sign in, grant selected
  scopes, download on Wi-Fi, ensure integrity/startup test finishes, then
  turn off internet while signed in. Try time, calculate, timer, ask a simple
  question and follow-up, cancel mid-generation, and reconnect. Test cold
  restart after enabling limited offline mode. Test low-memory refusal and
  remove/download again. If disabled or unavailable, built-in skills must
  remain responsive. Do not claim actual phone inference/latency from mocked
  host tests alone.

## Verified desktop model smoke

The exact official 491,400,032-byte GGUF was downloaded and SHA-256 verified against the pinned manifest. An isolated authenticated llama.cpp CPU-only loopback test (two threads, 1024 context) answered a synthetic sky-color question with a coherent explanation: first visible token 3.807 seconds, full response 6.735 seconds. This was not an Android JNI/device performance or general accuracy benchmark. The pinned llama.rn 0.13.0 Android native archive was separately downloaded and its package-manifest SHA-256 verified. The actual phone setup still requires its on-device load/self-test. No model weights or downloaded runtime archives are shipped in the source ZIP.
