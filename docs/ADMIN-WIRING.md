# Fitvyn Stitch Admin integration
This checkpoint contains only the 18-screen JavaScript wiring layer and its
DOM tests, not the exported Stitch markup or the backend patch. Screen codes
201–218 map to original numbered admin_01–admin_18 directories. Compile each
source HTML with the existing design classes, inline styles, local assets,
and shared sanitized Stitch runtime. Strip prototype scripts and event
handlers, retaining each original anchor URL in data-fv-href. Initial admin
body must be visibility:hidden; admin.js reveals only after data is scrubbed
and, on screens 202–218, the server confirms MFA and authorized Fitvyn scope.
No CSS redesign. Missing server-required input fields and MFA confirmation
dialogs use the exact original class palette. Prototype-only simulation
controls are disabled and hidden, not used as fake success.

Runtime FV contract: screen (int), params (object), api(path,method,body)
returning JSON and throwing HTTP errors, go(screen,params), toast(text),
setTheme(theme), optional native(action,payload). Browser uses same-origin
HttpOnly session established at /api/login; separate admin Android WebView hosts the same-origin dashboard with restricted navigation and
secure isolated cookies; no tokens,
passwords or enrollment keys in browser persistence. Sign in then TOTP,
enrollment for SQL-bootstrap/invite tokens, session auto-lock at verified
expiry, per-screen permission gate followed by server authorization. Server
initial admin provisioning still required.

APIs and workflow coverage:
- 201 login / MFA/enrollment/account recovery, 202 real server service selector
  (Fitvyn only; other products unavailable until explicitly authorized).
- 203 dashboard and verified aggregate trend, 204 membership analytics,
  aggregate CSV, paid reconciliation marked unconfigured; 205/206 current
  plan price/duration/enabled with fresh TOTP before PUT. Historical pricing
  versions/future schedules are not implemented by the server.
- 207/208/209 coupon listing/filter/create/edit/expiry/status/report CSV.
  Discount & eligibility immutable, per-account one-use, no private targeting.
  No provider revenue, conversion, failed-attempt or settlement claims.
- 210/211 training catalogue, editable sessions, save/publish reviewed real
  plans. Admin catalog version is optimistic server update version, not fake
  immutable release history. Membership tier reflects actual entitlement.
- 212/213 public distance challenges, save drafts/publish/archive; supported
  sports only, no arbitrary unsupported challenge goal types.
- 214 reported public post/comment moderation through separate visibility
  records; no private content/account editing, no report dismissal simulation.
- 215 live database health probe, unconfigured provider/telemetry marked
  unavailable; 216 audit list with filters, 217 roles, 218 owner invitation
  with fresh password+TOTP. Only actual returned enrollment token displayed
  privately for manual secure handoff; no claimed email dispatch.

Test command after installing jsdom@26.1.0 in an isolated dir:
  FITVYN_STITCH_SOURCE=/path/to/stitch_fitness_app_android_dashboard \
  JSDOM_MODULE=/path/to/node_modules/jsdom node admin.test.cjs

24 checks passed: initial authentic DOM render for all 18 screens,
sample-data absence, direct unauthenticated page denied, real login/TOTP
request ordering, restricted reviewer role gate, MFA-before-price mutation,
coupon-create payload, moderation visibility-only payload. Mock server matches
the reconstructed backend contract; not live production browser or Android
verification. Chromium launcher unavailable in this environment.
