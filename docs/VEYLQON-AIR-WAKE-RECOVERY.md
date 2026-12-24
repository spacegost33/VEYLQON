# AIR standalone wake and command recovery

The local keyword model, exact named wake phrases and default threshold are
unchanged. AIR normally uses the device's on-device speech recognizer after
wake, independent of the configured online reasoning model. The user must
previously enable wake; the ongoing visible microphone foreground service is
not restarted from Android boot, force-stop, or task removal.

- Wake acknowledgment is bounded (1.4 seconds for the normal build; the
  longer OwnerTest instruction is retained). The microphone is not opened
  until AIR's speech has stopped, including its short tail guard. Wait for
  the "Listening — speak now" indicator. Same-breath wake plus command is
  not guaranteed by this keyword detector and Android ASR handoff.
- If Android mic setup/read fails transiently, the existing authorized
  service makes four bounded retries (1, 2.5, 5 and 10 seconds). A previous
  recorder must release before a new one starts. Background and foreground
  use the same bounded retry logic; model loading failures aren't retried
  as if they were an audio-arbitration issue. Consent, account, and visibility
  restrictions still apply to all retries.
- Command capture distinguishes genuine silence from an unready, busy, or
  disconnected recognizer. It can reconnect the microphone twice within
  the existing 90-second inactivity window. It does not repeatedly open
  speech settings during routine microphone contention. Short speech slices
  and their bounded retries never renew that inactivity deadline.
- A recognized wake phrase alone, potentially the end of the original wake
  utterance, waits for the next command instead of generating a second greeting
  or querying the reasoning model. At most two extra capture attempts occur
  for wake-only echoes. A real request renews the conversation window.
- A consumed native handoff that is never started by the active AIR screen
  rearms wake instead of remaining suspended. An active review/reply still
  keeps the microphone closed. An old watchdog cannot interrupt a newer
  command.

## Acceptance on a signed APK (not established by JVM tests)

1. In AIR, grant the microphone and notification permissions, then enable
   normal wake mode. Confirm an unexpired signed-in account and offline
   speech data for the selected language. Say each of the five named wake
   phrases alone, then speak a second command when Listening appears.
2. After a spoken reply, speak a different command without repeating wake.
   Test silence, an exact wake phrase repeated during capture, and explicit
   "go to sleep" (which returns to wake-only mode).
3. Disable networking after sign-in and test time, date, supported local
   phone commands, and installed offline speech. Android may require the
   language model installation; online Android speech is separately opt-in.
4. With background wake and Floating AIR opted in, repeat the tests outside
   AIR while the screen is unlocked. Competing microphone use should show
   the retry status, not produce an endless settings prompt. After the mic
   is available, test a fresh wake. Verify the overlay disappears after
   sleep, sign-out or permission revocation.
5. Verify that "AIR" alone and "wake up" alone remain opt-in, and ordinary
   speech (including similar words) does not frequently trigger named wake.
   The exact KWS-tag policy tests are **not** acoustic false-positive tests.
   Record representative real-device miss/false-wake rates before changing
   sensitivity. Test owner-voice research separately; an unverified speaker
   must never execute an OwnerTest command.

No locked-screen bypass, all-day background survival guarantee, blanket
speaker verification or physical-device wake success is implied.
