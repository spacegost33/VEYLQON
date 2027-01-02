# MentorSlate (VEYLQON) — release candidate and operator checklist
Base repository: spacegost33/VEYLQON, commit `0864f0882e51e40d63e90baf3de13f3749a6ff2f`.
This is a free-learning / provider-gated commerce candidate, not an assertion of a fully launched commercial service. Payment provider selection is intentionally deferred by the owner. Do not activate payment collection, recurring debits, trainer payouts or other commercial transactions. The deployment instructions are for a future authorized rollout only; no push or deployment is requested now.

## What is included
- 112 learner, 84 trainer and 48 scoped admin Stitch source layouts, sanitized and compiled into independent responsive workspaces. The Stitch manifest records original and compiled hashes. Data areas that need live rows are rendered dynamically using the same theme and typography; this is not a claim of pixel-for-pixel visual approval for every data state.
- Android learner `com.veylqon.learn` 1.37.0 (versionCode 13700), trainer `com.veylqon.skilqon.trainers` 1.0.0 (versionCode 1), existing VEYLQON Admin `com.veylqon.admin` 1.1.0 (versionCode 2) with MentorSlate service entry. The user-approved Aperture symbol and obsidian/graphite/slate-steel/platinum palette are used across the new identities; existing API paths, application package IDs and storage schema names remain unchanged for upgrade compatibility. These are web-based portals in restricted Android WebViews; learner retains its classic native tools and AIR handoff. App bundles are not signed APKs.
- Shared VEYLQON account identity; each origin and app has its own sign-in session. The updated local VEYLQON dashboard links to `https://mentorslate.veylqon.pages.dev/`. The branch alias is staged separately so the main landing page remains unchanged.
- Learner: own goals, academic study records, courses, notes, files, written/MCQ practice and assessments, schedules, public content, verified reviews, completion certificates (not accreditation), chess legal play/practice/replay, support, notifications scoped privacy request, optional adult-account guardian acknowledgement without unlocking minor restricted services.
- Trainer: manual encrypted evidence review, course drafts, rights-reviewed JPEG/PNG covers, revision-checked text lessons, supported attachments, quizzes, assessment grading, roster and analytics, public profile updates and optional metadata-stripped public portraits subject to separate review, configurable private MP4 lessons, free coaching offers, future availability and exception blocks, participant-scoped sessions/messages/encrypted attachments/reschedules/cancellations and support.
- Admin: one explicitly bootstrapped owner, existing account sign-in plus TOTP session unlock; least-privilege content/trainer/operations/finance scopes, public content/taxonomy, course, public portrait and evidence review, trainer safety suspension, explicitly submitted support cases and redacted booking cases, staff grants and immutable audit use. Admin does not edit learners' private learning records or private booking goals.
- Explicitly selected text notes / draft lessons can be encrypted with a separate offline passphrase and edited locally; browser and Android crypto interoperate. No automatic cloud overwrite: owner, role and revision are checked at explicit sync. This is a bounded local archive, not automatic offline video/files or background multi-device sync. Remove it manually before handing the device to someone else.
- Finance commission, membership and coupon configuration remains **draft-only** pending a verified merchant. Owner-only MFA launch controls save planned/active switches for paid courses, coaching, subscriptions and trainer payouts, plus a revisioned refund policy. Everything starts off; activation fails closed until server-side provider capabilities are verified. No paid orders, payout balances, merchant receipts, refunds, settlements or subscription entitlements are fabricated. Existing finance views state the provider and policy are not active. Paid activation needs an authorized merchant integration and the business decisions below.

## Apply matching patch (Termux)
Do not reset or apply to a different base, and do not run against an unclean working tree. Keep a local backup/branch of work you need. Extract the candidate ZIP first. The commands assume its files are in ~/MentorSlate-RC; adjust that directory only if extracted elsewhere.
```sh
cd ~/NOVA-X
git status --short
git rev-parse HEAD
# Expected: 0864f0882e51e40d63e90baf3de13f3749a6ff2f
# Stop if the SHA differs or there are local changes.
cd ~/MentorSlate-RC
sha256sum -c SHA256SUMS.txt
cd ~/NOVA-X
git apply --check --binary --whitespace=nowarn ~/MentorSlate-RC/MentorSlate-RC.patch
git apply --binary --whitespace=nowarn ~/MentorSlate-RC/MentorSlate-RC.patch
npm ci --ignore-scripts
npm run build
npm test
npm run web:stage
node scripts/stage-skilqon-alias.mjs
git status --short
```
Only after verification, commit the reviewed files and push main yourself. Do not commit local keys, credentials, private DB backups, generated build folders or test archives. If main moved since base, rebase/review instead of forcing a reset. If the candidate scope is approved and all changes came from this reviewed patch, commit and push once:
```sh
git add -A
git commit -m "Implement MentorSlate learner, trainer and admin platform"
git rev-parse HEAD
git push origin main
```
A free-learning candidate should not be pushed as a paid-production release.

