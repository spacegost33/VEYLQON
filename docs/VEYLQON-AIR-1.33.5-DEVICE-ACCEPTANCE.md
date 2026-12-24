# AIR next generation: acceptance on real Android phones
Base production: 1.33.4. Candidate standalone AIR: 1.33.5 (13305).
Do not publish merely from green source tests or a successful signed build.

## Transparent HUD / wake
- Sign into two accounts in succession. Consent to microphone and Android
  notifications, then choose Background wake and enable display-over-apps.
- In AIR settings verify "wake words ready", leave AIR, and ensure no floating
  HUD is present while sleeping. Verify the persistent microphone notification.
- Say "Hey AIR" and wait for the acknowledgment. Verify Halo appears top-center
  before command speech is accepted; try other enabled wake aliases. No hidden
  microphone outside consent, no overlay on lock, no permission bypass.
- Speak a short question and verify local response, then speak another without
  re-wake. Verify Halo waveform changes during speech when Android ASR exposes
  RMS. Say "go to sleep"; Halo must disappear, notification must remain.
- Re-wake with voice, then close HUD with ×. It must return to wake detection,
  not disable wake. Turn off with notification and check no wake or overlay.
- Revoke microphone, notification or overlay permission; lock the phone;
  disable Android animations; enter Health foreground; force stop AIR. Verify
  safe fallback/recovery, no unauthorized restart, and no ghost overlays.
- Measure wake-to-acknowledgment (20 attempts, quiet/noisy) and ASR-final to
  response. Voice aliases and OEM background reliability need physical tests.

## User control and permissions
- Enable only the required tool scope. Test positive and negative utterances,
  cancellation before action, revocation while a plan runs, account change,
  partial failure, duplicate confirmation, and reopening another app.
- External messages must leave final send to the user; supported settings open
  public Android panels only. Never simulate privileged screen taps or read
  another app's private records. Verify explicit Health recording review.
- Sign out while a file picker or plan is open; confirm stale results are
  rejected, no file or account data travels to model without separate consent.

## Model and company workflow
- Validate hosted model via private gateway on a dedicated owned inference
  machine. Evaluate English, Kannada, Hindi, mixed language and coding requests;
  distinguish real successful output and timeout. Model may be unavailable
  while all deterministic local functions continue. No arbitrary screen/shell
  access or self-installing code.
- Company feature requests use the separate owner developer tool. Review exact
  diff and digest before manually applying; run CI and sign normal Android
  artifacts. An ordinary app user or spoken phrase never grants repo authority.
- Existing public 1.33.3/1.33.4 downloads remain until this candidate passes
  physical tests and the owner explicitly authorizes publication.

## References reviewed, independent implementation
Brahma Echo (https://github.com/titechprabhasolutions/Brahma-Echo) is a Windows
assistant with companion mobile control and a custom source-available license;
do not copy or rebrand it. Android Jarvis
(https://github.com/judejulius/jarvis) demonstrates offline wake and speech
pipeline; current source is GPL-3.0-only and not incorporated. Google's
Accessibility API policy
(https://support.google.com/googleplay/android-developer/answer/10964491)
prohibits autonomous decision/execution through accessibility for general
assistants. AIR uses scoped public intents and its own service APIs instead.
