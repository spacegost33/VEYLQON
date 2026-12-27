# Fitvyn admin and membership (existing VEYLQON app/API)

## What is implemented

- Separate product authorization: a Fitvyn operator is not an ecosystem, AIR, Bookvyn, or other product administrator. Existing authenticated customer sessions are retained. Global Fitvyn event creation now also requires an unlocked Fitvyn admin session rather than the global role.
- The first admin is an **existing, email-verified** VEYLQON identity enrolled by the database owner. The SQL bootstrap marker is permanent and only one can be provisioned; no registration field or public API can create the first admin. No operator is auto-provisioned during a deployment.
- Each administrator must add a TOTP authenticator (six digits, 30 seconds); an invitation or bootstrap enrollment token is single-use, account-bound, expires after 24 hours, and only its SHA-256 hash is stored. The login password is required to start setup. TOTP seeds are AES-256-GCM encrypted with per-value random IVs and bound to the operator identity. The deployment's encryption key is separate from the database. The plaintext seed/URI is only returned when that verified identity proves its password and invitation token during setup.
- An active admin must re-enter the password and a fresh authenticator code to unlock the admin workspace for 15 minutes. This unlock is bound to the exact existing VEYLQON session (hashed token; foreign key). Logging out or password recovery revokes it. The same authenticator timestep cannot be accepted twice. An active admin who wants to invite another operator must first have an unlocked session, and re-enter the password plus a **new** authenticator code for that invitation. The recipient must already have an email-verified account, receives a pending grant, enters the one-time enrollment token and completes their own authenticator setup. No public signup elevates a role.
- Admin dashboard gives only product-level active membership count, activation count, verified revenue, plan price/duration, coupon settings, an operator list (opaque operator IDs/state), and audit records. No searches/listings of other private customer records, health measurements, GPS, private workouts, messages, email addresses, passwords, or authentication material. The admin retains the same ordinary public-social access as other users, never a private-data bypass. Admins cannot change customers' plans, workout data, account data, privacy preferences or membership grants.
- Default plan: **₹10 for 30 days**, with admin-configurable price (integer paise), number of days and new-membership availability. Expiry is a fixed number of days, not auto-renew. Existing plans/history remain readable/deletable, but **generating or replacing a saved training plan requires active membership**.
- Admin can publish limited-use, expiring percentage (1–100%) or fixed-paise coupons, for any eligible verified account or first membership only. The user obtains a server-side quote. 100% discounts can activate a membership securely, once per account/coupon; idempotent retry returns the same expiry, no duplicate extension. Coupon capacity and first-user eligibility are enforced transactionally. Disabled/expired coupons cannot grant access.
- **Paid checkout deliberately disabled.** A nonzero quote is informative, never a payment success. No provider credentials or live payment confirmation were supplied for Fitvyn. A Bookvyn sandbox result is not a Fitvyn payment. No fake UPI receipts, screenshots, client flags, or manually editable balances grant membership. Revenue reflects actually recorded activations (free coupons are zero INR). Before enabling paid checkout, implement separate Fitvyn verified order IDs, provider-authenticated callbacks/status, amount/currency verification, idempotent capture and refund reconciliation. Existing free-coupon flows remain usable.

## Deployment owner checklist

1. Back up the correct production database and test restoration. Review the additive migration `worker/migrations/veylqon-fitvyn.sql`. Run it as database owner **before** Worker deployment. It adds only `fv_*` tables and one default plan, preserving existing users, health/social records and sessions. Review and run `worker/fitvyn-access.sql`, replacing the role placeholder in a private copy with the existing restricted runtime login. The script rejects privileged roles and inherited write access on protected ledgers. Do not grant the runtime role write access to `fv_admin_bootstrap`, nor UPDATE/DELETE access to either immutable audit/activation ledger. The broad existing `worker/access.sql` does not include `fv_*`; these grants are necessary. For a regular development Node DB, the same schema is installed by `openDb`. No production DB operation is run by the app.
2. Generate a random 32-byte key, outside the repo, using a private terminal. Store it in a secure secret manager.

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   Install the key as **secret** `VEYLQON_FITVYN_MFA_KEY` in the correct Cloudflare Worker (production `veylqon-api`; beta uses its own independent key). For Node deployments provide it as an environment secret. Never put it in GitHub source, build logs, app config, or SQL. The Worker uses the existing Node-compatible environment bindings. The admin routes fail closed if not configured. Preserve the key securely with backup/recovery procedures; arbitrarily rotating it makes stored authenticator seeds unreadable.
3. Select exactly one existing verified identity with a private DB owner query using the known owner email, reviewing only the intended account's ID and verification flag. Do not list or change customer data. In a private offline terminal generate one enrollment token and its hash:

   ```sh
   node -e "const c=require('node:crypto'),t=c.randomBytes(32).toString('base64url');console.log('Enrollment token (store privately): '+t);console.log('SHA-256 for SQL: '+c.createHash('sha256').update(t).digest('hex'))"
   ```

   Copy **only the hash** and the verified account ID into a private copy of `worker/migrations/fitvyn-admin-bootstrap.manual.sql`. Run exactly once as database owner. The transaction rejects unknown/unverified IDs, second initialization, or malformed placeholders, and records the initial assignment. Do not store the private modified file in the repo. The SQL does not create a global role or a new password.