## Database preflight (before production Worker/Pages rollout)
Run additive migrations against the intended VEYLQON production PostgreSQL database as its **database owner**, not the restricted Hyperdrive application login. Take the normal verified database backup first; do not reset accounts.
1. Apply `worker/migrations/veylqon-skilqon.sql`. It creates MentorSlate tables/indexes and protects the single owner grant.
2. In a local copy of `worker/skilqon-access.sql`, replace `REPLACE_WITH_HYPERDRIVE_ROLE` with the existing restricted Hyperdrive login. Apply as owner. Never grant database-owner or superuser privileges to the app login.
3. Bootstrap the single existing verified account as MentorSlate owner with `worker/migrations/skilqon-admin-bootstrap.manual.sql`; replace the account ID placeholder in a private copy. Owner enrolls their own authenticator on first login. Do not use an arbitrary admin email, shared password or hard-coded seed.
4. Deploy through GitHub Actions. First run test-only CI / the production workflow with `deploy=false`. Disposable PostgreSQL verification is included; do not bypass failures. No production DB was touched by the local build.

## Secrets, providers and release prerequisites
- Store **different** random 32-byte keys as hex in production Worker secrets `VEYLQON_SKILQON_MFA_KEY`, `VEYLQON_SKILQON_EVIDENCE_KEY` and `VEYLQON_SKILQON_MESSAGE_KEY`. The last key enables AES-GCM encrypted session file attachments; with it absent text messages still work. Keep them out of chats, files, git, and logs. Keep a secure backup/rotation plan. Changing a key without migration prevents decryption of existing records. Never use test keys.
- Existing VEYLQON verified email delivery/registration configuration is required for real production sign-up. Do not enable public registration before the existing platform readiness checks.
- Live classroom is intentionally disabled until an authorized TURN relay is deployed and actually tested. Set `VEYLQON_SKILQON_LIVE_ENABLED=true` only after verifying `VEYLQON_SKILQON_TURN_URL` (turn/turns host, port optional, transport=udp or tcp) and `VEYLQON_SKILQON_TURN_SECRET` (actual relay shared secret, 32–128 characters). Relay credentials are short lived and generated server-side. Browser and Android real two-party video/microphone connectivity, permission prompts, and background/return behavior still need testing. No fake meeting URLs or synthetic attendance.
- Paid courses/coaching/membership, coupons, refunds, receipts and trainer payouts need a selected and approved merchant/settlement provider, verified sandbox and production configuration, commission/membership/pricing policy, refund/dispute policy and compliant payout process. Current implementation supports free course enrollment and free coaching only after the live provider gate; no card/bank data collection, no real payment or payout mutation endpoint.
- Minor coaching/purchases/messaging remain disabled. The private expiring one-use invitation lets a verified adult account acknowledge a learner’s user-shared invitation; the relationship is self-declared, not verified legal guardian identity, and no access to the learner's private records or new capabilities is granted. Profile evidence image review is manual, not identity guarantee or automated KYC. Optional consented public portrait is normalized to bounded PNG, metadata stripped, separately moderated and revocable; proof images are never publicly exposed. Account closure/deletion submits a withdrawable MentorSlate-only privacy review request, not automatic erasure. Full deletion/retention policy and operational workflow require review. Shared account deletion is blocked while confirmed MentorSlate bookings, submitted/published trainer courses or other learners’ course entitlements would be lost, or private video storage requires cleanup.
- Private MP4 lesson upload/playback is implemented behind an explicit private Cloudflare R2 Worker binding; text lessons remain enabled without it. Only after the operator creates or approves a **private** dedicated R2 bucket and verifies costs/availability, set GitHub repository variables `VEYLQON_SKILQON_VIDEO_BUCKET` to that actual bucket name and `VEYLQON_SKILQON_VIDEO_ENABLED` to `true`. The production workflow binds `SKILQON_MEDIA`; never enable public bucket URLs. The initial quota is 16 MiB per MP4, 256 MiB and 50 videos per trainer, 2 GiB reserved globally; users can split/compress larger lessons. Raw bounded upload, server-side MP4 structure validation, authenticated Range playback, provider-returned size/ETag verification, reviewer access audit, draft-only removal, incomplete upload recovery/cleanup, and bounded simultaneous uploads are implemented. This is not transcoding, DRM, large-video hosting, codec compatibility or automatic captioning; a real supported R2 bucket plus physical browser/Android playback and review must still be verified. Official binding/reference: https://developers.cloudflare.com/r2/api/workers/workers-api-reference/ . No bucket or provider account was created by this build.
- PDF/image/text course attachments plus opt-in encrypted booking attachments (PDF/JPEG/PNG/UTF-8 text or PGN, 1 MiB each and bounded per booking) remain supported. Session attachments are only between verified adult booking participants, not admin; original sender can withdraw the stored attachment but cannot recall a recipient's prior download. Android learner/trainer file export uses a user-selected Storage Access Framework directory, bounded and allowlisted by current screen, and official policy links open only the fixed privacy/terms pages in the device browser after user confirmation. Actual directory picker/write, browser playback, and device permission handling must be tested on a signed APK.

