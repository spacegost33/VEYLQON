# NOVA-X 1.31.0 · Cloudflare migration candidate

Apply 01-worker.patch to a clean main branch first. Commit and push it separately. It shares the API handlers with the Node service. Normal pushes may rebuild Render and Pages. Check the existing site after the push. The new workflow is manual. The Worker configuration replaces the temporary nova-x-api test script only when Deploy is selected.

## Before publishing

1. Run GitHub Actions → NOVA Cloudflare API → Run workflow → main with Deploy unchecked. Require a green result here and in NOVA-X CI. The new job tests a disposable PostgreSQL 16 database and bundles the API. It cannot verify the live account, mail delivery or quotas.
2. Verify worker/wrangler.jsonc against the production HYPERDRIVE binding. Check nova-x-postgres targets the exact existing NOVA PostgreSQL database and branch. Disable Hyperdrive query caching for current permissions and sessions. If the database itself is on Render, this change still depends on Render. Move and verify it separately before retiring that service. Hyperdrive connects to PostgreSQL. It does not copy the data.
3. Back up the database and verify a restore on a disposable target. Use a dedicated login without ownership, inherited admin rights or DDL rights. Review worker/access.sql, including every public table with an nx2_ or nh_ prefix. Replace REPLACE_WITH_HYPERDRIVE_ROLE with that login name in a private copy. Run the reviewed SQL as database owner in the correct database. Select that login in Hyperdrive. The Worker uses the already initialized schema, including existing sessions. Future tables need explicit schema migrations and grants.
4. In Cloudflare → Workers & Pages → nova-x-api → Settings → Variables and Secrets, add encrypted secrets NOVA_PROXY_SECRET (same 64 lowercase hex characters as Pages), GMAIL_SENDER, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN matching Render. Never put these in a patch, screenshot or browser bundle. Set text NOVA_API_ENABLED=false, NOVA_JOBS=off and REGISTRATION_ENABLED to match your current registration policy (true for open registration). APP_ORIGIN is supplied by Wrangler. Review any other product-specific environment settings on Render and copy only those still needed. Leave admin bootstrap credentials out.
5. In GitHub repository Settings → Secrets and variables → Actions add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN. Use a token scoped to the intended account for Worker deployment with Workers Scripts Edit and required binding access. Keep credentials private. Run the same workflow on main with Deploy selected. Confirm the production binding, secrets and text variables are intact after deployment.

## Check before moving clients

Open https://nova-x-api.spacegostchess7.workers.dev/live then /health and /ready on that host. Expect HTTP 200 with version 1.31.0. Readiness checks schema access and configuration only. Set NOVA_API_ENABLED to text true and deploy that setting. Verify /api/session returns a signed-out session in a clean browser or curl without an Origin header. If any check fails, inspect Worker logs and leave the clients on Render.

Use a test account to verify mobile sign-in, actual Gmail OTP, logout, saving and reading a workout, privacy, uploads, downloads, GPS map routes and reminders. Test the candidate APK on a separate device before publication. For a private test build use the second patch in a separate local checkout or a non-production build branch. Check Workers CPU, memory, subrequests, bundle size and Hyperdrive SQL usage, particularly password hashing and large feeds. A single successful scrypt probe does not establish production capacity. Do not weaken password hashing to fit a limit. Check push delivery on Workers before enabling jobs. File reads use the existing PostgreSQL data. No S3 or Redis mirror runs on this Worker.

## Switch and rollback

Keep the first commit. Optionally add a Pages production service binding named NOVA_API pointing to nova-x-api for direct Worker calls. The second patch also supports the public Workers URL. From a clean, updated main in ~/NOVA-X, after the checks above, run

    git apply --check ~/nova-health-v131/02-cutover.patch
    git apply --index ~/nova-health-v131/02-cutover.patch
    git diff --cached --check
    git commit -m "Switch Pages and mobile builds to the Cloudflare API"
    git push origin main

Confirm Pages deployed that commit. Visit https://nova-x-ecosystem.pages.dev/health and confirm platform cloudflare. Test browser login and logout, OTP, permissions, uploads and activity sync again. Check manual EAS environment overrides. Build and verify the signed Android artifacts using the existing signing process. Health is 1.31.0 (43), Life OS is 0.1.4 (5). Publish only after verification. Rebuilding does not update installed clients.

To hand over scheduled tasks set NOVA_JOBS=off on Render and confirm the change took effect before setting NOVA_JOBS=on on the Worker. Check reminder delivery and ensure only one scheduler runs. Keep Render available for old APKs until clients upgrade and logs show no remaining dependencies. Do not delete the database.

To roll back, turn Worker jobs off, restore Render jobs, revert the cutover commit with git revert followed by git push origin main, and verify Pages. Keep the Worker online for already distributed APKs. A mobile rollback needs a new signed build with a higher version code. Both backends share the database. Reverting code does not undo data writes.
