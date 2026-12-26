# AIR 2.2.0 integration of owner-supplied air-upgrade-2.zip

The main package com.veylqon.air, existing key, account endpoints, original
Ember UI, local voice/wake, and local-first routing remain intact. The upgrade
uses versionCode 20002; installation over 2.0.0 is supported by the build's
signer check. Public release remains separately gated.

## New functionality
- Flashlight on/off, locally via Android CameraManager, with only the
  necessary optional camera permission and no camera image capture.
- Explicit account-scoped memory: save, view, edit, forget individual facts,
  clear all, export a user-selected text file. Voice saves and deletion require
  exact confirmation. Account data is stored in existing nx2_records under
  ai.memories; no new database table or separate provider is needed. It is
  not automatically sent to an AI model.
- Public reference research: say "research [public topic]" and confirm the
  exact query before it is sent to the existing Wikipedia reference endpoint.
  Returns limited sourced excerpts. The ordinary "search for [query]" command
  opens a browser search. No Tavily integration or API key is used.
- Separate read-only AIR administration: model configuration, cloud-request
  limits, reference-lookup state and aggregate saved memory count. A user
  must be an existing VEYLQON administrator AND explicitly allowed in
  VEYLQON_AIR_ADMIN_EMAILS (comma-separated, configured on the existing
  Worker). Ordinary accounts cannot see or call the panel. No raw logs,
  user facts or credentials are exposed. Operator edits remain in Cloudflare.
- Existing Android wake, follow-up, speech confirmations, local model option,
  approved native phone actions, calculation, cloud reasoning, code drafts,
  task console and prior account features are retained.

## Deployment
1. Push the patch on main, without creating a second repo or Worker.
2. Optional: set repository variable VEYLQON_AIR_RESEARCH_ENABLED=true
   to enable the public reference lookup during production deploy.
3. Optional: set VEYLQON_AIR_ADMIN_EMAILS on the production Worker to the
   explicitly selected existing administrator email(s); preserve all prior
   environment values. Do not grant admin scope automatically.
4. Run veylqon-production-cloudflare.yml deploy=true. No Neon migration
   is required for this patch; the existing nx2_records table is used.
5. Run veylqon-air-reborn-lab.yml build_mode=upgrade-test and
   upgrade_test_confirmed=true. Install the signed APK over AIR.
6. Test sign-in and owner-only data; remember/edit/forget/export; flashlight;
   public research exact confirmation; cloud/local routing; wake and voice
   after 3–5 minutes; follow-up; admin authorization.

## Not merged
The uploaded package included a second Worker that automatically submitted
unrestricted accessible screen text, notifications and chat history to a
cloud model, then allowed model-directed taps and text entry. That path,
raw notification capture and separate debug-signing flow are not installed.
The main build has no unrestricted accessibility or notification-listener
permission. Notification research remains separately gated. The package's
Tavily provider and writable admin configuration are not activated. The
existing quota/model controls continue to be managed by the authorized
Cloudflare operator. No external provider secrets are embedded in the APK.
