# Optional Android default assistant

Android's assistant role can be held by an app that handles ACTION_ASSIST.
VEYLQON AIR uses this entry point; it does not currently implement Android's
global VoiceInteractionService or a system RecognitionService. Setting AIR as
the default assistant is optional, never required for existing local wake word,
and does not grant microphone, overlay, accessibility or Health permission.

On supported Android 10+ phones, select AIR through the system role picker in
AIR settings. If the picker is unavailable, go to Settings → Apps → Default
apps → Digital assistant app. OEMs decide whether a corner gesture, home
gesture, button, power key or other assist affordance invokes the chosen app.
Older Android versions use default-app settings if the OEM offers them.

An unlocked assistant invocation opens the regular AIR screen, with no further
action performed automatically. Use the existing wake phrase or deliberate Silk
interaction if microphone access has been enabled. The assist entry point
accepts no transcript, action parameters, screen content, screenshots or forwarded
extras. It neither records nor opens an overlay itself. A locked device can show
only generic unlock-required text when Android honors the invocation; it does not
dismiss the keyguard, enable microphones, show private content or perform any actions.

This does not enable low-power hardware wake, background startup after force-stop
or reboot, a guaranteed lock-screen invocation, or OEM-specific assistant button
behavior. The existing user-started, visible-notification microphone foreground
service continues to provide optional background wake. Don't replace a system
speech recognition provider or request privileged hotword permissions: a complete
VoiceInteractionService needs a genuine recognition provider (AOSP metadata
requires both session and recognition services), which AIR does not yet supply.

References:
- https://developer.android.com/reference/android/app/role/RoleManager
- https://developer.android.com/reference/android/content/Intent#ACTION_ASSIST
- https://android.googlesource.com/platform/prebuilts/fullsdk/sources/+/refs/heads/androidx-xr-scenecore-release/android-35/android/service/voice/VoiceInteractionServiceInfo.java

Physical-device tests needed: eligible picker, selecting/replacing/removing AIR,
OEM assist gesture/button, unlocked opens regular UI, locked generic text only,
no auto-execution via external ACTION_ASSIST, existing wake service and scope
permissions unchanged.
