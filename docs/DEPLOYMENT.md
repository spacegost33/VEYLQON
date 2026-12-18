# Deploy NOVA-X from scratch — GitHub + Render + Neon

## 1. Preserve the old system

Do not overlay these files on the old repository: the build and server structure changed. Keep the old repo, static site, API and database running until the replacement is validated. Recommended: create a new GitHub repository and a new Render Blueprint/web service. Use a separate Neon project/branch for testing; an existing Neon connection can also work because the new tables use the `nx2_` prefix and do not drop old tables. Existing accounts/records are NOT automatically migrated; create a new account or plan a reviewed migration later. Take a database backup before any production change.

## 2. Push the fresh project (Windows PowerShell)

Extract the ZIP and open the `NOVA-X` folder containing `package.json`, `render.yaml`, `server/` and `web/` in VS Code. Create a new empty GitHub repository named `nova-x-ecosystem` (no README/initial files). Use the actual repository URL:

```powershell
git init
git add .
git commit -m "feat: modular NOVA-X ecosystem alpha"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/nova-x-ecosystem.git
git push -u origin main
```

Do not copy old `.env`, `node_modules`, or `.git` into this folder. `.env.example` is documentation only. Never commit secrets.

## 3. Create the Neon database

In Neon create a separate project or test branch, then copy its PostgreSQL connection string. Keep the TLS options provided by Neon, including `sslmode=require` when present. Use a database role that can create tables and indexes. Do not share the connection string publicly. The server automatically initializes `nx2_*` tables at startup. No Prisma migration command is necessary. It does not delete legacy tables.

## 4. Create the Render Blueprint

Render Dashboard → New → Blueprint → connect the new GitHub repo → select `main` → apply included `render.yaml`. The Blueprint creates one Node Web Service, not a static site. Alternatively create a Web Service manually with these settings:

| Setting | Value |
|---|---|
| Runtime | Node |
| Root directory | blank (repository root) |
| Build command | `npm install && npm run build` |
| Start command | `npm start` |
| Health check | `/health` |
| Publish directory | none |
| Instance | Free for controlled testing if available; upgrade as needed |

Required environment:

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22.16.0` (tested baseline; update to a supported patched LTS version after testing) |
| `DATABASE_URL` | Neon connection string |
| `REGISTRATION_ENABLED` | `false` initially |
| `ADMIN_EMAIL` | Your controlled admin email |
| `ADMIN_BOOTSTRAP_PASSWORD` | Strong unique password of 12–128 characters; set only for first admin bootstrap |

The server will create the first administrator account if both admin bootstrap values are present. If the address already exists in the new schema, the supplied password must match before granting an admin role. Sign in to test, then REMOVE `ADMIN_BOOTSTRAP_PASSWORD` from Render environment and redeploy. The role is persisted in `nx2_admins`. Do not enable public signup before establishing the admin account. `ADMIN_EMAIL` alone does not grant administrator permissions.

For verification and password resets, follow [Gmail setup](GMAIL-SETUP.md). The required `APP_ORIGIN` is the exact externally accessible origin, e.g. `https://YOUR-NEW-SERVICE.onrender.com` without trailing slash. If omitted the same-origin policy uses the request host and production HTTPS. Use the new service's actual URL, not the old static frontend.

`PORT` is supplied by Render. The server listens on `0.0.0.0`. Do not configure `AUTH_SECRET`, `ALLOWED_ORIGINS`, `EXPO_PUBLIC_API_URL`, Expo build commands or Prisma migrations for this fresh stack. There is no separate static frontend deployment. These were specific to the old app.

## 5. Verify deployment

Open `https://YOUR-NEW-SERVICE.onrender.com/health`. Expected: `{"status":"ok","database":"postgres","version":"1.0.0-alpha.1"}`. Then open `/`, sign in with the bootstrapped account, switch products, create a task and reload. For controlled multi-account testing temporarily set `REGISTRATION_ENABLED=true`, create your test accounts, then close registration again. Use test data only. Install from the browser menu after verifying the manifest and service worker. Follow ACCEPTANCE.md before using real data.

## 6. Optional external AI configuration

No keys are required for core products. Each AI provider needs both a server-side API key and an exact supported model identifier from that provider's console:

| Provider | Key | Model |
|---|---|---|
| Gemini | `GEMINI_API_KEY` | `GEMINI_MODEL` |
| xAI Grok | `GROK_API_KEY` | `GROK_MODEL` |
| DeepSeek | `DEEPSEEK_API_KEY` | `DEEPSEEK_MODEL` |
| Groq | `GROQ_API_KEY` | `GROQ_MODEL` |
| OpenRouter | `OPENROUTER_API_KEY` | `OPENROUTER_MODEL` |
| OpenAI | `OPENAI_API_KEY` | `OPENAI_MODEL` |

The gateway uses fixed OpenAI-compatible endpoints; verify that the chosen model supports chat completions and `max_tokens`. No free-tier or credit guarantee. Set provider-side spend limits and restrict test users; current in-process rate limiting is not a complete billing control. Only explicit chat content is sent after consent. Never add AI provider keys to frontend code.

## 7. Optional Meet configuration

The one-to-one WebRTC implementation includes STUN configuration. Many networks require a TURN relay. Optional env: `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`. Use short-lived or restricted credentials for production; this alpha returns configured credentials to authenticated clients. Use two different test accounts and create a new room per test call. Group conferencing/SFU and recording are not implemented. Camera, QR and GPS require a secure browser context and permission.

## 8. Updates and rollback

After initial push, normal incremental updates:

```powershell
git status
git add .
git commit -m "fix(NH): improve activity tracking"
git push origin main
```

Render redeploys the same service. Do not replace all folders for a feature fix. Use git branches/commits and the module map. Roll back via the previous successful Render deploy or git revert; database schema changes require separate review. Keep the old system accessible until the new one is accepted. Never delete production data to fix a deployment failure.

## Known deployment checks

The local package registry could not be resolved, so the `pg` dependency was not installed here and a lockfile was not generated. `npm install` on Render is required; after a successful install, commit the generated `package-lock.json` and switch to `npm ci` for reproducible deployments. PostgreSQL/Neon, provider APIs, media permissions and browser installation are not verified by the local SQLite tests. Free Render instances may sleep, and storage/API quotas or costs can change.
