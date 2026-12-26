# AIR 2.0.0: supplied package integration for owner testing

Input: air-v2.zip (SHA-256 5897b5fd39ee75722c1f4dc64fd12660c67e3eeef986e21e96b6e8022724e007).
The new package's command console, bounded conversation area, Run and Stop flow
are implemented on the existing native AIR engine. The original Android identity
(com.veylqon.air), original signer, existing deep link and authenticating API
are retained; versionCode 20000 replaces installed 1.38.0 in-place. Existing
Reborn source and local wake, neural voice, settings and supported tools remain.
The console is transient and clears on sign-out or stopping standby; it is
not a persistent memory feature.

The incoming package's accessibility service retrieved unrestricted visible
window text and sent it to a separate speculative worker, and allowed a cloud
model to click/type. That service and worker are not installed or deployed.
The original package's debug-only workflow and unencrypted token preference
are not retained. The existing signed native workflow, encrypted session,
email verification, quota-aware authenticated VEYLQON API and scoped local
device actions are used instead. No new endpoint, database, or cloud deployment
is required for this adaptation. Arbitrary UI taps, text entry in other apps
and screen upload are not supported by this build.

## Test procedure
1. Run the main workflow using build_mode=upgrade-test and
   upgrade_test_confirmed=true. Confirm the package, version and original
   signer via the workflow's checks. Do not publish the resulting APK.
2. Extract APK from the owner-only Actions artifact. Install over existing AIR
   without uninstalling. Sign in if required.
3. Arm local wake and check the command console: say "Hey AIR", ask "what time
   is it", then "open Chrome"; type "set timer for 2 minutes" and confirm or
   cancel by voice. Check displayed replies and actual Android behavior.
4. Test Stop current task while reasoning; check that follow-up remains active,
   and that Clear conversation removes the visible transcript.
5. Test cloud only if authorized; use "cloud answer [question]". Verify
   offline local commands continue with network disabled.
6. Check voice after several minutes, lock-screen protection and sign-out.
   Check that a sign-out clears the transcript. Never send live sensitive
   account data to a test worker.
7. Keep production release approval unset until physical tests and licensing
   review are complete. A rollback install needs a new versionCode above
   20000 and the original signer; older APK versions will not update in place.
