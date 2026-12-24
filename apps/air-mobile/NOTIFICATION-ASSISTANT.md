# AIR notification assistant: optional reviewed distribution only

The standard VEYLQON AIR APK **does not** contain a notification listener
service, native notification implementation or native notification bridge.
Its Settings → Notifications screen explains why notification access is
unavailable. The standard app still captures an explicit private notification
reply command locally so it cannot accidentally be sent to an online model.

An experimental notification-enabled build requires both native prebuild
environment variables `AIR_WAKE_ENABLED=1` and
`AIR_NOTIFICATION_ACCESS_ENABLED=1`. This is a distinct NotificationTest
candidate, **not** a public marketplace/sideload release. Keep the ordinary
workflow default false; distinguish its APK/artifact name and never publish
it through the standard APK catalog. Do not combine with OwnerTest unless
explicitly reviewed. Use only a properly approved distribution/testing route.
It requires a Google Play review/testing plan and device testing before release.

Google Play Protect enhanced fraud protection in India and other countries
may block internet-sideloaded apps that declare sensitive Android permissions,
including notification listener binding; default-off app settings cannot
remove this installation-time risk. Do not bypass or disable protection.
[Google security announcement](https://security.googleblog.com/2024/02/piloting-new-ways-to-protect-Android-users-from-financial-fraud.html).
[Notification listener API](https://developer.android.com/reference/android/service/notification/NotificationListenerService).
[RemoteInput API](https://developer.android.com/reference/android/app/RemoteInput).

### What it does

- Requires signed-in AIR account, unlocked interactive phone, separate Android
  Notification access grant, and explicit per-account/per-app toggles. Supported
  apps only: WhatsApp, WhatsApp Business, Telegram, Instagram (standard package
  IDs). All toggles default off. Never read notification bodies or open arbitrary
  screens. Nothing is uploaded, logged, or persisted apart from boolean consent.
- A second opt-in allows generic **app-name-only** notification announcements
  from AIR's already-running idle wake service and installed local TTS. No
  sender, message, code, or body is spoken. It skips secret/ongoing/group-summary
  notifications, non-message categories, quiet/low-importance, locked phone,
  silent/DND, active conversation, health microphone, duplicates and bursts.
  It pauses/releases keyword detection before speech then re-arms the existing
  service. No new background service or mic start is triggered by a notification.
- In Settings → Notifications, list current eligible direct-reply notifications
  only by manually tapping Find. On supported Android 9+ messaging app versions,
  a single app-owned, semantic Reply action with exactly one free-form RemoteInput
  may be returned. The screen shows the OS notification title and app. This is
  not a verified contact identity: check that conversation manually.
- Say “reply to my WhatsApp notification saying I will call later” or
  “reply professionally saying I will be late.” AIR opens a local draft screen
  and **does not select a conversation or send**. A modest optional local formal
  greeting/closing is editable; no invented facts or online style rewriting.
- Review exact text and conversation via native Android dialog and press Send
  reply. Only the current unexpired one-use notification/action is submitted;
  revocation, locking, leaving AIR, account change, notification change or
  expired 90-second ticket prevents submission. Android accepting PendingIntent
  is not proof of actual message delivery; check messaging app. No retries,
  contact enumeration, SMS access, bank/OTP reading, model tool, or arbitrary
  AccessibilityService. A notification without qualifying direct Reply needs
  manual response inside the messaging app.

### Build verification

In a clean Expo prebuild with standard environment, the generated manifest must
have no `AirNotificationListener`, `android.permission.BIND_NOTIFICATION_LISTENER_SERVICE`
or `android.service.notification.NotificationListenerService`, and
MainApplication must not register `AirNotificationsPackage()`. Native files
`AirNotifications.kt` and `AirNotificationPolicy.kt` are not copied; a no-op
`AirNotificationStub.kt` is used instead. The notification-enabled build declares
only a non-exported `.AirNotificationListener` protected by
`android.permission.BIND_NOTIFICATION_LISTENER_SERVICE` with the official service
intent filter; that binding permission is a service declaration, not a general
app uses-permission. Its package is registered exactly once. No Accessibility
service, query-all-packages, SMS or contact permission is added by this feature.

Require actual signed APK verification, device/manual install access checks,
notification grant/revocation, package allowlist, lock/DND/ringer and
background/idle/conflict tests before release. For a reply, check current,
changed, deleted and expired notifications, app/recipient titles, cancellation,
background/lock/account switch and one use; verify the actual messaging app
delivery. Android manufacturer, Play Protect, work profile, low-RAM devices
and messaging app versions may prevent this feature; do not claim universal
coverage. This is a tested source implementation, not physical-device approval.
