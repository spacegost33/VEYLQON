# VEYLQON AIR Agent — 1.33.5 candidate

The standalone Android app now chooses the least complex available path:

1. Existing guarded wake, identity, time/date, supported phone actions and
   Health review remain local and retain their permissions. Existing wake
   service, native speaker-research policy and foreground microphone notification
   retain their consent gates; standalone AIR uses active-only transparent Halo.
   Health keeps its own assistant.
2. Arithmetic and fixed distance/mass/time/volume conversion run locally on
   both device and server, with a bounded parser and no executable expression
   evaluation. Neither needs an inference host.
3. Explicit Life OS requests use separate signed-in, per-account read or
   write permissions. "Show my Life OS tasks" retrieves only up to 12 recent
   pending tasks; "create Life OS task titled Practice Kannada" shows a
   confirmation before one authenticated save. No record data goes to AI.
   A lost create response is uncertain; check Life OS before retrying.
4. Ordinary unanswered questions use the existing speech-first streamed answer.
5. "Write Python code to sort numbers", supported complex request phrases, or
   "agent: compare these approaches" enter the hosted AIR Agent route, only
   after the separate Agent and online-model permissions are enabled. A short
   spoken acknowledgement begins locally, independent of inference. A bounded
   model loop can use arithmetic or compatible-unit conversions for at most
   two actual tool calls, then answer or return one code draft of at most 4,800
   characters. Tool failures, malformed outputs, missing configuration and
   timeouts fail visibly; nothing is pretended complete. No remote model output
   may call Android actions or write account records. Code is never automatically executed,
   installed, sent externally or written to a private directory; a visible
   Android Share button exports the draft as text only when the owner taps.
   To refine code, select "Refine this draft" and describe the edits; AIR asks
   before sending that existing draft again. Optional separately approved
   Python execution is described below; generation alone never tests code.

In 1.33.5, a separate explicit "plan a workflow to ..." request may ask
the configured model to suggest one to five finite typed actions. The model
has no account, screen, private history, or executor. The response passes a
strict server/client schema and is shown as a suggestion; separate explicit
review and scoped live checks precede each fixed native or service action.
Ordinary free-text answers and code artifacts still cannot trigger actions.
See [reviewed workflows](VEYLQON-AIR-REVIEWED-WORKFLOWS.md). The local document
workspace uses Android's picker and never uploads the chosen document to AI.
The company code proposal workflow is separate from the public app:
[Company Dev](VEYLQON-AIR-COMPANY-DEV.md).

The code follows the local-first routing and bounded tools pattern described
in Stanford's OpenJarvis architecture and the OpenUltron demo. It is an
independent implementation, not a port of their Windows/Android screen-control
code; no third-party source or model weights are copied here.

## Real hosted models (not preconfigured or deployed)

For the newer checksum-pinned Qwen3.5-4B candidate and optional private llama.cpp
host, see [AIR local model host](VEYLQON-AIR-LOCAL-MODEL.md). Existing Ollama
configuration remains supported; the Android app still needs an operator-owned
always-on HTTPS gateway to use hosted reasoning.

The new endpoint requires the same first-party authenticated gateway already
described in docs/VEYLQON-AIR-MODELS.md. If no models are configured, offline
commands, calculations, conversion and authenticated Life OS tools still work,
but general hosted and coding answers do not. The settings check reports
configuration shape only, not a live generation benchmark.

On an always-on Linux inference host (with adequate RAM/disk and suitable
compute), install and start Ollama in its local-only mode; e.g. set
OLLAMA_NO_CLOUD=1 in its own service environment. Keep Ollama itself bound to
loopback, never expose 11434. Example operator-selected local models:

    ollama pull qwen2.5:1.5b
    ollama pull qwen2.5-coder:7b

A 7B model may not run comfortably on an 8GB RAM laptop. Start with a single
small model, then add the coding model only if real hardware tests justify it.
The optional advanced model influences model capability, not a promise of
human-level reasoning; no VEYLQON foundation weights have been trained.

From a checked-out candidate source tree on that host:

    export VEYLQON_AIR_MODEL=qwen2.5:1.5b
    # Optional, only after installed and benchmarked:
    export VEYLQON_AIR_AGENT_MODEL=qwen2.5-coder:7b
    read -rsp 'AIR gateway secret (32+ strong printable chars): ' VEYLQON_AIR_API_KEY; echo
    export VEYLQON_AIR_API_KEY
    node services/air-model/server.mjs

Both model names must be allowed on the gateway; the optional Agent model
must match exactly in the Worker. Omit the optional variable on both ends to
reuse the ordinary model. The gateway accepts one request at a time, keeps a
model warm for five minutes, rejects cloud-tagged models and arbitrary upstream
URLs, and never logs prompts. Use a stable TLS reverse proxy/tunnel for the
gateway at 127.0.0.1:8788, not for Ollama. No public unauthenticated endpoint or
temporary public tunnel should be treated as production. Choose a reliable
host first; any hosting cost needs the operator's own decision.

Configure Cloudflare Worker variables (name of production Worker:
veylqon-api; only after testing the intended environment):
* VEYLQON_AIR_MODEL_ORIGIN: exact stable HTTPS gateway origin
* VEYLQON_AIR_MODEL: local standard model
* VEYLQON_AIR_AGENT_MODEL: optional exact locally installed advanced model
* VEYLQON_AIR_API_KEY: secret, not public or copied into mobile app.

Never send these keys in chat, commit them, or set a third-party model fallback.
Worker model routing is allowlisted by deployment config; the phone never
chooses an inference host or receives the gateway secret.

