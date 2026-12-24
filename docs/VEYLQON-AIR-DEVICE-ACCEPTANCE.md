# AIR acceptance checklist — normal conversation and owner-voice

This is a real-phone test checklist for the standalone AIR app. Source tests, UI mockups, synthetic wake examples and model protocol fixtures do not establish device recognition or conversational quality. Use a signed test APK in a private account; do not publish OwnerTest as the production release.

## First-run setup and permissions
1. Install or update without losing the account; sign-in, sign-out, rejected/expired session and verification gate.
2. In setup choose in-app wake, then background wake. Verify Android displays its real microphone/notification/overlay permission prompts where required; denying a permission keeps unrelated features available.
3. Reopen the app, reboot the phone, change accounts, and revoke a permission in Android Settings. Verify account-scoped choices are restored only for that account and actual Android permissions are rechecked.
4. Silk is closed while waiting, opens on successful activation, shows listening/working/speaking states and stops on sleep. The overlay can be minimized or dismissed. Verify background wake with screen unlocked; lock-screen action restrictions are respected.

## Normal language and contextual interaction
Try these as spoken requests, not copied text. Verify the actual action and response, not just a matching phrase:
- “Hey AIR, could you start tracking my morning jog?”
- “I want to record a walk.” Open an explicit Health review; confirm the named activity before recording.
- Try speech-to-text variation “record marun.” Ask to clarify if needed; no unsupported activity is recorded.
- “Can you open Spotify for me, please?”
- “What's twelve times seven?” and “How many kilometres is three miles?”
- “Add a task called finish the assignment.” Preview first; no task before approval.
- “What tasks do I need to do?” Report only actual accessible tasks; no invented schedule.
- “Don't open Instagram.” No launch.
- “Open Spotify and send a message.” Do not execute unreviewed compound or messaging actions.
- Say a request AIR cannot understand twice. It should ask useful clarifying questions or report the actual unavailable capability, not repeat a greeting or pretend it acted.
- Ask a follow-up question without repeating the wake phrase, interrupt speech where supported, and finish with “Go to sleep.” Re-arm the wake service without an unconsented microphone mode.

Test English, Kannada and Hindi/mixed speech on the user's actual device. Record when Android speech recognition produces a different transcript, when the offline grammar does not cover an intent, when a hosted model is unavailable, and when a tool refuses a request. These are distinct failures.

## Voice profile research (OwnerTest only until validated)
1. Sign in and authenticate through Android. Opt in once before any microphone samples are used to derive a voice profile.
2. Speak several ordinary answers to AIR's enrollment questions. Confirm that quality checks ask for clearer audio when necessary and the device does not save raw enrollment audio. Cancel should discard incomplete samples.
3. Confirm the profile is only for the signed-in account on that device. Test the owner in quiet and noisy conditions, a different speaker, and a recording of the owner's voice. Never present speaker recognition as secure authentication or permit it to unlock Android.
4. Test re-enrollment and deletion. Unmatched conversation cannot silently update the profile.
5. If reliable real-speaker results are not established, keep this feature labeled experimental and do not require it for general public app operation.

## Response quality and speed
Record at least 20 wake attempts and 20 short requests per device; separate wake detection, transcript end, first spoken acknowledgment, action completion, and full answer. Compare cold/warm startup and offline/online. A local supported command should respond quickly, but a general hosted task can exceed one second. Verify an immediate honest acknowledgment, not a fake result. For complex questions, the configured model must actually produce meaningful answers and handle clarification/context. No answer quality or latency claim can be made for an unconfigured inference host.
