# VEYLQON Admin Android (Fitvyn workspace)
Version 1.0.0 / code 1 • package com.veylqon.admin. This app renders the hosted,
original Stitch admin interface; no alternate admin UI or local account system.
Fitvyn is the first implemented service workspace. This is not the customer app.

## Security and operating model
- Opens https://veylqon.pages.dev/fitvyn-admin/201/index.html. All 18 approved
  HTML screen paths (201–218), and the admin directory root, are the only
  permitted top-level navigations. No external linking, custom schemes,
  credential-bearing URLs, query strings, file access, geolocation, mixed
  content or automatic windows. The allowlist rechecks navigation state. The pinned Android WebView is hardened natively before build to deny disallowed main-frame and POST requests even when the JS callback times out, and reject popup, file picker, permission prompts and download manager requests.
- No native JavaScript message bridge or injection. The hosted admin runtime
  makes same-origin HTTPS requests, with server-owned HttpOnly session cookies
  and verified MFA authorization. Native wrapper never stores tokens,
  password, TOTP, user data or receipts.
- WebView is incognito, HTTP cache disabled, no form saving, third-party
  cookies denied, WebView debug disabled, Android backup and cleartext traffic
  disabled. DOM storage is enabled for one-time non-secret screen routing in
  sessionStorage and harmless theme preference; hosted UI must never put
  credentials or admin data into storage. The native startup clears cookies before its initial request and discards old WebStorage. Incognito disables HTTP caching. This cannot promise a
  platform-independent zero-forensic-residue guarantee. Sign out/lock in UI
  explicitly; the server independently expires MFA and enforces scopes.
- The hosted web server must retain same-origin API and approved CSP, cookie
  attributes, and conservative handling of remote assets. Native main-frame
  restrictions don't replace server authorization or CSP for subresources.
- Native manifest requests INTERNET only; workflow verifies final merged APK
  permissions, allows AndroidX's app-owned signature permission (if present),
  and fails on any additional Android platform permission.
- Native wrapper shows only a simple loading/failure/retry state; app displays
  the actual hosted frontend when available. No fabricated offline data.

## Build
Run the manual GitHub Actions workflow:
```sh
gh workflow run veylqon-admin-android.yml --ref main
gh run list --workflow veylqon-admin-android.yml --limit 3
```
It uses the existing Android signer and validates the signed APK package,
version, label, and permission/manifest restrictions before uploading
`veylqon-admin-signed-apk`. Does not change the existing Fitvyn build.
The production Pages frontend and protected backend must be deployed first.
Install the Admin APK separately; it never replaces customer Fitvyn.

## Verification on actual Android handset
1. Cold start with internet off: verify safe loading/error retry, no private
   cached content. Connect, retry; actual Stitch admin login opens.
2. Sign in to a verified company admin test account, finish MFA, navigate
   service selector and all 18 approved pages. Test discount preview and
   catalogue/challenge details with the actual protected API.
3. Verify denied consumer account, expired MFA and invalid/reused codes.
4. Test links/redirects cannot open external apps, files or customer pages.
5. Lock/sign out, relaunch; verify no cached sensitive data is shown and
   protected endpoints demand appropriate login/MFA.
6. Inspect signed APK identity/permissions and install-over as future releases
   arrive. No physical handset verification is claimed by this source patch.
