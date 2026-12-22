# VEYLQON custom site/API origin migration (operator runbook)

Do not rename the existing Pages project, delete Render, create DNS records or switch
production merely because the code is ready. The new public site/API origins must be
owned by the operator. No domains or credentials are stored in the client.

## Runtime settings

| Surface | Name | Value |
|---|---|---|
| Cloudflare Pages production Variables | `NOVA_PAGES_ORIGIN` | EXACT new canonical site, e.g. `https://app.<your-domain>` |
| Cloudflare Pages production Variables | `NOVA_API_ORIGIN` | EXACT existing Worker API origin, or owned custom API origin |
| Cloudflare Pages production Secrets | `NOVA_PROXY_SECRET` | Existing same 64 lowercase hex secret as API Worker; never publish |
| Cloudflare Worker Variables | `NOVA_PAGES_ORIGIN`, `APP_ORIGIN` | BOTH exact same selected canonical site |
| Cloudflare Worker Secrets | `NOVA_PROXY_SECRET` | Existing secret shared with Pages |
| GitHub repository Actions variable | `NOVA_PAGES_ORIGIN` | Same site; the workflow passes both Worker origin vars at deploy |
| GitHub repository Actions variable (later Android release) | `NOVA_API_ORIGIN` | Exact Worker API origin, if changing Android backend intentionally |

The unset defaults remain `https://nova-x-ecosystem.pages.dev` and
`https://nova-x-ecosystem.onrender.com`. Empty/malformed values fail closed.
Site and API must differ. Use HTTPS without trailing slash, paths, non-default ports,
wildcards or IP literals. Do not use the request Host, origin headers or dynamic
preview deployment URL. Only configure infrastructure you own/trust. Pages
forwards the authenticated bridge secret and cookies to that exact endpoint.

## Staged cutover (only after operator chooses domain)

1. Record currently working Pages/Worker versions, current configuration and
   existing app origins (do not copy secrets into chat or repository). Keep
   Render serving users and retain the same database/session identity, credentials,
   technical deployment IDs, email verification and Android signing settings.
2. Attach the chosen site hostname using the [Pages custom domains section](https://developers.cloudflare.com/pages/configuration/custom-domains/);
   verify ownership and certificate activation. Cloudflare's existing
   `*.pages.dev` hostname is not directly renameable. Do not create a replacement
   project or delete the working one as a shortcut.
3. If changing the API hostname, attach the new hostname to the existing Worker
   using its dashboard custom-domain configuration, verify TLS and check /live
   and /health before configuring Pages. Otherwise retain the existing Worker URL.
4. Set the GitHub Actions variable above and configure the corresponding
   Worker Variables. Deploy the Worker with both origins synchronized; validate
   /health and /ready. Confirm mail configuration and bridge settings without
   printing secrets. The workflow passes the variables explicitly, preventing a
   future redeploy from silently restoring the old site. Direct Wrangler deploy
   must similarly pass both values with `--var` (routine workflow is preferred).
5. In the Pages project configure production Variables and Secrets. Redeploy the
   intended commit. Preview deployments do not inherit production access here:
   only one exact canonical origin is enabled. See [Pages bindings](https://developers.cloudflare.com/pages/functions/bindings/).
6. Verify same-origin web login/logout and private records with an owned test
   account, header-based direct Android login, account isolation, and actual
   OTP email arrival. Verify cross-origin/wrong-host requests are rejected, API
   responses are no-store, and authenticated binary transfers stay private.
7. Existing web cookies, browser localStorage and installed PWA/service workers
   are scoped to the old origin and do not migrate; users should sign in and
   install/enable notifications on the new origin. Export/save old local-only
   unsynced drafts first. Existing server records/accounts remain on the same DB.
   Do not create new accounts to migrate existing ones.
8. Redirect old public UI only after validation; do not use redirects in the API
   bridge (it rejects upstream redirects). No DNS/redirect change is implemented
   by this patch. Keep Render and old Android backend origin available until
   preview APKs and data compatibility are checked.

Rollback: restore prior Worker vars, Pages vars/secret pairing and known-good
deployment; point users to prior site. Old Render is intentionally unchanged.
During a staged switch, transient 403/503 is preferable to silently accepting a
second origin. No domain, secret, account or data migration is performed here.
