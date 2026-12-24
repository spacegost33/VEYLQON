> Android 1.35.1 moves AIR wake, microphone and models to the standalone AIR app. Earlier embedded-Health assistant setup instructions below are historical. See ../../docs/VEYLQON-CENTRAL-AIR-1.35.1.md.

# VEYLQON AIR in Health — 1.33.0

Health AIR is now intentionally foreground-only. Install the separate
**VEYLQON AIR** Android APK for phone-wide wake, floating Silk and optional
phone controls. Its package is `com.veylqon.air`. Health retains the existing
`com.novax.health` package/signing/storage to preserve installed-app data.

## Inside Health
1. Home > Progress > wake permissions > Manage > Only while Health is open >
   Allow and save. Grant microphone and notification permissions if asked.
   Earlier Health background consent is narrowed to in-app only; Health no
   longer requests Android overlay permission.
2. The approved Silk character initially rests top-center. Tap the character
   to open AIR or say **Hey AIR**, **Hello AIR**, **Hi AIR**, **Wake up AIR**, **AIR wake up**.
   Plain **Wake up** is a separate opt-in because everyday speech may trigger it.
3. Wake opens Silk and starts a bounded command capture after the short greeting.
   No regular tap-to-speak button in the main AIR panel. Type is retained as
   an accessible fallback. If voice fails, read the exact error in the AIR
   panel and Manage > Wake engine status. Install the Android offline speech
   language/voice pack, or explicitly allow the Android network speech service
   in Permissions if your device lacks compatible offline recognition.
4. Health AIR uses fast local commands, time and greetings. It can start,
   pause, resume and finish a run with separately granted workout permission.
   Uncertain interpretations require confirmation; finish opens review, never
   saves or shares automatically. For general AI and phone controls use the
   standalone AIR app. The Health coach and offline coach remain separate.
5. Voice selection is under AIR Permissions. Default prefers an explicitly
   male-named installed voice if present; choose and preview an available voice
   because Android does not always identify gender. The spelling VEYLQON is
   preserved; speech pronounces Vayl-kon. Spoken acknowledgment precedes the
   command microphone so AIR does not record its own greeting.
6. Wake is off when Health is no longer visible, and the two matching-signature
   apps coordinate to park the standalone microphone while Health is open.
   If both applications do not share the same signing identity, disable one
   wake listener. The standalone app does not execute arbitrary Health deep
   links; its allowlisted run review enters signed-in Health and asks permission
   and confirmation.

## Engine and privacy
The pinned Sherpa ONNX keyword model was verified before packaging; keywords
are generated as HEY_AIR, HELLO_AIR, HI_AIR, WAKE_UP_AIR, AIR_WAKE_UP and optional AIR / WAKE_UP.
The normal keyword file excludes AIR and WAKE_UP; opt in separately for both. Short phrases may match early in longer wake phrases and trigger on everyday conversation. Every match only wakes the agent: wait for the acknowledgment before issuing a command. Existing plain-wake opt-ins must be explicitly enabled again for the expanded aliases. The upstream threshold is 0.25; actual device sensitivity and false positives
must be tested. The service uses local keyword detection only, processes
transient audio, does not persist the microphone input, and uses bounded command
recognition. No automatic restart after force-stop or reboot. A system
notification indicates active wake microphone use. Android microphone access,
available recognition services, installed language data, battery management and
background restrictions can still interrupt a turn. No claim of continuous
same-breath wake+command recognition across every phone.

The approved Silk design uses nine lightweight 256px transparent 3D-rendered
sprite images rather than an always-running 3D engine. Reduced-motion is
honored; no per-frame idle timer. To recreate source textures, use
`scripts/slice-silk.sh` with the approved Silk atlas from the prior Silk package.
The standalone app uses the same sprite files.

## Run acceptance
Verify Health wake and speech inside Health, plus real run start/pause/resume,
GPS distance, elapsed time, average pace and background notification behavior.
After leaving Health verify its wake service stops and standalone AIR can resume
its own consented wake service. On an ARM64 physical phone with offline speech
and correct permissions, verify each phrase separately, then say the next
command after AIR's acknowledgment. Test denied permissions, revoked
permissions, airplane mode, app interruption and recording recovery. A green
bundle/native compile is not proof of actual phone microphone performance.

A command turn retains a single bounded 15-second listening window. Transient early no-match, speech timeout, busy and audio-capture results retry locally rather than immediately minimizing AIR. Fatal speech/language/permission errors remain visible for setup; AIR never silently enables online speech.

### 1.33.3 natural workout requests
Health AIR recognizes bounded everyday commands for the existing GPS Run, Walk,
Cycle and Hike activities: "start walking activity", "could you record my
walk?", "record my bike ride", "pause my activity", and others. A missing
activity prompts for the sport; a known recognition error such as "record
marun" is corrected to "record my run" and asks for confirmation. Walking,
cycling and hiking use a new explicit account-scoped permission; the old run
permission does not automatically grant it. No existing draft can be overwritten
or switched to a different sport, and finishing always opens the review screen.

AIR uses a short speaker-to-microphone settle period, filters likely echoes of its
own recent speech, and avoids repeating an identical fallback indefinitely. After
two unrecognized voice requests it gives a different concise message and returns
to wake-only listening. Genuine successful answers maintain the existing
follow-up window. The device's actual microphone, language model, and GPS
permissions still matter; this is not a general free-form speech model.

### Contextual Health reasoning
After the quick local command/clock/greeting path, AIR tries the optionally
installed Qwen Lite or Standard model, with short in-memory context from its
own completed local model answers. It acknowledges while loading/answering.
If no local reply is available and the separate Hosted VEYLQON reasoning
permission has been granted, the app can stream a reply from the configured
VEYLQON model service; only recent completed hosted model turns are included.
Local model turns are not transmitted to the hosted model. Audio, private
records and GPS data are not automatically attached. The assistant's generic
text output cannot execute actions. The guarded command and explicit
confirmation routes remain responsible for those actions. Context clears when
the session ends; no model-generated medical assessment or invented data.
Actual model latency/accuracy requires testing on the installed phone or host.
