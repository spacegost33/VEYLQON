# VEYLQON AIR 1.34.1 — phone action improvements
Base main: f271eaac7cfd6198bd369210620ef501b57ace43. Standalone Android
package com.veylqon.air, versionCode 13401, versionName 1.34.1. Server 1.34.1;
other apps remain unchanged. No database migration, new Android permission,
credential, or production model activation.

## Local commands to test in AIR and on an unlocked device outside AIR
Enable only the corresponding AIR permission; opt into background listening
and the visible HALO overlay for background commands.

* “Set alarm for 6:30 AM”, “wake me up at six thirty in the morning”.
  Check the alarm in your actual Clock app. AIR reports the requested
  handoff, not verified alarm creation.
* “Set alarm at six” followed by “PM” in the next turn within 45 seconds.
  Changing topic, sleeping, leaving AIR or changing accounts clears the
  pending clarification. It never guesses the date or AM/PM.
* “Set a timer for 1 minute and 20 seconds”, “timer for 1 hour 30 minutes”.
* “Play the song [title] on Spotify”, “open Spotify and play song [title]”,
  “put on the track [title] in YouTube Music”, “play song [title]”. A single
  Android MEDIA_PLAY_FROM_SEARCH intent is delivered to a compatible music
  app. The optional named player is allowlisted; no arbitrary URLs/packages,
  library scanning or playback performed by AIR. Actual player support and
  subscription availability vary; if the player rejects the intent, AIR
  reports that failure. No automatic fallback to a different player.
* “Pause music”, “next song”, “previous track” still request the active
  player's media buttons. Actual playback is handled by the user's player.

## Model-directed actions
If online model answers and AIR Agent are enabled, a narrow otherwise
unhandled explicit action can offer a model workflow draft without having
to say “plan a workflow”. First approve sending the exact goal. Then verify
and approve each suggested step. Model data are validated by the same
finite local/server protocol; named song search is an allowed final
handoff, not executable model text. No model history, private files,
device status, screen data or credentials are attached to draft requests.
A rejected suggestion never triggers an action. Unsupported actions
must be clarified rather than falsely reported as done.

This is not human-level universal Android control. AIR cannot scroll
arbitrary third-party screens, read other apps' screens, issue arbitrary
taps, or control Instagram reels. The production build intentionally has
no Accessibility Service; Google Play restricts agent-driven accessibility
automation. Do not disable Play Protect. Supported integrations are required
per app. Android AppFunctions also requires eligible agents and apps
exposing functions. For a direct Spotify integration beyond Android's
standard intent a separately authorized Spotify developer application,
account consent and supported SDK/API are required.

Official references:
- https://developer.android.com/guide/components/intents-common.html
- https://support.google.com/googleplay/android-developer/answer/10964491
- https://developer.android.com/ai/appfunctions
- https://developer.spotify.com/documentation/android

## Testing and delivery
Source, JS entry-point, finite grammar and Android-native compilation tests
do not establish physical microphone, background launch, alarm or player
behavior. Signed APK requires GitHub Actions and testing on a phone. Online
model must also be configured and tested live separately. Do not publish
the APK until these device results have been checked. Do not change
Health/Life OS/Learn/Shop app package names or signing keys.
