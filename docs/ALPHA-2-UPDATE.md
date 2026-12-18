# NOVA-X Alpha.2 — Super-app and account refinement

Date: 2026-12-08. Base: existing `spacegost33/nova-x-ecosystem` main commit `a4c60aa2b4d372cbd750d17de38ed1f1c6692754` (core source blob hashes compared with the previous full ZIP). No GitHub write operation or production database access was performed.

## Install over the existing repository

This ZIP contains a complete source tree, not a new application or a new Git repository. Back up the Neon database (a separate branch/snapshot if available), and make sure the existing Git repository is clean and current. Copy the **contents** of the extracted `NOVA-X` directory into the existing clone, without replacing `.git` or `.env` or deleting existing files. Review the diff. Commit and push to `main`. Keep the original service, database and environment configuration. Do not use `git init` or create a second repo.

Example in Windows PowerShell, after cloning or opening your existing repository and adjusting the extraction path:

```powershell
git status
git pull --ff-only origin main
$source = 'C:\Users\YOUR_NAME\Downloads\NOVA-X-Alpha-2\NOVA-X'
robocopy $source . /E /XD .git node_modules /XF .env
# Robocopy exit codes 0–7 are normal; 8 or higher indicate a failure.
git status
git diff --stat
git add .
git commit -m "feat: unified super-app navigation, 3D identity and account refinement"
git push origin main
```

Do not run `git add .` if unexpected files or secret files appear in the status. GitHub Actions will run build and SQLite/PostgreSQL CI; inspect the results and Render logs. Render auto-deploy may be enabled; otherwise use Manual Deploy > Deploy latest commit. The existing build command `npm install && npm run build`, start command `npm start` and health endpoint `/health` are unchanged. Expected healthy deployed response: `{"status":"ok","database":"postgres","version":"1.0.0-alpha.2"}`.

## Changes included

- Immersive CSS 3D landing/authentication screens, layered orbital geometry and motion effects. Interior uses lower-intensity 3D cards, unified purple accent, dark/light/system theme, Oxanium + Inter.
- Revised original Orbit SVG removes only its white four-point star. Regenerated 180, 192, 512 and maskable PNGs and bumped service worker cache identifier. Product icons reuse the approved SVG artwork from the design preview.
- Home is Life OS Command Hub with actual record counts, Life OS tool cards, customizable service shortcuts, schedule and recent actions. Services and Activity are top-level screens, Account is accessible by avatar; desktop uses header nav and mobile uses bottom nav only for the main screens. Dedicated service screens use a back arrow; no permanent sidebar or product dropdown. Money groups Finance + Pay; Connect groups Connect + Meet. Existing product route identifiers, folders, and backend modules retained. The previous internal Life OS hub rendering function remains in source for compatibility; the main app renders the new Home instead.
- Required signup fields: name, unique username, email, international phone, DOB (18+ checked on server), gender selection, password, confirmation. Address/occupation optional. Country code suggested from local zone/locale where supported and editable; no location tracking. Device timezone auto-detected. Later profile completion for picture, country/state/city/language. School/organization and biography not collected.
- Email, username and international phone password login; 7-day remembered session or 1-day server session with browser-session cookie. Permanent NOVA ID uses existing UUID. Username changes limited to once per 30 days; privacy default Private. Public discovery shows only name, username and NOVA ID. Connect and Meet use these identifiers; old chats remain accessible by NOVA ID. Existing Cloud share-by-email workflow retained for compatibility.
- Profile picture upload (JPEG/PNG/WebP up to 250 KB), profile editor, optional service pinning, theme preferences, login activity and individual/all-device session revocation, export and account deletion. Account achievements links to existing Life OS XP and new cross-service saved-record milestones; not an external achievement verification system.
- Existing users retain their original ID, password, records and sessions; new nullable columns and tables are added on startup. Existing accounts can fill in missing fields later. Existing accounts are not forcibly gated by the new email-verification policy. No destructive migration.

## Branded email delivery

Follow [Gmail setup](GMAIL-SETUP.md) for current server credentials, sender authorization, and delivery testing.

Never add actual credentials to GitHub. Keep `REGISTRATION_ENABLED=false` until the verified sender is configured and launch security testing is complete. The production server refuses public registration without configured mail, even if the switch is true. New production accounts must verify their email before using the service APIs. Development/test mode can create accounts without a mail provider. Email links expire after 30 minutes, hashed token values are stored, and tokens are consumed once. A password reset revokes existing sessions. Mobile numbers are format-validated and unique, not ownership-verified; do not represent them as verified. Public registration and phone login should receive additional anti-abuse/ownership testing before launch.

## Still pending / not production-certified

- Google sign-in postponed by user. WebAuthn/passkeys and biometric authentication NOT implemented in this release: dependency registry unavailable, secure implementation/device verification required. No fake biometric or OAuth buttons.
- Live delivery requires the support mailbox owner to authorize Gmail and test a real inbox.
- Real money transfers/wallet remain inactive; AI, calling, sensors and native mobile app integrations retain previous alpha limitations. No new native mobile binaries. Product-specific workflow refinements/dead-feature review remain subsequent work.
- SQLite local tests and DOM-construction tests passed. Production Neon migration, actual Chromium/browser screenshots and mobile hardware testing have not been verified in this environment. Browser policy returned `ERR_BLOCKED_BY_ADMINISTRATOR` on localhost. CSS responsiveness is implemented, not independently validated across devices. PostgreSQL CI is configured, but local PostgreSQL test was skipped without a disposable PostgreSQL connection. Do not use production database for automated tests.
- Full public-release privacy/security review still required (consent/terms/privacy policy, retention, reporting/moderation, rate-limit hardening, account recovery abuse, identity verification, dependency review, deployment testing).

## After deploy (test admin first)

1. Check `/health`, then landing page and sign in with your existing admin email/password. Confirm existing records remain.
2. Complete profile with test values; verify username login and phone login. Check private/public discovery with two test accounts after mail setup.
3. On mobile and desktop, open Money → Finance/Pay → individual tools → Back; Connect → Meet → Back. Verify no global nav inside a service, and browser Back/Forward works. Test all service cards, Life OS tools, light/dark/system modes and responsive widths.
4. Test editing and creating records, profile photo, pinning/unpinning services, account security and session revocation. Confirm old user data and notes are retained.
5. After configuring sender, create an adult test account, verify email link, attempt replay, reset password, verify old sessions are invalidated. Do not use real sensitive user data while testing.
6. If tests fail, inspect Render logs and GitHub Actions; revert the commit if needed. Additive schema columns can remain after rollback; no old tables were removed.
