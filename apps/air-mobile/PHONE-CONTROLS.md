# VEYLQON AIR — Android phone controls (1.35.0)

These controls belong to the **standalone com.veylqon.air app**, not the Health APK. They are device-local and start disabled. AIR accepts explicit, deterministic commands from a bounded human voice/text turn; model-generated replies, arbitrary intents, screen content and autonomous multi-step plans cannot trigger them. Separately consented model workflow drafts may propose validated typed fields, which only run after exact user review.

## Enable and try

In AIR, open phone-control permissions and enable only the abilities you want. For background requests you must also explicitly enable AIR's microphone foreground service, notification and floating overlay, then unlock the phone. Device/OS restrictions can prevent a background activity launch, so AIR reports a request rather than falsely claiming an alarm was installed or a media player acted.

* **Alarms/timers**: “set an alarm for 6:30 am”, “set alarm at 23:45”, “set a timer for five minutes”. AM/PM or unambiguous 24-hour time is required. With “set alarm at six”, AIR asks; reply “AM” or “PM” in the very next turn within 45 seconds. Context is cleared on another request, sleep, account change or leaving AIR. A mixed numeric timer such as “1 minute and 20 seconds” is also supported. AIR delegates to the installed Android Clock app using official alarm intents and a narrowly scoped normal SET_ALARM permission. Some OEM clock apps still show their own verification UI. No exact-alarm privilege or background timer service is required.
* **Launch apps**: “open Spotify”, “open Instagram”, “open YouTube Music”, “open WhatsApp”, “open Chrome”, “open Clock”, “open Settings”, “open VEYLQON Health”. Installed packages are allowlisted; no broad app inventory, shell execution, credential collection, or arbitrary deep links. Opening the app does not mean AIR can control all its screens.
* **Media**: “pause music”, “resume music”, “next song”, “previous track”. AIR sends an Android media button request to the active/default media session; player support and outcome vary. No broad notification listener permission is used. Named music requests use Android’s standard search-and-play intent with a literal query; choose an installed compatible player, optionally Spotify or YouTube Music. Their installed app/account controls actual playback, which AIR cannot verify. No media content is downloaded or streamed by AIR.
* **Scrolling other apps**: not available in 1.35.0. AIR has no Accessibility Service and will not control third-party app screens.
* **SMS drafts**: “text Rohan saying I'll arrive at six”, “send a message to +91 98765 43210 saying Hello”. For names, pick the exact recipient via Android Contacts; only the selected number is read, not the contact list. Review the resolved number and exact message, explicitly confirm opening the draft, then AIR opens your SMS composer. You choose whether to send by pressing Send in the messaging app; no SMS send permission, WhatsApp/Instagram DM automation or hidden sending. If the contact provider does not grant the selected URI, type the number yourself. Background messages are handed to the foreground review path, not executed directly.

English control phrases only for this local grammar; multilingual recognizer transcripts may yield unrecognized/ambiguous commands. Unsupported compound requests and unknown packages do not execute. For app launch/alarms/media the native background callback parses commands locally again, checks the grant and unlocked/visible overlay, then requests the Android operation. The primary APK is not a verified replacement for platform assistant permissions; reliable behavior must be tested on an actual phone. Android may suspend the microphone service or prevent background launches.

## Privacy and Play eligibility

This release does not declare, implement or request Android Accessibility Services. It does not read screen content or simulate gestures. The remaining actions use ordinary Android intents and media APIs. A future independently reviewed update would be necessary to add scrolling. Google Play approval and device installation are not guaranteed.

Primary references:
- [Android common intents](https://developer.android.com/guide/components/intents-common)
- [Android activity security and background launch constraints](https://developer.android.com/guide/components/activities/secure-bal)
- [Android Accessibility service](https://developer.android.com/guide/topics/ui/accessibility/service)
- [Google Play AccessibilityService API policy](https://support.google.com/googleplay/android-developer/answer/10964491)

* **Web search**: optional per-account permission. Say “open Chrome and search for [topic]” or “search the web for [topic]”. AIR requests a fixed Google search containing only the specified query, not page access or arbitrary browser control. Android opening a browser is not confirmation that the results loaded.
