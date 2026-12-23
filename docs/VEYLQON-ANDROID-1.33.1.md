# VEYLQON Android 1.33.1 — hands-free conversation candidate
API/server remains 1.33.0. Preserve both package IDs and release signing secrets.
Android version codes Health 45 and AIR 13301. No database/Pages/Worker migrations.
Health wake already tested by Hemanth on 1.33.0; multi-turn changes require new device testing.

## What changed
- Health-only AIR: wake, acknowledgment, one bounded question, response, then automatic follow-up capture AFTER speech finishes. 15 seconds of silence, eight replies, a two-minute session limit, explicit sleep phrase, minimize, background, permission revocation or errors end follow-up and rearm keyword-only wake where eligible. One-time microphone permission remains one turn. No cross-app review or typed command automatically grants extended listening.
- Standalone AIR: up to six recognized questions / 90 seconds with 12-second speech bound; follow-ups begin after the reply ends. Background follow-up requires the running user-enabled service, unlocked device and visible overlay. No privileged actions on lock screen, no change to existing scoped phone, review or message permissions. Sleep returns to keyword-only listening; notification off revokes the wake session.
- Both: 50ms wake audio chunks and an optional experimental enhanced sensitivity (.20 vs the standard .25). Default unchanged. Synthetic wake evaluation: at standard .25, 16/20 expected wakes recognized with 0/28 false triggers; at .20, 20/20 recognized with 0/28 false triggers. Single synthetic English voice, two speeds, quiet/noise, not a real-world accuracy claim. Enabling may increase accidental wakes; disable if that happens. This does not verify speaker identity.
- “AIR wake up” is a named wake phrase. Optional short aliases “AIR” and “wake up” require a fresh explicit opt-in. AIR wake up and wake up worked in the small synthetic trials, but bare AIR failed four isolated ordinary-voice trials and also produced false wakes in nearby/common speech when boosted. Do not claim reliable single-word activation. Test the owner's actual phone and voice.
- Standalone AIR may be selected via Android's supported ACTION_ASSIST default assistant role. OEM affordances vary; the role does not imply privileged hardware hotword listening. Locked invocation displays only a generic unlock message. Ordinary background wake remains an explicitly enabled microphone foreground service.
- Experimental owner-only voice filter now has a real separate Android owner-test build, device-credential enrollment, account-scoped encrypted local profiles, pinned model ZIP import, and a same-PCM speaker/ASR gate. The standard APK does not enable this research config. In owner-required mode unavailable, unclear and mismatched audio never returns command text, and no unverified system recognizer fallback is allowed. Short wake words only open a neutral listening cue; the subsequent spoken command must be verified. Replays can fool voice matching, so no security/authentication or reliable instant-response guarantee. Prototype models and thresholds require per-device/owner testing; no public redistribution. See OWNER-VOICE-PROTOTYPE.md, AIR-OWNER-VOICE-DESIGN.md. No device unlock or privileged lock-screen actions.
- No Play Protect change. The existing optional Accessibility Service remains transparent and consented. Appeal or approved distribution is still required; do not disable Play Protect.

## Build
Apply the verified source patch on main with a clean working tree at the exact base.
Build in GitHub Actions from main after passing CI:
```bash
gh workflow run nova-health-android.yml --repo spacegost33/VEYLQON --ref main -f air_wake=true
gh workflow run veylqon-air-android.yml --repo spacegost33/VEYLQON --ref main
```
Expect signed assets VEYLQON-Health-1.33.1.apk and VEYLQON-AIR-1.33.1.apk.

For explicit private owner research builds ONLY:

    gh workflow run nova-health-android.yml --repo spacegost33/VEYLQON --ref main -f air_wake=true -f air_owner_experimental=true
    gh workflow run veylqon-air-android.yml --repo spacegost33/VEYLQON --ref main -f air_owner_experimental=true

The owner builds are distinctly named OwnerTest APKs / owner-experimental artifacts; never publish as ordinary release. Build the user-selected research pack locally from official public sources using scripts/prepare-air-owner-research-pack.sh; pin checking and explicit import required, ~133 MB and more extraction storage. Then sign in, open Owner voice settings, import the pack, confirm Android device credentials, record each of three sample phrases explicitly, and enable required voice mode via credentials. Use full sentences (3s actual speech minimum) and test owner and non-owner with their consent. The owner's sample or template never leaves the app. No replay/liveness guarantee; CPU Whisper was ~7–8s after 6s demo clips on Linux, slower phones may take longer or time out. No need to restart the web backend just for this Android conversation update. If pursuing the Play Protect appeal, submit the exact APK that is intended for public release.

## Physical tests before release
1. Open Health, enable in-app wake, wait for keyword-ready state; say “Hey AIR”, question (time), wait for reply, then ask a second question WITHOUT saying the wake phrase. Say “Go to sleep”, wait for ready state; repeat the short “Hey AIR” phrase five times at normal pace. Do not tap except permission entry. Repeat once with optional enhancement; report false triggers as well as misses.
2. Wait through idle and speak a new wake phrase; check no response can re-open the mic during its own TTS. Minimize, lock, background, sign out, revoke permissions; ensure Health stops capture appropriately.
3. Record workout, background while recording, verify notification distance/pace/time and recovery. Second app must not compete with Health.
4. Standalone: after Play Protect resolution, test same repeated follow-up in-app and outside on unlocked screen with overlay enabled. Test sleep, idle, lock, microphone contention, messages with explicit confirmation; on locked device no sensitive action or private results. In the separate owner test build, verify mismatched voice refuses before any command, re-enrollment and account switch isolate profiles, model deletion causes fail-closed, replay can match and must not authorize sensitive actions; consult owner voice design before claiming owner-only use.
