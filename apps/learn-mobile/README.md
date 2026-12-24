# VEYLQON Learn Android — 1.33.4
Package: `com.veylqon.learn`, versionCode `13304`. This is a first native Android product candidate, not a published APK.

## Product scope
- Existing VEYLQON account sign-in (email/username/phone, secure bearer session, email code verification and recovery/account links). The app does not request microphone or location.
- Learning hub, profile (optional institution/branch/semester/language), official-source course discovery, saved lessons and progress, subjects/syllabus, personal question bank, past-paper source links and manually saved questions, assignments, flashcards, paths, bookmarks, lesson notes and study analytics.
- Course links open the original HTTPS provider page or video; no copied videos, certificates, paywalled content, or unauthorized syllabus distribution. Course availability is controlled by providers. VTU and other university students can maintain their own current official syllabus and papers; the app does not ship unverified university question predictions.
- Exam priority counts exact matching question text from the user's saved papers, not forecast probabilities. MCQs use the saved answer key; written questions are self-assessed. Up to 20 questions per session. Practice summaries save idempotently to the same account. Flashcards use saved due dates, updated online.
- Linked Life OS tasks remain authoritative for assignment completion. Editing linked completion requires web/Life OS. Existing shared Learn collections and routes remain compatible.
- AIR tutor is an optional online text workflow with the existing VEYLQON provider only. Current capabilities are detected. The user explicitly confirms sending the typed question and chosen English/Kannada/Hindi language; study records are not attached. No model is bundled or promised, no other-provider fallback, no paid features. Output needs verification against trusted materials.
- No durable offline cache of study records: cold start needs backend session validation. While a signed-in connection is interrupted, last-loaded data can be viewed and MCQ/written practice continued in memory; saves require connectivity and refresh. No durable queue or silent replay; do not close the app before saving an offline practice result. On sign-out/expiry memory is cleared, and storage contains only current session credentials, not study records. Android backup disabled.

## Build safely (no EAS)
1. Apply the patch, run the existing root CI and deploy backend first (adds authenticated Learn-scoped endpoints only). No schema migration required; existing Learn records are preserved.
2. The dedicated Learn APK workflow is `.github/workflows/veylqon-learn-android.yml`; it is manually dispatched on main and uploads only a signed, verified artifact. No automatic public release.
3. Make one stable signing key for Learn if one does not already exist. Preserve the original key and credentials securely; never upload key material to Git or chat. Use the following locally on a private computer/Termux with `keytool`:
   ```sh
   umask 077
   mkdir -p "$HOME/.veylqon-signing"
   keytool -genkeypair -v -keystore "$HOME/.veylqon-signing/learn.jks" -storetype PKCS12 -alias veylqonlearn -keyalg RSA -keysize 3072 -validity 10950
   keytool -exportcert -keystore "$HOME/.veylqon-signing/learn.jks" -alias veylqonlearn | sha256sum
   ```
   Keep an encrypted backup. If a Learn signing key already exists, reuse it instead. Supply these four private GitHub Actions repository secrets using GitHub Settings or authenticated CLI, and a repository variable with the certificate SHA-256:
   - `VEYLQON_LEARN_ANDROID_KEYSTORE_BASE64` (base64 of the dedicated private keystore via stdin, e.g. `base64 -w 0 "$HOME/.veylqon-signing/learn.jks" | gh secret set VEYLQON_LEARN_ANDROID_KEYSTORE_BASE64 --repo spacegost33/VEYLQON`).
   - `VEYLQON_LEARN_ANDROID_KEYSTORE_PASSWORD`
   - `VEYLQON_LEARN_ANDROID_KEY_ALIAS` (`veylqonlearn` if freshly created)
   - `VEYLQON_LEARN_ANDROID_KEY_PASSWORD` (PKCS12 usually uses the same password as the keystore).
   - repository variable `VEYLQON_LEARN_SIGNER_SHA256`: the locally calculated 64-character certificate SHA-256 digest; do not use the keystore file digest.
4. From Termux, run `gh workflow run veylqon-learn-android.yml -R spacegost33/VEYLQON --ref main`. Verify the specific run succeeds before downloading `veylqon-learn-production-signed-apk` artifact. It contains `VEYLQON-Learn-1.33.4.apk`. No Play submission or published release is performed by this workflow.
5. Physical test: on a test account sign in, verify OTP if required, create subject and MCQ, complete a practice, retry/save once, check same data on web, confirm linked assignment task status, open one provider course, save lesson completion, test airplane-mode read-only and reconnect, confirm no requested sensitive Android permissions, sign out then sign into another account. Test readability on low-end phone and large screen. If configured, explicitly test tutor response language.
6. Publish only after actual phone test and backend readiness. When ready, the release tag is `learn-android-v1.33.4` and asset `VEYLQON-Learn-1.33.4.apk`; the combined registry recognizes this exact name and tag. Until publication the listing is development only.

## Local verification
`npm ci`, `npm test`, `npx expo export --platform android`, `npx expo prebuild --clean --no-install --platform android`. CI additionally verifies final APK signer, package/version and absence of specified sensitive permissions. Root tests include `tests/learn-mobile.test.mjs` using the real HTTP app.
