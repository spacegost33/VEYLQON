# Native Android host for Fitvyn Stitch screens

This host replaces the consumer Fitvyn React Native presentation with the original, bundled Stitch HTML. It does not install admin pages inside the consumer app. The renderer accepts only generated screen keys 1–118. The original native account/session, location task, workout service notification, SQLite drafts and outbox remain. No live credentials or user data are embedded in exported screens.

## Message contract

Each bundled HTML document gets `window.__FV_BOOT` injected before scripts execute. It contains `screen`, `params`, `theme`, `themePreference`, `state`, `user` (explicit safe own-user projection, never session token) and `booting`. The local rendering origin is `https://fitvyn.local/`, not the API. Script/style/font/image assets are bundled; the native host uses an inline-data-only content policy, denies remote navigation and WebView network requests, writes no browser credentials/cookies, and denies all file-system URLs. Network calls use native `request` with the existing HTTPS API origin and SecureStore token.

Request via `window.ReactNativeWebView.postMessage(JSON.stringify({id,kind,...}))`. Kinds:
- `native`: `{action,payload}`.
- `api`: `{path,method,body}`, exact method/path allowlist. No arbitrary URL or admin, login or token exchange operation. Generic shared record reads restricted to own health kinds; GPS saves use the native path. Access to shared account profile/password/session and explicit block operation is only the named endpoint.
- `navigate`: `{screen,params,replace?}`, number 1..118. Native navigation gates signed-out, unverified, onboarding and signed-in states; terms readable before authentication. Current document's native back history is bounded. Secret keys such as passwords, OTP or tokens may not be carried inside params. OTP recovery staging is in native memory only.
- `state`: `{action:'get'|'set'|'remove',payload:{key,value?}}`. Bounded safe transient UI state, cleared on logout/account change, not for credentials or private route/message content. Boot state provides the next screen's copy.

Results `window.__fitvynReceive({id,ok,data,error,status?})`. Response revision prevents a result from an older screen from being delivered to another screen. Auth credentials are kept only in SecureStore; no token returned in the bridge. API operations cannot use the old account token after identity change.

## Native actions
- `auth.session`: `{user,verified,onboarded,initialScreen,verification,booting}`.
- `auth.login`: `{identifier,password}`; `auth.register`: `{name,email,username?,phone,dob,gender?,timezone?,password,confirmPassword}`, returns session projection, not token. If Stitch has no username field, assign a random non-identifying initial handle; default gender "Prefer not to say".
- `auth.verify` `{code}`; `auth.resend`; `auth.forgot` `{email}`; `auth.stageReset` `{email,code}` stages but does not verify recovery OTP in memory; `auth.reset` `{email,code?,password,confirmPassword}` only actual server result counts as success.
- `auth.onboardingComplete` `{sport,sports,goal,level,locationConsent,reminderConsent,units,privacy}`: writes validated Fitvyn server preferences, first-time private settings, then records completion under original secure onboarding key. `auth.signout` pauses existing GPS, revokes locally stored session and retains pending/draft activity data.
- `recorder.status/start/pause/resume/finish/recover/lap`: returns genuine `{draft,points,elapsedMs,distanceKm,elevationGainMeters,pace,paceSecondsPerKm,speedKmh,splits,lapCount,running,autoPaused,gpsWeak,pendingCount}`. Start: `{sport:'Run'|'Walk'|'Cycle'|'Hike',autoPause?,sportLabel?}`. Uses the existing Android location task and foreground service. Stationary indoor and non-GPS activities use manual entry; no fake distance. Lap markers stored in native draft; activity split calculations use route telemetry, not fabricated lap results.
- `recorder.save` `{title,notes,visibility?,gearId?,mapHidden?,maskStartEndMeters?}`: no running draft can save. Writes native session to own outbox before removing draft; local response `{receipt,pendingCount}`. Receipt can indicate pending sync; server idempotence uses session id. Visibility is private by default; backend may further restrict. `recorder.sync` returns actual `{syncedCount,pendingCount}`. `recorder.discard` shows native destructive confirmation and returns true/false.
- `location.status/request` (`{background?}`), `location.current`, `location.search` `{query}` and `location.reverse` `{latitude,longitude}` use device services (geocoder may be unavailable). Location is not granted silently.
- `permissions.openSettings`, `permissions.notifications` native settings and opt-in Android runtime notification grant.
- `file.pickTrack`: GPX/TCX selected via Android document picker, text size limited to 1.5 MB, no FIT binary. Imported coordinates not verified until backend validation.
- `media.pickAvatar`, `media.pickActivityPhoto`: device picker, bounded JPEG resize, response `{base64,mimeType,dataUri}` or cancelled. Photo is not uploaded by the picker.
- `share.text` `{message}`: native Android share chooser; `share.dataExport` `{data}`: Android Storage Access Framework saves JSON to folder chosen by user, not a silently chosen path.
- `air.open`: verified onboarded account only, opens the package-targeted central AIR client without transferring credentials. Incoming workout-review links require explicit foreground confirmation and a matching live account/sport/draft; they navigate to the existing Stitch recording review screens and never execute recording automatically.
- `theme.set` `{theme:'light'|'dark'|'system'}`: uses previous Fitvyn SQLite appearance key. `navigation.back`: native stack/back.
- Missing wearables/heart-rate integrations, camera contact scanner, Google/phone OTP/paid/provider flows must report unavailable, never emulate live service success.

## Verification boundaries

The signed APK must retain `com.novax.health`, prior signer, SDK55, and original account/storage keys. Unit tests cover path/method gating, cross-product record filtering, account navigation gating, secret-safe state and escaping. A physical-device test is still required for initial render, keyboard focus, permission prompts, live GPS, background notification after screen-lock, finish/save/discard recovery, offline outbox retry and install-over existing data. No production push or deployment has occurred from this host implementation.