4. Sign in as that owner in the existing Fitvyn app, open the admin area, enter the saved private enrollment token and current login password, then add the authenticator URI/manual key to a trusted authenticator. Enter the current six-digit code. Verify the workspace opens only on that session. Destroy the temporary enrollment token after successful completion. No admin dashboard opens for ordinary accounts or pending enrollment.
5. To add a second operator, make sure their own normal VEYLQON account is email verified. Open the unlocked admin workspace and enter the intended account email, current admin password and a fresh authenticator code (wait for the next code if the prior one was just used). Securely deliver the one-time token to the intended operator, separately from the password. They must sign in to their own account and complete their own MFA enrollment. No role becomes active solely from the invite.
6. Run the HTTP tests on a disposable database and deploy the reviewed code only after successful migration. Test real authenticator enrollment, login, expiry, lock/logout, coupon quote/redeem, two-account isolation and mobile training plan generation. Real paid checkout stays disabled pending provider verification.

**Recovery:** The SQL bootstrap marker intentionally cannot be reset through the app, nor can a current administrator bypass MFA to add anyone. If the initial invitation expires before setup, a database owner may, after independently verifying the existing initial operator and pending state, replace only the initial grant's invitation hash/expiry and clear its pending seed. Do not create another initial grant. Lost authenticator, lost encryption key, or all admin accounts deleting themselves requires a separate verified database-owner recovery procedure: revoke admin sessions, preserve audit history, record the recovery audit, and securely re-enroll the verified operator. Do not hardcode a backdoor or use the public registration path.

## HTTP contract

Authorization: standard VEYLQON cookie or native bearer token; admin routes additionally need the exact session's verified MFA grant. Default unauthorized response 401/403; no identifiers from request bodies can select a different membership owner.

| Endpoint | Method | Behavior |
| --- | --- | --- |
| `/api/health/membership` | GET | Plan, active status, expiry, payment capability |
| `/api/health/membership/quote` | POST | `{code?}` price/discount/total in paise; no charge |
| `/api/health/membership/redeem` | POST | `{code}` activate free membership only |
| `/api/health/admin/access` | GET | Product admin eligibility and session unlock status; ordinary accounts only receive `{admin:false}` |
| `/api/health/admin/enroll/start` | POST | `{password,enrollmentToken}` pending grant, authenticator setup |
| `/api/health/admin/enroll/finish` | POST | `{enrollmentToken,code}` activate and unlock after MFA |
| `/api/health/admin/verify` | POST | `{password,code}` unlock current session |
| `/api/health/admin/dashboard` | GET | Aggregate metrics, plan, coupons, operators, audit |
| `/api/health/admin/plan` | PUT | `{pricePaise,periodDays,enabled}` |
| `/api/health/admin/coupons` | POST | `{code,kind,value,expiresAt,maxUses,eligibility}` new coupon |
| `/api/health/admin/coupons/disable` | POST | `{code}` disable coupon |
| `/api/health/admin/invite` | POST | `{email,password,code}` new pending grant, one-time enrollment token |
| `/api/health/admin/lock` | POST | Revoke current session's admin unlock |

MFA/quote/redeem/admin operations are rate-limited. No admin endpoint provides another user's private data, arbitrarily edits a user, or edits historic payment/activation data.
