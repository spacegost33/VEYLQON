# AIR 2.4 — consolidated Android upgrade candidate
This is an additive, original VEYLQON implementation of the requested AI agent
reference, using the existing AIR package, production server and user accounts.
No new permanent app, branch, domain or model subscription is required for the
core experience. Version 2.4.0 / 20400 uses the verified original signer in CI.

## What is included
- Offline wake, English male neural voice, text console and turn-based voice
  session. Interrupt immediately using the voice session control or stop while
  the engine is listening; no forced female/system voice fallback. A cached,
  verified, unexpired session can enter local mode when disconnected.
- Native Command Center, app graph, workflow node builder, schedules, run
  activity, editable model-generated plans, file workspace and saved chats.
  Typed execution supports named workflows, memory, research and Livtide tasks
  without microphone permission. External workflow nodes pause for exact review.
- Connected apps through optional Composio (catalog, individual authorization,
  scoped reviewed tool execution). Per-user connections; credentials remain
  server-side. No unreviewed sends, arbitrary tool proxy or shell access.
- Public Wikipedia/Brave search, optional **public page reader** through
  Cloudflare Browser Run, and private file-based summaries. Only operator-vetted
  public HTTPS hosts; no login forms, cookies, private networks, bulk crawling,
  bypassing website restrictions or autonomous authenticated browser clicking.
- Optional text-to-image (FLUX Schnell) and image-to-image (FLUX.2 Klein 4B).
  Select an owned reference image in the workflow builder; the exact source
  name, immutable digest and prompt are bound to approval. Output is a new
  private file, not a public posting.
- Existing VEYLQON login/signup, show password, local phone control and reviewed
  code draft/execution retained. Native Android system restrictions still apply.

## Deploy once (one final cumulative patch)
Existing Neon production database: apply the bundled AIR-2.4-Neon.sql first.
It adds only three existing-compatible workflow tables/indexes plus DML grants
to the current runtime role. If AIR 2.3's SQL was already applied, it is idempotent.
Then apply cumulative patch on 311028d30544e72c9bcb1ada11ce9aee2b56d6eb,
make one commit, push main, enable the workflow job flag and run existing
Cloudflare and upgrade-test workflows. No intermediate commits need pushing.

### Optional integration settings
- Composio project key (scoped): Cloudflare Worker secret
  VEYLQON_AIR_COMPOSIO_API_KEY. Each user must separately consent to each app.
- Brave search key: Worker secret VEYLQON_AIR_BRAVE_SEARCH_KEY.
- Browser Run: separate scoped token with Browser Run Edit permission, Worker
  secret VEYLQON_AIR_BROWSER_TOKEN. Default exact public hosts are example.com,
  developers.cloudflare.com, en.wikipedia.org; operator may set
  VEYLQON_AIR_BROWSER_HOSTS to a comma-separated reviewed public host allowlist.
  Do not add authenticated or private hosts. Review provider usage/billing.
  API: https://developers.cloudflare.com/browser-run/quick-actions/markdown-endpoint/
- Text-to-image: GitHub variable VEYLQON_AIR_IMAGE_ENABLED=true, only after
  approval. Reference editing: VEYLQON_AIR_IMAGE_EDIT_ENABLED=true, only after
  reviewing model costs and terms. Uses existing CF inference account and token.
  API: https://developers.cloudflare.com/workers-ai/models/flux-2-klein-4b/
- Leave optional provider secrets/features disabled until the operator has
  authorized the integration. Never expose keys in APK or GitHub source.

## Acceptance checklist (physical device)
1. Install the signed upgrade-test APK over AIR 2.2/2.3. Keep existing package
   and signer. Sign in; verify Command Center UI and light/dark; open Talk.
2. Turn off network, reopen AIR with unexpired cached session; say AIR, time,
   set timer, and interrupt a long reply. Verify standby, male voice, no instant
   sleep; turn network on. Android/OEM microphone policies still apply.
3. Ask for a revision note on context-free grammars, enable authorized cloud
   planning, review plan, save, run, approve exact summaries and open file.
   Try typed list workflows and a named run with microphone off.
4. Save a conversation, open Chats, preview/export/delete a synthetic transcript.
   Verify files/activity searches, reorder workflow nodes and cancel safely.
5. Schedule one internal task one-shot in a few minutes, close app, check run
   and resulting record. No completion push notification is promised.
6. Use a separate test account and synthetic data for connector authorization;
   verify real draft creation, no automatic sends. Test optional public browser
   and image editing only with authorized keys and billing.
7. Verify two-account isolation, documented model licenses and device voice
   timing before public distribution.

## Honest boundaries
Source and focused tests do not prove a handset works or live provider actions
succeed. This is not a pixel-identical copy of the paid tutorial software.
The private build does not implement unrestricted screen automation or live
full-duplex audio (voice is turn-based with interrupt). Public web reading
does not perform browser form submissions. External publish and media hosting
remain separately reviewed and provider-dependent. No public release should be
created until device testing, license/model review and provider validation.
