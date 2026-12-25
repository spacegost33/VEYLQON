# AIR 1.37.0 — Crimson command interface and private research build

**This is a test candidate, not an approved public release.** The Android package
is unchanged (com.veylqon.air), version code 13700. The existing signing key
remains required. The other Android apps and backend are unchanged.

## Build variants
- Standard: no neural voice weights or experimental owner speaker model.
- Voice-only private audition: `air_neural_voice=true`.
- Owner-only research: `air_owner_experimental=true`.
- Combined private command research: both flags true; artifact
  `veylqon-air-command-mode-research-signed-apk`.
- Notification research remains separate. Neither research flag bypasses Android
  permissions or store policy. Do not publish research builds.

## Setup and physical acceptance
1. Install the signed APK over the existing AIR app, sign in, and open Voice.
2. Preview the single voice. Look at its actual readiness/fallback status;
   if speech still fails, note the time, device, Android version and logcat crash
   trace if available. Verify that the app remains open and can speak a second
   preview. Test both online and airplane mode.
3. In the combined private build, prepare the exact pinned local owner model
   research ZIP using `scripts/prepare-air-owner-research-pack.sh`. The script
   downloads public model assets and verifies all SHA-256 values. Import via Voice
   settings; no voice sample is transmitted. The approximately 133 MB bundle is
   not included in the APK. Model redistribution and calibration remain pending.
4. Learn your voice using prompted initial commands after one explicit informed
   enrollment and device credential. AIR saves only an encrypted numerical
   template after independent test and confirmation. No commands execute during
   practice; no permanent recordings, background learning, or silent trust of a
   first speaker. This is experimental speaker matching, not secure biometric
   authentication; replay or synthetic audio may pass.
5. Enter Command Mode with your own device credential. Choose individual Android
   capabilities (alarms/timers, app launch, media, volume, web/Maps handoff, message
   drafts, device status) and separate VEYLQON service permissions. A command may
   be rejected if the profile fails to match, mode is off, account changes,
   permission is missing, Android is locked or the app cannot perform the action.
   Existing platform confirmations and SMS composer review are preserved.
6. Test wake in app, background, while using another app and after removing the
   app from Recents. Say Hey AIR, Hello AIR, Hi AIR, or Wake up AIR, wait for
   acknowledgment, then issue a command. Test a follow-up and go to sleep.
   Short aliases and enhanced sensitivity are optional and may false-trigger.
7. Check an owner phrase, another person's phrase, and a deliberately ambiguous
   command. A rejected command must not reach the action planner or device API.
   Check that leaving Command Mode prevents a spoken device action.
8. Compare time to wake acknowledgment, recognition, and reply; confirm the
   voice stays usable on low memory and idle/restart. Physical timing, sound,
   owner false acceptance/rejection and OEM background behavior need real-device
   measurements. Android force stop and some OEM restrictions cannot be bypassed.
9. AIR can perform only the scoped supported actions, not arbitrary screen
   reading, autonomous third-party scrolling, arbitrary app UI manipulation,
   lock-screen bypass, or unreviewed messaging. Model output never gets direct
   Android authority. Cloud reasoning remains an optional configured service.
