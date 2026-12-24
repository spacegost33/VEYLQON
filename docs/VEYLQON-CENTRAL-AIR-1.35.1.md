# VEYLQON central AIR candidate — Android 1.35.1

AIR is the only Android application that owns microphone/wake permissions,
the animated Crimson HALO assistant, and downloadable local model runtime.
The other products keep their own service-specific screens and authenticated
backend requests. All four products offer a foreground, package-targeted
launch of com.veylqon.air. A fixed product identifier may be displayed by
AIR as a hint; no credentials, private records or voice commands travel in
this intent. AIR authenticates the user separately. Missing AIR shows a link
to the official parent marketplace, not a spoofable custom URI fallback.

Health is still responsible for GPS recording, notifications, activity
recovery, history and deterministic training plans. Existing coach
conversation history remains viewable, renameable and deletable, but the
assistant's new conversation and optional model pack management are in AIR.
Health no longer packages the duplicate microphone service, speech
recognition or llama runtime. The old historical source and tested grammar
helpers remain in the repository because the standalone AIR shares them.
The signed Health workflow verifies the absence of the old assistant
runtime, microphone and overlay permissions. Existing model files already
downloaded in old Health installs are not silently moved or deleted.

AIR can hand a literal supported workout request to Health. Health always
shows the signed-in account and an explicit Confirm / Cancel review before
using its existing recorder. Direct deep links are untrusted, and cannot
start recording without that action. No account credentials cross apps.

Life OS keeps its reviewed day planner and Learn keeps its study/practice
and product-specific tutor UI, using the existing centralized VEYLQON
backend rather than another assistant runtime. Shop keeps its catalog and
seller functions. All preserve application IDs and original signing
configurations. AIR's current 1.35.0 Crimson HALO art supplies its new icon
and matching marketplace/service marks. No new product names are embedded.

Release candidates: AIR 13501, Learn 13501, Health 49, Life OS 8, Shop 13305;
all Android versionName 1.35.1. Root API stays 1.35.0; no DB change is required.
This patch does not add the requested later Ultron/Python agent/model rewrite.
Review the provided implementation once its source and license are available.

## Required phone acceptance before public release
- Install AIR, sign in, and configure its wake/background permissions.
- Update each product using its existing signing key; tap its AIR entry.
- Confirm AIR opens (even with other URI handlers installed). Verify safe
  missing-AIR fallback. Sign in separately with the same account in both apps.
- Request a run, walk, cycle, or hike from AIR. Cancel and confirm the matching
  Health review separately; verify actual recording, pause, resume and finish,
  GPS fixes, route recovery, and live notification metrics.
- Ensure swiping AIR from Recents retains opted-in listening only as Android
  permits. Health must not compete for microphone or start a second wake service.
- Confirm deterministic training, study practice, planning and shop functions
  work without requiring AIR installed.
- Confirm Android app icons and the web marketplace icon show Crimson HALO.
- Verify signed APKs and physical device behavior; do not publish before testing.

Superseded by the combined AIR 1.35.2 candidate when delivered. See AIR-ANDROID-CAPABILITY-REVIEW-1.35.2.md for new scope.
