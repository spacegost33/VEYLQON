# Fitvyn Stitch administration backend
Additive changes against main 42233f4; one VEYLQON account, existing Fitvyn product MFA and scope. The company administration UI belongs in the standalone Admin client, not customer Fitvyn. No product or user records are reset.
## Deployment order
1. Make a recoverable production database backup. Apply existing worker/migrations/veylqon-fitvyn.sql if absent.
2. Apply worker/migrations/veylqon-fitvyn-admin-management.sql as database owner.
3. Apply updated worker/fitvyn-access.sql with the actual existing restricted Hyperdrive runtime login (do not run placeholder literally). Existing admin bootstrap and activation/audit ledger protections remain in place.
4. Keep existing VEYLQON_FITVYN_MFA_KEY (64 hex characters), stored as a server/Worker secret. Never rotate blindly if enrolled accounts exist.
5. Retain existing initial Fitvyn admin if present; if none, follow documented owner-only fitvyn-admin-bootstrap.manual.sql procedure with verified user ID and one-time enrollment token hash, not plaintext.
6. Deploy together with consumer moderation visibility enforcement; no production action is performed by this patch.
## Session and service routes
Prefix /api/health/admin/. Uses existing authenticated session (Bearer mobile or same-origin cookie web). Verified email and explicit Fitvyn grant are required. All admin data/change routes require active 15-minute session-bound TOTP MFA; owner invite and role changes additionally require fresh password + unused authenticator code.
- GET access: {admin:false} or {admin:true,status,mfaVerified,mfaExpiresAt,role,permissions}.
- POST enroll/start {password,enrollmentToken} → {secret,otpauthUri}; handle privately and never log.
- POST enroll/finish {enrollmentToken,code}; POST verify {password,code} → {admin:true,status:'active',mfaVerified:true,mfaExpiresAt}.
- POST lock {} → {ok:true}.
- GET services → {services:[{id:'fitvyn',name:'Fitvyn',available:true,role,permissions}]}. Other services not implemented here.
- GET roles → {items:[{owner,status,origin,created,activated,role,enabled}],roles,service}.
- POST invite {email,password,code,role} → {enrollmentToken,expiresAt,role}. Target existing verified VEYLQON account; owner only.
- POST roles/change {owner,role,enabled,confirmed:true,password,code} → {ok:true}. Invalidates delegated admin sessions only; initial admin cannot be edited here.
Roles: owner=[overview,billing,training,challenges,moderation,diagnostics,audit,admins]; operator same except admins; reviewer=[overview,moderation]; viewer=[overview,diagnostics].
## Analytics and billing
- GET dashboard → {metrics:{activeMembers,totalActivations,verifiedRevenuePaise},paymentsEnabled:false,role,permissions,plan?,coupons?,admins?,audit?}; fields depend on role.
- GET membership-analytics → {metrics,days:[{day,activations,verifiedRevenuePaise,discountPaise}],paymentsEnabled:false,currency:'INR'} actual last 30 UTC dates.
- GET plan → {plan:{pricePaise,periodDays,enabled,currency:'INR'}}. PUT plan {pricePaise,periodDays,enabled} same response; default 1000 paise (₹10), 30 days. Minimum ₹1. Existing members retain expiry.
- GET coupons → {items:[{code,kind,value,expiresAt,maxUses,uses,enabled,eligibility}]}.
- POST coupons → {coupon} (201) with {code,kind:'percent'|'fixed',value,maxUses,eligibility:'first'|'all',expiresAt:ISO timestamp}. Fixed value is paise.
- PUT coupons/edit {code,maxUses,enabled,expiresAt} → {coupon}; cannot alter discount or eligibility, create a new code instead. Limit must be >= prior uses.
- POST coupons/disable {code} → {ok:true}.
- GET coupon-utilization → {items:[{code,kind,value,uses,maxUses,enabled,expiresAt,activations,discountPaise}],currency:'INR'}.
- GET audit → {items:[{id,actor,action,detail,created}]} latest 200 authorized metadata; no user content.
No paid payment provider is operational. Existing verified fully discounted coupon flow remains enabled and idempotent; verified paid revenue remains zero. No fabricated revenue, individual user lookup, impersonation or admin-created entitlements. Only all/first coupons supported.
Consumer prefix /api/health/membership: GET status; POST quote {code?}; POST redeem {code}; GET receipts (self-only) -> {items:[{id,code,pricePaise,discountPaise,totalPaise,createdAt,expiresAt,currency}]}.
## Catalogue, challenge and moderation routes
GET catalogue/challenges -> {items}; GET catalogue/:id or challenges/:id -> {item}. POST catalogue/challenges creates draft and returns {item} with 201. PUT catalogue/:id or challenges/:id edits an unjoined draft, requires version.
Catalogue fields {title,description,sport:'Run'|'Walk'|'Cycle'|'Hike'|'Workout',goal,weeks,sessions:[{week,day,title,minutes,distanceKm,intensity:'Rest'|'Easy'|'Moderate'|'Hard',instructions}],version?}. Week/day unique, 1-52 weeks; no prescription or medical claim.
Challenge fields {title,description,sport:'Run'|'Walk'|'Cycle'|'Hike',kind:'Challenge'|'Event',metric:'distanceKm',target,startsAt,endsAt,version?}. Only verified GPS distance metric scored; unscored Event target zero.
POST catalogue/:id/publication and challenges/:id/publication {status:'draft'|'published'|'archived',version,confirmed:true}; optimistic version; no destructive deletion. Archived item must first return to draft; joined challenge rules immutable. Expired challenge cannot publish. Published catalogue metadata available to all via GET /api/health/membership/catalogue, but full workout sessions only to active members (locked false); nonmembers receive locked:true,sessions:[].
Consumer /api/health/global existing progression now filters draft and archived; archived joined members can see history, no new joins. Leaderboard only explicitly public profiles or own row.
GET moderation -> {items:[{target,kind,excerpt,created,reports,hidden,reason,updated}]}; only reported public post or comment and explicitly public profile; never reporter, private content, GPS or account details. Render excerpt as plain text. POST moderation {kind:'post'|'comment',target,hidden,reason:'spam'|'harassment'|'unsafe'|'misleading'|'other',confirmed:true}; moderation is a separate visibility decision, not editing original data. Consumer visibility enforcement must be integrated.
GET diagnostics -> {status:'ready',checkedAt,database:'reachable',databaseProbeMs,payments:'not_configured',scope:'fitvyn',mfaConfigured:true,publicModeration:'reported_public_only'}; safe probe, no raw errors, secrets or uptime claims.
## QA
Focused real HTTP and Worker tests on disposable SQLite exercise TOTP sessions, owner-only admin grant, role and permission enforcement, challenge publication, entitled catalogue sessions, free coupon redemption/receipts, and privacy/visibility boundaries. Production PostgreSQL grants, signed APK install, and live merchant integration remain separate gates. Never treat mock Stitch numbers as production data.
