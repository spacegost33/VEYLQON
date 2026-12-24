# VEYLQON AIR 1.34.0 candidate

Base: main commit 947dd7bead1b7c81a1df39bb3883b2febe206f9e
AIR package: com.veylqon.air / versionCode 13400 / versionName 1.34.0.
Existing Life OS, Health, Shop and Learn remain 1.33.4. No database migration.

## What changed

- Halo remains hidden when asleep; explicit wake opens the visible assistant.
  An empty Android recognition slice no longer immediately ends a session:
  up to four more bounded listening slices may occur before the original
  inactivity deadline. Sleep, permission loss, lock, overlay loss and
  microphone takeover still terminate or re-arm. This is a source-level
  reliability improvement, not measured physical wake accuracy.
- Local context: arithmetic follow-up within the same account/session,
  percentage, temperature, date, read-only battery/media volume with a
  separate default-off scope, and additional natural-language timer phrases.
  Existing reviewed workflows, code/document drafts, messaging composers,
  Health and Life OS remain subject to existing consent.
- Explicit public reference lookup via Wikipedia: review the exact query
  before sending, receive up to three source-linked excerpts, no automatic
  model upload or action. Operator feature flag is off until enabled.
- Optional Cloudflare Workers AI server connection; separate everyday and
  advanced model selected by deployment operator, bounded request budget,
  no third-party model credentials in Android, no provider-side tools,
  existing typed review and execution boundaries retained. Disabled until
  configured.
- From-scratch VEYLQON AI research pipeline: real random-init model,
  tokenizer, synthetic licensed seed corpus, checksummed artifacts and
  held-out evaluation. The tiny model is not a production assistant.
- Separate GPU fine-tune candidate recipe and private artifact/version
  architecture. No GPU training, new Cloudflare bucket, or production
  model switch was performed.

## Before a public release

1. Run main CI and review tests. Deploy Worker/Pages after CI passes and
   verify live /ready is 1.34.0. No migration or database reset needed.
2. Build the production AIR APK with `air_owner_experimental=false`.
   Verify signed package identity and signer continuity. Do not publish yet.
3. On an existing supported handset, install as an update (do not uninstall
   or lose app data). Sign in; check each permission separately.
4. Try voice wake on supported mode, watch Halo appear only when active.
   Wait 20 seconds before speaking; verify the fresh listening window.
   Speak multiple questions; verify “go to sleep” closes the overlay
   and next wake re-arms. Test mic permission revoked, locked screen,
   background with overlay enabled, and Health microphone takeover.
5. Test “what is 25 percent of 240?”, then “double that”; confirm 60/120.
   Test “check battery” before and after allowing Read phone status;
   compare to Android actual value. Test “set a five-minute timer”.
6. After operator setup in docs/VEYLQON-AIR-CLOUD-MODEL.md, test one short
   online reply, reviewed workflow, code draft and permitted Wikipedia
   lookup in real network conditions. Verify error/offline fallback,
   account boundaries, consent and costs. Test cancel and stale account.
7. Do not claim biological owner authentication: owner-voice research
   APK is experimental and separate; replay resistance and real phone
   mismatch accuracy are not established. Public AIR uses existing
   signed-in, unlocked, permission-controlled paths, not voice unlock.
8. Verify device performance and installation on at least a low-end/older
   handset and a current Android handset. Review Play requirements.
   Do not disable Play Protect or circumvent Android restrictions.

No automatic source changes, secret disclosure, unreviewed message sends,
arbitrary device gestures, unrestricted screen reading or root/shell
execution are introduced. Public AIR is not a full ChatGPT-equivalent agent.