## Production web and Android verification
After schema/access and readiness tests pass, use `VEYLQON Production Cloudflare` with both `deploy=true` and `deploy_mentorslate_alias=true`. It deploys the Worker, main Pages artifact and the separate `mentorslate` branch alias. Verify main VEYLQON still opens; check the direct alias, sign-in, all three role entries, and API requests in browser. Do not mark the alias live until observed after deployment.
```sh
# After your reviewed commit is on main and the migration/secret setup is complete:
gh workflow run veylqon-production-cloudflare.yml --ref main -f deploy=false -f deploy_mentorslate_alias=false
# Wait for the complete dry-run job to pass before a separate authorized rollout.
# Production rollout, only if you choose to proceed:
gh workflow run veylqon-production-cloudflare.yml --ref main -f deploy=true -f deploy_mentorslate_alias=true
```
Run these signed Android workflows only after configuring the matching signing credentials:
- `veylqon-learn-android.yml`: use existing dedicated Learn keystore and certificate for updates (`VEYLQON_LEARN_ANDROID_KEYSTORE_BASE64`, `...KEYSTORE_PASSWORD`, `...KEY_ALIAS`, `...KEY_PASSWORD`, var `VEYLQON_LEARN_SIGNER_SHA256`).
- `skilqon-trainer-android.yml`: new dedicated Trainer keystore and signer (`VEYLQON_SKILQON_TRAINER_ANDROID_KEYSTORE_BASE64`, `...KEYSTORE_PASSWORD`, `...KEY_ALIAS`, `...KEY_PASSWORD`, var `VEYLQON_SKILQON_TRAINER_SIGNER_SHA256`).
- `veylqon-admin-android.yml`: existing Admin signer/credentials, preserve package identity.
Run the signed build workflows after the matching secrets/variables are configured:
```sh
gh workflow run veylqon-learn-android.yml --ref main
gh workflow run skilqon-trainer-android.yml --ref main
gh workflow run veylqon-admin-android.yml --ref main
```
Keep keys private. Never replace an already released app's signer. Workflows verify signed package name/version and Android permission policy; install the resulting APK on the real device, sign in with test accounts, verify all role flows and audio/video/attachment/secure offline recovery where enabled. Expo/Hermes exports alone are not signed APK testing.

## Test evidence and explicit limits
Current candidate: 404 passed, 4 skipped, 0 failed in the full root regression; 290 syntax checks, 244 mocked screen audit (221 initialized, 23 provider-gated), primary and alias web staging passed. A strengthened follow-up HTTP/DOM test also verified that the owner can change and persist launch plans/refund review windows while payment activation remains disabled. New commerce controls were tested on SQLite and restricted PGlite permissions. See package verification summary.
See `SKILQON-CONTROL-AUDIT.json` for all 244 screened layouts and the original control inventory. A control replaced by a dynamic renderer is not automatically considered functional; the report distinguishes navigation, attached handlers, blocked and input/unclassified controls.
- Direct backend cases on isolated SQLite exercise account isolation, MIME/bounds/rights, revision conflicts, tutor evidence privacy and staff scope, free booking and availability exceptions, scoped demo signaling, classwork, explicit support cases, privacy review, finance drafts, portrait moderation and metadata stripping, guardian acknowledgement and minor restrictions, and encrypted session attachment isolation. Private MP4 authorization/storage/range/review/deletion is tested with a disposable local filesystem adapter, not a live R2 bucket.
- Real local HTTP + original DOM-control integration runs sign-in, learner notes, trainer lesson edit/public profile submission, admin MFA approval and finance draft persistence. This is not a real Chromium visual/interactive run.
- Runtime fixture sweep checks all 244 pages for JS exceptions; provider-gated financial pages remain explicitly unavailable despite displaying readiness.
- Browser WebCrypto and native noble implementation interoperate and test encryption integrity and role binding. Real browser offline service-worker and physical Android offline UI still need verification.
- Current rebrand Expo/Hermes Android exports and native prebuild for learner, trainer and unified Admin all succeeded. Native unit suites passed 9/9, 2/2 and 3/3, respectively. Generated source manifests mark learner/trainer camera and microphone for optional class/video workflows, with location/contact/storage/overlay install permissions removed; Admin declares only internet with other listed permissions marked for removal. Final merged APK permissions still need signed-build CI checks. No Android SDK/signing credentials/physical device were available locally. Local Chromium executable was missing; approved normal installation attempt could not fetch the browser binary. The DOM and HTTP tests above are the available substitute, not pixel-level comparison. Current Worker compiled in a Wrangler dry run with a disposable Hyperdrive ID and private R2 binding specification; no real bucket or database was queried or provisioned.
- The current migration and grants were applied twice in a disposable PGlite PostgreSQL/WASM database with minimal underlying account/session tables. Restricted login could insert/read/update the free-launch policy, but policy and audit row deletion were denied. The predecessor RC09 also tested single-owner bootstrap and actual trainer/learner/MFA review routes in disposable PostgreSQL. This is not a production Hyperdrive connection or the PostgreSQL 16 CI run. Production PostgreSQL migration/grants and Worker staging run in CI, not the live production database. No commit, push, deployment or provider charge has been performed here.
