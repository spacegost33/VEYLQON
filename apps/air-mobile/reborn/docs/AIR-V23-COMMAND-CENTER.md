# AIR 2.3 Command Center — main-app integration

Reference: Daulat Hussain, Build Your Own JARVIS AI, 82:32 video
https://www.youtube.com/watch?v=YCkVtEoWYU8. The public complete transcript was
reviewed, including the demonstrations, setup and deployment. The creator sells
the final web code. This implementation is original Android and VEYLQON code,
not a copy of the paid software. The video stream did not render reliably in
the remote browser; visual navigation follows the described dashboard features
with AIR's independent design, not pixel-perfect reproduction.

## Coverage of reference features
- Overview: workflow/run counts, recent state chart and network graph.
- Network: genuine paginated Composio app catalog (provider documents 1,500+
  toolkits), real connection states, search and hosted authorization links.
  Disconnect verifies that the connection belongs to the current account.
- Talk: existing offline wake and independent male neural voice, optional
  direct voice session, in-app text commands independent of microphone,
  reviewed voice-created workflows and execution. Saved chats can be exported
  through the private AIR file workspace (explicit save).
- Builder: native visual nodes, long-press drag reorder and arrows, edit,
  save, delete, named templates, model-generated goal-to-plan draft. Up to
  eight steps. Public research, cloud summary, file, Livtide task, approved
  connector action, image generation and public web search.
- Actions: actual internal tasks/files, confirmed provider actions using
  exact account ID/tool/input/version, result logs, per-action approval hash.
  Never sends credentials, screens or notifications to a model. No automatic
  retry of uncertain side effects. The workflow can refer to previous node
  outputs using {{previous}} or {{output:1}} in reviewed content fields.
- Schedules: one-shot or recurring (minimum 60 minutes) via existing Worker
  cron; user confirms time and plan; external actions and cloud summaries
  pause for exact review. Stop/cancel remaining unexecuted actions.
- Files: owner-only uploaded text/CSV/Markdown (64 KB), PNG/JPEG (1 MB),
  preview and export through Android document picker, explicit delete. Native
  text/CSV artifacts and owner-approved text-to-image optional model generation.
- Activity: persistent workflow run details, true completed/failed/waiting
  status, source/results inspection and cancellation. Completed operations
  remain recorded. Background results appear in Activity; external push
  notification delivery is not enabled by this patch.
- Settings: light/dark workspace, original AIR voice and wake settings,
  account and scoped read-only AIR administration retained.

## Prerequisites and honest boundaries

Core workflow/task/file features use existing authenticated VEYLQON and Neon.
Run the three-table additive SQL migration before deploying; it grants only
DML on those tables to the verified existing production Hyperdrive runtime
role, never creates credentials or replaces existing records.

Connected services are not automatically connected. The public tutorial uses
a connected-app provider concept; Composio offers this functionality through
its supported API, see https://docs.composio.dev/reference. Configure a scoped
Composio project API key as a SECRET on the existing production Worker named
VEYLQON_AIR_COMPOSIO_API_KEY. A user must explicitly approve each app's hosted
OAuth consent. No tokens or provider credentials in APK/model prompts. Provider
availability, auth configs, provider billing, user consent, and tool support
differ by app. Catalog discovery is broad; execution is deliberately reviewed
and restricted to supported tool slugs (see air-connectors.js). AIR cannot
claim 1,500 fully tested actions. Existing approved tools include Gmail draft/send,
Calendar, Google Drive, Docs, Sheets, Instagram Business/Creator, Notion, Slack
and GitHub, subject to provider availability and account permissions.
Additional reviewed tool slugs can be configured in VEYLQON_AIR_CONNECTOR_TOOLS;
sensitive financial, destructive and security tools are rejected, and no
arbitrary provider proxy or shell is exposed. Instagram personal accounts are
not supported by the provider. The demo's direct upload/generate/post sequence
requires authorized media hosting and verified provider-specific upload tools;
this build supports private image uploads, generated image output, and
reviewed publish-tool arguments, not automatic publication of private files.

Optional general web search: configure VEYLQON_AIR_BRAVE_SEARCH_KEY as a
Worker secret for Brave Search (public queries, reviewed snippets with source
links, https://api-dashboard.search.brave.com/documentation/services/web-search).
Wikipedia reference lookup remains available through the existing enabled
feature. General automated browser control on arbitrary authenticated websites
is not shipped; no Browserbase account is required.

Optional image generation: set explicit GitHub repo variable
VEYLQON_AIR_IMAGE_ENABLED=true, after reviewing the Workers AI usage/billing.
AIR invokes @cf/black-forest-labs/flux-1-schnell through the existing authenticated
Cloudflare API and uses the managed quota. Text-to-image only; image-to-image
reference editing and third-party media hosting are not activated. See
https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/.

No exact-copy fictional voice, no unrestricted accessibility or notification
capture, no third-party source code copied, no live provider credential test
without owner authorization. Voice/text uses local turn-based speech and
streaming cloud responses where already supported; not a new full-duplex
OpenAI realtime audio transport. Public distribution still requires physical
validation and current licenses/terms, OAuth and provider compliance review.

## Deployment
1. In Neon production database SQL Editor (veylqon_production), run
   AIR-2.3-Neon.sql included in the supplied ZIP. Review table names and existing
   role "veylqon_production_worker". This is additive and grants DML only.
2. Apply patch to main based on 311028d30544e72c9bcb1ada11ce9aee2b56d6eb.
   Set VEYLQON_AIR_WORKFLOW_JOBS_ENABLED=true in GitHub variables to enable
   scheduled execution; leave image provider opt-in off until authorized.
3. Dispatch existing production Cloudflare workflow and the original signed
   AIR upgrade-test workflow. VersionCode 20300, versionName 2.3.0; same
   com.veylqon.air and original signing key. No new Android app or domain.
4. Configure Composio and optional Brave API secrets on the production Worker
   through authorized operator dashboard, not in chat or GitHub code.
5. Install over existing AIR (do not uninstall). Do not publish the test APK.

## Device verification
- Sign in, check Command Center default, switch light/dark, return to Talk.
- Type a calculation before arming microphone, start voice, then say
  "create a workflow to research artificial intelligence and save a report".
  Enable cloud and confirm exact goal. Open Workflows → review voice draft.
- Open template, change/reorder/save nodes, run, inspect actual task/file.
- Schedule a one-shot run for the next few minutes; close AIR and review
  Activity after server scheduler has processed it. Test cancel and stale
  action handling.
- Import a text file and a small image; preview/export/delete.
- Connect an authorized test Gmail/Calendar account via Network; review a
  draft-only action with precise account, tool, args and approval. Verify
  actual provider result; if provider is not configured do not fake success.
- Test research, quota failure and optional image generation only after
  operator approval. Test wake and consistent male voice after 3–5 minutes.
- Test all account isolation, sign-out and original signature compatibility.