## Verify and deployment order

1. Verify CI and build the signed AIR APK candidate from the exact source,
   using the existing AIR Android signing identity. Public regular build with
   air_owner_experimental=false. Other Android products remain at 1.33.4 source versions; existing public downloads remain available until each candidate is tested.
2. Deploy the server API candidate before testing new Android tools. Test
   local quick arithmetic when cellular and Wi-Fi are disabled, ordinary
   hosted streaming, a real model multi-step arithmetic query and code artifact
   generation/refinement with the consent gates, permission revocation, sign-out,
   incomplete/malformed server response and network failure. Test two different
   accounts for Life OS read/write isolation. Confirm one exact task created
   only after review; cancellation must create none.
3. Measure 20+ calls per language and low/high-end phones, including warm and
   cold gateway. Measure wake-to-audio acknowledgement, final ASR-to-actual
   local response, first hosted sentence, advanced completion, and failure.
   A local arithmetic benchmark only measures JavaScript compute, not speech
   recognition/TTS, phone hardware, network, cold model or model accuracy.
   Target <1 s local response when microphone/TTS are ready; no such guarantee
   has been established. Hosted multi-step tool or coding requests may take up
   to 35 s on the server (40 s mobile deadline) and announce they are working,
   rather than claim an immediate final answer. Do not advertise instant model
   thinking or human-equivalent reasoning based on these tests.
4. Public rollout only after signed artifact install, wake, offline and
   hosted model tests. Use the unchanged package com.veylqon.air, versionCode
   13305 and asset VEYLQON-AIR-1.33.5.apk. Release tag air-android-v1.33.5 only
   when ready; the existing website catalog recognizes trusted signed-release
   metadata, so the currently published v1.33.3 is not overwritten prematurely.

## Not included / later work

No arbitrary device shell, covert screen access, Accessibility service,
unrestricted file system, third-party Gmail/Calendar connector, background
screen automation, exact speaker-authentication promise, general-purpose build/test shell, or complete Android/desktop agent parity. Native offline language-model
packs remain future work for standalone AIR; existing native wake and on-device
commands are still the offline fallback. A larger reasoning model, broader isolated
build/test workspace beyond Python, connector permissions and a measured
speaker-verification study are separate future implementation steps.

## Optional reviewed isolated Python execution (separate candidate extension)

This is not arbitrary device or host control. Only the current generated
Python artifact can be submitted; the owner enables an additional account
permission and explicitly reviews its entire source and confirms every run.
The Android client sends exact source, not a shell command or filesystem path.
The model itself cannot call this endpoint, cannot automatically trigger a
run, and never receives its captured output or reads its files. The run output
is held in the current phone view only; sign-out, leaving AIR, or a new
unrelated request clears it. A successful process exit is not proof that code
is correct or all tests pass.

Host: a dedicated, patched non-root Linux x64 or arm64 runtime with a system
Python 3 installation in /usr/bin, matching standard library in /usr/lib and
the standard Debian/Ubuntu-style multiarch runtime libraries. Install
bubblewrap, util-linux (unshare), Python 3 and libseccomp2. This is NOT enabled
by default, and no production runtime is currently configured. The host must
permit unprivileged user namespaces and isolated network/mount/PID namespaces;
if its kernel/container/AppArmor policy prevents that, use a suitable
dedicated host, do not disable the gates or weaken system protections.

The tested host setup uses outer unshare network isolation and inner
bubblewrap with user/PID/IPC/UTS isolation, disabled additional user namespaces,
no capabilities, an unprivileged UID and no host workspace, home, /etc or
secrets mounted. Only the system Python executable, standard library,
runtime libraries, and trusted bootstrap are read-only mounts. Minimal /proc
is private/read-only; temporary writable RAM is bounded and discarded.
The process is stripped of inherited environment variables, receives code on
stdin, cannot create sockets, fork, spawn, or exec (Linux seccomp), and is
limited to one job at a time, 2 CPU seconds, 6 wall-clock seconds, 256 MiB
address space, 32 file descriptors, 256 KiB per file, 1 MiB temporary RAM and
16 KiB combined captured output. Fork/exec and network are both kernel-denied,
rather than relying on Python-level restrictions. The system does not mount
a persistent code directory or provide arbitrary execution on Android.
No external dependencies or shell binaries are supplied. No automatic
retries. A failed mandatory startup probe keeps execution disabled;
no unconstrained fallback. These controls reduce risk but cannot make an
untrusted-code service immune to kernel vulnerabilities; use a dedicated
host, patch it, independently review before multi-user exposure, and keep
the authenticated gateway private.

Before enabling, install the packages on your dedicated host, then run:

    AIR_SANDBOX_TEST=1 node --import ./tests/test-env.mjs --test tests/air-python-execution.test.mjs

This runs actual isolation tests, including bounded CPU, wall time, memory,
output and temporary file writes, denied fork/exec/socket calls and inaccessible
private paths. Do not enable on a failed result. Enable on BOTH the
operator-owned gateway shell and the Worker Variables and Secrets:
`VEYLQON_AIR_EXECUTION_ENABLED=true`. The gateway validates its boot probe
before exposing the bearer-authenticated /v1/air/sandbox/python route; the
Worker verifies account and request consent before calling it. Restart and
test using an explicitly reviewed simple Python draft, then verify cancellation,
permissions and failures. To disable, remove the Worker setting and remove it
on the gateway before restart. Existing conversation/model paths still work.
