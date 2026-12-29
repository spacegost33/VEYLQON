// Fitvyn is an independent product scope. No global/AIR/Bookvyn roles grant access.
// All amounts are integer INR paise, never floats. No unverified payment grants.
import {assert,digest,email,now,passwordMatches,secret,uuid} from '../../core/util.js';
import {sessionToken} from '../../core/auth.js';
import {fitvynManagementSchema,fitvynManagementRoute,fitvynRole,fitvynRolePermissions,hasFitvynPermission,adminRoles,fitvynCatalogue} from './fitvyn-admin-management.js';
import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

const prefix='/api/health/';
const adminPath=prefix+'admin/';
const memberPath=prefix+'membership';
const sessionMs=15*60*1000, invitationMs=24*60*60*1000;
const inMs=n=>new Date(Date.now()+n).toISOString();
const row=async(db,sql,params=[]) => (await db.query(sql,params)).rows[0];
const lock=db=>db.dialect==='postgres'?' FOR UPDATE':'';
const whole=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));

export const fitvynSchema=[
  `CREATE TABLE IF NOT EXISTS fv_admin_bootstrap(singleton INTEGER PRIMARY KEY CHECK(singleton=1),owner TEXT NOT NULL,created TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS fv_admin_members(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,status TEXT NOT NULL CHECK(status IN ('pending','active')),origin TEXT NOT NULL CHECK(origin IN ('sql','invite')),invited_by TEXT,created TEXT NOT NULL,activated TEXT,invite_hash TEXT,invite_expires TEXT,totp_cipher TEXT,last_step INTEGER NOT NULL DEFAULT -1)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS fv_single_initial_admin ON fv_admin_members(origin) WHERE origin='sql'`,
  `CREATE TABLE IF NOT EXISTS fv_admin_sessions(session_hash TEXT PRIMARY KEY REFERENCES nx2_sessions(token) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES fv_admin_members(owner) ON DELETE CASCADE,expires TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS fv_admin_audit(id TEXT PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,detail TEXT NOT NULL,created TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS fv_plan(singleton INTEGER PRIMARY KEY CHECK(singleton=1),price_paise INTEGER NOT NULL CHECK(price_paise BETWEEN 0 AND 10000000),period_days INTEGER NOT NULL CHECK(period_days BETWEEN 1 AND 365),enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),updated TEXT NOT NULL)`,
  `INSERT INTO fv_plan(singleton,price_paise,period_days,enabled,updated) VALUES(1,1000,30,1,'2026-01-01T00:00:00.000Z') ON CONFLICT(singleton) DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS fv_coupons(code TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('percent','fixed')),value INTEGER NOT NULL CHECK(value>0),expires TEXT NOT NULL,max_uses INTEGER NOT NULL CHECK(max_uses>0),uses INTEGER NOT NULL DEFAULT 0 CHECK(uses>=0),eligibility TEXT NOT NULL CHECK(eligibility IN ('all','first')),enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),created TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS fv_memberships(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,expires TEXT NOT NULL,updated TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS fv_activations(id TEXT PRIMARY KEY,owner TEXT REFERENCES nx2_users(id) ON DELETE SET NULL,coupon TEXT NOT NULL REFERENCES fv_coupons(code),price_paise INTEGER NOT NULL,discount_paise INTEGER NOT NULL,total_paise INTEGER NOT NULL CHECK(total_paise=0),created TEXT NOT NULL,expires TEXT NOT NULL,UNIQUE(owner,coupon))`,
  `CREATE INDEX IF NOT EXISTS fv_memberships_expiry ON fv_memberships(expires)`,
  `CREATE INDEX IF NOT EXISTS fv_admin_audit_created ON fv_admin_audit(created)`,
  ...fitvynManagementSchema
];

export const recordFitvynAdminAudit=(db,actor,action,detail={})=>db.query('INSERT INTO fv_admin_audit(id,actor,action,detail,created) VALUES(?,?,?,?,?)',[uuid(),actor,action,JSON.stringify(detail),now()]);
const key=()=>{const h=process.env.VEYLQON_FITVYN_MFA_KEY||'';assert(/^[a-fA-F0-9]{64}$/.test(h),'Fitvyn admin security is not configured',503);return Buffer.from(h,'hex')};
function encryptSeed(owner,seed){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);
  cipher.setAAD(Buffer.from('fitvyn-admin-totp-v1:'+owner));
  return [iv,Buffer.concat([cipher.update(seed),cipher.final()]),cipher.getAuthTag()].map(b=>b.toString('base64url')).join('.');
}
function decryptSeed(owner,value){
  const secretKey=key();
  try{
    const [iv,cipher,tag]=value.split('.').map(v=>Buffer.from(v,'base64url'));
    const decipher=createDecipheriv('aes-256-gcm',secretKey,iv);
    decipher.setAAD(Buffer.from('fitvyn-admin-totp-v1:'+owner));decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(cipher),decipher.final()]);
  }catch{assert(false,'Authenticator is unavailable; contact the deployment operator',503)}
}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(seed){
  let result='',bits=0,buffer=0;
  for(const byte of seed){buffer=(buffer<<8)|byte;bits+=8;while(bits>=5){bits-=5;result+=alphabet[(buffer>>>bits)&31]}}
  if(bits)result+=alphabet[(buffer<<(5-bits))&31];return result;
}
// RFC 6238 (SHA-1, 30 seconds, 6 digits; replay prevention is per account)
export function totpAt(seed,step){
  const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(step));
  const mac=createHmac('sha1',seed).update(buf).digest(),offset=mac[mac.length-1]&15;
  return String((mac.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
function checkCode(owner,member,code){
  assert(typeof code==='string'&&/^\d{6}$/.test(code)&&member.totp_cipher,'Enter a fresh authenticator code',403);
  const seed=decryptSeed(owner,member.totp_cipher),current=Math.floor(Date.now()/30000);
  for(const step of [current,current-1,current+1]){
    if(step>Number(member.last_step)&&eq(totpAt(seed,step),code))return step;
  }
  assert(false,'Incorrect or already-used authenticator code',403);
}
const adminMember=(db,uid,locked=false)=>row(db,'SELECT * FROM fv_admin_members WHERE owner=?'+(locked?lock(db):''),[uid]);
async function checkedAdminUser(db,uid,password){
  assert(typeof password==='string'&&password.length>=12&&password.length<=128,'Re-enter your password',403);
  const u=await row(db,'SELECT password,email_verified FROM nx2_users WHERE id=?'+lock(db),[uid]);
  assert(u&&Number(u.email_verified)===1&&await passwordMatches(password,u.password),'Reauthentication failed',403);
}
function checkInvite(member,token){
  assert(member?.status==='pending'&&member.invite_expires>now()&&typeof token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(token)&&eq(member.invite_hash,digest(token)),'Invalid or expired enrollment token',403);
}
async function sessionAdmin(db,user,req){
  const t=req&&sessionToken(req);
  if(!t)return null;
  return row(db,`SELECT s.expires FROM fv_admin_sessions s JOIN fv_admin_members a ON a.owner=s.owner
      JOIN nx2_sessions n ON n.token=s.session_hash AND n.owner=s.owner JOIN nx2_users u ON u.id=s.owner
      WHERE s.session_hash=? AND s.owner=? AND s.expires>? AND n.expires>? AND a.status='active' AND u.email_verified=1 AND NOT EXISTS(SELECT 1 FROM fv_admin_roles r WHERE r.owner=a.owner AND r.enabled=0)`,[digest(t),user.id,now(),now()]);
}
export async function isFitvynAdminSession(db,user,req){
  return !!req&&!!user?.emailVerified&&/^[a-fA-F0-9]{64}$/.test(process.env.VEYLQON_FITVYN_MFA_KEY||'')&&!!(await sessionAdmin(db,user,req));
}
async function assertSession(db,user,req){
  key();assert(await sessionAdmin(db,user,req),'Fitvyn administrator MFA required',403);
}
export async function isFitvynAdminPermission(db,user,req,permission){return await isFitvynAdminSession(db,user,req)&&await hasFitvynPermission(db,user.id,permission)}
async function assertScope(db,user,req,permission){await assertSession(db,user,req);assert(await hasFitvynPermission(db,user.id,permission),'Fitvyn administrator permission required',403)}
async function openAdminSession(db,user,req){
  const expires=inMs(sessionMs),hash=digest(sessionToken(req));
  const valid=await row(db,'SELECT owner FROM nx2_sessions WHERE token=? AND owner=? AND expires>?',[hash,user.id,now()]);
  assert(valid,'Sign in again',401);
  await db.query('DELETE FROM fv_admin_sessions WHERE expires<=?',[now()]);
  await db.query('INSERT INTO fv_admin_sessions(session_hash,owner,expires) VALUES(?,?,?) ON CONFLICT(session_hash) DO UPDATE SET expires=excluded.expires',[hash,user.id,expires]);
  return {admin:true,status:'active',mfaVerified:true,mfaExpiresAt:expires};
}

async function plan(db,locked=false){
  const r=await row(db,'SELECT price_paise,period_days,enabled,updated FROM fv_plan WHERE singleton=1'+(locked?lock(db):''));
  assert(r,'Fitvyn membership is not configured',503);
  return {pricePaise:Number(r.price_paise),periodDays:Number(r.period_days),enabled:!!r.enabled,currency:'INR'};
}
export async function membershipStatus(db,owner){
  const m=await row(db,'SELECT expires FROM fv_memberships WHERE owner=?',[owner]);
  return {plan:await plan(db),active:!!m&&m.expires>now(),expiresAt:m?.expires||null,paymentsEnabled:false};
}
export async function requireMembership(db,owner){
  assert(await row(db,'SELECT 1 FROM fv_memberships WHERE owner=? AND expires>?',[owner,now()]),'Fitvyn membership is required to generate a training plan',403);
}
function couponCode(v){assert(typeof v==='string'&&/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(v.trim().toUpperCase()),'Invalid coupon code');return v.trim().toUpperCase()}
function couponOut(r){
  return {code:r.code,kind:r.kind,value:Number(r.value),expiresAt:r.expires,maxUses:Number(r.max_uses),uses:Number(r.uses),enabled:!!r.enabled,eligibility:r.eligibility};
}
async function quote(db,owner,code,locked=false){
  const p=await plan(db,locked);
  assert(p.enabled,'New Fitvyn memberships are not available',409);
  let discount=0,c=null;
  if(code!==undefined&&code!==null&&code!==''){
    code=couponCode(code);c=await row(db,'SELECT * FROM fv_coupons WHERE code=?'+(locked?lock(db):''),[code]);
    assert(c&&c.enabled&&c.expires>now()&&Number(c.uses)<Number(c.max_uses),'Coupon is unavailable',409);
    assert(!await row(db,'SELECT id FROM fv_activations WHERE owner=? AND coupon=?',[owner,code]),'Coupon already used',409);
    if(c.eligibility==='first')assert(!await row(db,'SELECT id FROM fv_activations WHERE owner=? LIMIT 1',[owner]),'Coupon is for first memberships only',409);
    discount=c.kind==='percent'?Math.floor(p.pricePaise*Number(c.value)/100):Number(c.value);
    discount=Math.min(p.pricePaise,discount);
  }
  return {pricePaise:p.pricePaise,discountPaise:discount,totalPaise:p.pricePaise-discount,periodDays:p.periodDays,code:c?.code||null,paymentsEnabled:false};
}
async function getDashboard(db){
  const counts=await row(db,'SELECT COUNT(*) AS n FROM fv_memberships WHERE expires>?',[now()]);
  const activations=await row(db,'SELECT COUNT(*) AS n,COALESCE(SUM(total_paise),0) AS revenue FROM fv_activations');
  // The only current activations are zero-cost, verified coupon redemptions.
  // No client callback, fabricated receipt or unrelated product revenue is counted.
  const coupons=(await db.query('SELECT * FROM fv_coupons ORDER BY created DESC LIMIT 200')).rows.map(couponOut);
  // Only admin operators appear here, never regular members, GPS, activities, or profiles.
  const admins=(await db.query('SELECT owner,status,origin,created,activated FROM fv_admin_members ORDER BY created')).rows;
  const recent=(await db.query('SELECT id,actor,action,detail,created FROM fv_admin_audit ORDER BY created DESC,id DESC LIMIT 60')).rows.map(r=>({...r,detail:JSON.parse(r.detail)}));
  return {plan:await plan(db),metrics:{activeMembers:Number(counts?.n||0),totalActivations:Number(activations?.n||0),verifiedRevenuePaise:Number(activations?.revenue||0)},coupons,admins,audit:recent,paymentsEnabled:false};
}

export default async function fitvynRoutes(ctx){
  const {db,path,method,user,req,send,body,rate}=ctx;
  if(path!==memberPath&&!path.startsWith(memberPath+'/')&&!path.startsWith(adminPath))return false;
  const uid=user.id;
  if(path===memberPath&&method==='GET')return send(await membershipStatus(db,uid));
  if(path===memberPath+'/catalogue'&&method==='GET'){
    const active=(await membershipStatus(db,uid)).active;
    return send({items:(await fitvynCatalogue(db)).map(item=>active?{...item,locked:false}:{...item,sessions:[],locked:true})});
  }
  if(path===memberPath+'/receipts'&&method==='GET'){
    const items=(await db.query('SELECT id,coupon,price_paise,discount_paise,total_paise,created,expires FROM fv_activations WHERE owner=? ORDER BY created DESC,id LIMIT 200',[uid])).rows;
    return send({items:items.map(r=>({id:r.id,code:r.coupon,pricePaise:Number(r.price_paise),discountPaise:Number(r.discount_paise),totalPaise:Number(r.total_paise),createdAt:r.created,expiresAt:r.expires,currency:'INR'}))});
  }
  if(path===memberPath+'/quote'&&method==='POST'){
    await rate('fitvyn-quote:'+uid,20,60000);
    return send(await quote(db,uid,(await body()).code));
  }
  if(path===memberPath+'/redeem'&&method==='POST'){
    await rate('fitvyn-redeem:'+uid,10,60000);
    assert(user.emailVerified,'Verify your email before redeeming a membership',403);
    const code=couponCode((await body()).code);
    return send(await db.transaction(async tx=>{
      await row(tx,'SELECT id FROM nx2_users WHERE id=?'+lock(tx),[uid]);
      // Idempotent retry: one activation per account + coupon, no repeat extension.
      if(await row(tx,'SELECT id FROM fv_activations WHERE owner=? AND coupon=?',[uid,code]))return {...await membershipStatus(tx,uid),alreadyRedeemed:true};
      const q=await quote(tx,uid,code,true);
      assert(q.totalPaise===0,'Paid membership checkout is not enabled',503);
      const old=await row(tx,'SELECT expires FROM fv_memberships WHERE owner=?',[uid]);
      const expires=new Date(Math.max(Date.now(),Date.parse(old?.expires)||0)+q.periodDays*86400000).toISOString();
      await tx.query('UPDATE fv_coupons SET uses=uses+1 WHERE code=?',[code]);
      await tx.query('INSERT INTO fv_activations(id,owner,coupon,price_paise,discount_paise,total_paise,created,expires) VALUES(?,?,?,?,?,?,?,?)',[uuid(),uid,code,q.pricePaise,q.discountPaise,0,now(),expires]);
      await tx.query('INSERT INTO fv_memberships(owner,expires,updated) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET expires=excluded.expires,updated=excluded.updated',[uid,expires,now()]);
      return membershipStatus(tx,uid);
    }));
  }
  if(!path.startsWith(adminPath))assert(false,'Membership endpoint not found',404);
  const action=path.slice(adminPath.length);
  if(action==='access'&&method==='GET'){
    const member=await adminMember(db,uid);
    const role=await fitvynRole(db,uid);
    if(!member||!role||!user.emailVerified)return send({admin:false});
    const session=await isFitvynAdminSession(db,user,req)?await sessionAdmin(db,user,req):null;
    return send({admin:true,status:member.status,mfaVerified:!!session,mfaExpiresAt:session?.expires||null,role:role.role,permissions:role.permissions});
  }
  assert(await fitvynRole(db,uid)&&user.emailVerified,'Fitvyn administrator only',403);
  if(['enroll/start','enroll/finish','verify','invite','roles/change'].includes(action)&&method==='POST'){
    // One per-account shared bucket for all MFA routes, also subject to the dispatch IP limit.
    await rate('fitvyn-mfa:'+uid,10,300000);
    key();
    const b=await body();
    if(action==='enroll/start')return send(await db.transaction(async tx=>{
      await checkedAdminUser(tx,uid,b.password);
      const member=await adminMember(tx,uid,true);assert(await fitvynRole(tx,uid),'Fitvyn administrator only',403);checkInvite(member,b.enrollmentToken);
      const seed=member.totp_cipher?decryptSeed(uid,member.totp_cipher):randomBytes(20),encoded=base32(seed);
      if(!member.totp_cipher){
        await tx.query('UPDATE fv_admin_members SET totp_cipher=? WHERE owner=?',[encryptSeed(uid,seed),uid]);
        await recordFitvynAdminAudit(tx,uid,'enrollment_started');
      }
      const label=encodeURIComponent('Fitvyn:'+user.email),issuer=encodeURIComponent('Fitvyn');
      return {secret:encoded,otpauthUri:`otpauth://totp/${label}?secret=${encoded}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`};
    }));
    if(action==='enroll/finish')return send(await db.transaction(async tx=>{
      const member=await adminMember(tx,uid,true);assert(await fitvynRole(tx,uid),'Fitvyn administrator only',403);checkInvite(member,b.enrollmentToken);
      const step=checkCode(uid,member,b.code);
      await tx.query("UPDATE fv_admin_members SET status='active',activated=?,invite_hash=NULL,invite_expires=NULL,last_step=? WHERE owner=?",[now(),step,uid]);
      await recordFitvynAdminAudit(tx,uid,'enrollment_completed');
      return openAdminSession(tx,user,req);
    }));
    if(action==='verify')return send(await db.transaction(async tx=>{
      await checkedAdminUser(tx,uid,b.password);
      const member=await adminMember(tx,uid,true);assert(member?.status==='active'&&await fitvynRole(tx,uid),'Finish administrator enrollment',403);
      const step=checkCode(uid,member,b.code);
      await tx.query('UPDATE fv_admin_members SET last_step=? WHERE owner=?',[step,uid]);
      await recordFitvynAdminAudit(tx,uid,'mfa_verified');
      return openAdminSession(tx,user,req);
    }));
    if(action==='invite'){
      // An unlocked admin session alone is insufficient: fresh password + unused
      // authenticator code required for each grant. Never assign other roles.
      await assertScope(db,user,req,'admins');
      const role=b.role??'operator';assert(adminRoles.includes(role),'Invalid admin role');
      assert(typeof b.email==='string','Existing verified email required');
      const targetEmail=email(b.email);
      return send(await db.transaction(async tx=>{
        // Lock this account before the shared plan, matching redemption order.
        // The plan lock serializes invitations across administrators.
        await checkedAdminUser(tx,uid,b.password);
        await plan(tx,true);
        assert(await row(tx,'SELECT singleton FROM fv_admin_bootstrap WHERE singleton=1'),'Initial admin bootstrap is missing',503);
        const member=await adminMember(tx,uid,true);assert(member?.status==='active','Fitvyn administrator only',403);
        await assertScope(tx,user,req,'admins');
        const step=checkCode(uid,member,b.code);
        const target=await row(tx,'SELECT id,email_verified FROM nx2_users WHERE email=?',[targetEmail]);
        assert(target&&Number(target.email_verified)===1&&target.id!==uid,'Invite an existing, verified account',400);
        const existing=await adminMember(tx,target.id,true);
        assert(!existing||(existing.status==='pending'&&existing.origin==='invite'&&existing.invite_expires<=now()),'That account already has an administrator grant',409);
        const token=secret(),expires=inMs(invitationMs);
        await tx.query('INSERT INTO fv_admin_members(owner,status,origin,invited_by,created,invite_hash,invite_expires) VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET invited_by=excluded.invited_by,invite_hash=excluded.invite_hash,invite_expires=excluded.invite_expires,totp_cipher=NULL,last_step=-1',[target.id,'pending','invite',uid,now(),digest(token),expires]);
        await tx.query('INSERT INTO fv_admin_roles(owner,role,enabled,updated) VALUES(?,?,1,?) ON CONFLICT(owner) DO UPDATE SET role=excluded.role,enabled=1,updated=excluded.updated',[target.id,role,now()]);
        await tx.query('UPDATE fv_admin_members SET last_step=? WHERE owner=?',[step,uid]);
        await recordFitvynAdminAudit(tx,uid,'admin_invited',{operator:target.id,role});
        return {enrollmentToken:token,expiresAt:expires,role};
      }));
    }
    if(action==='roles/change'){
      await assertScope(db,user,req,'admins');
      assert(typeof b.owner==='string'&&b.owner.length<=100&&b.owner!==uid&&adminRoles.includes(b.role)&&typeof b.enabled==='boolean'&&b.confirmed===true,'Confirm a scoped operator role change');
      return send(await db.transaction(async tx=>{
        await checkedAdminUser(tx,uid,b.password);
        await plan(tx,true);await assertScope(tx,user,req,'admins');
        const member=await adminMember(tx,uid,true),target=await adminMember(tx,b.owner,true);
        assert(target&&target.origin==='invite','Only delegated operators can be changed',404);
        const step=checkCode(uid,member,b.code);
        await tx.query('INSERT INTO fv_admin_roles(owner,role,enabled,updated) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET role=excluded.role,enabled=excluded.enabled,updated=excluded.updated',[b.owner,b.role,b.enabled?1:0,now()]);
        await tx.query('DELETE FROM fv_admin_sessions WHERE owner=?',[b.owner]);
        await tx.query('UPDATE fv_admin_members SET last_step=? WHERE owner=?',[step,uid]);
        await recordFitvynAdminAudit(tx,uid,'admin_role_changed',{operator:b.owner,role:b.role,enabled:b.enabled});return {ok:true};
      }));
    }
  }
  // Explicit lock is safe even during pending enrollment or missing key; it
  // never changes the authenticator seed or invite. Ordinary users were denied.
  if(action==='lock'&&method==='POST'){
    await db.query('DELETE FROM fv_admin_sessions WHERE session_hash=? AND owner=?',[digest(sessionToken(req)),uid]);return send({ok:true});
  }
  await assertSession(db,user,req);
  await rate('fitvyn-admin:'+uid,40,60000);
  if(action==='dashboard'&&method==='GET'){
    await assertScope(db,user,req,'overview');const data=await getDashboard(db),role=await fitvynRole(db,uid);
    if(!role.permissions.includes('billing')){delete data.plan;delete data.coupons}
    if(!role.permissions.includes('admins')&&!role.permissions.includes('audit'))delete data.admins;
    if(!role.permissions.includes('audit'))delete data.audit;return send({...data,role:role.role,permissions:role.permissions});
  }
  if(action==='audit'&&method==='GET'){await assertScope(db,user,req,'audit');return send({items:(await db.query('SELECT id,actor,action,detail,created FROM fv_admin_audit ORDER BY created DESC,id DESC LIMIT 200')).rows.map(r=>({...r,detail:JSON.parse(r.detail)}))})}
  if(action==='roles'&&method==='GET'){
    await assertScope(db,user,req,'admins');
    const items=(await db.query("SELECT m.owner,m.status,m.origin,m.created,m.activated,r.role,r.enabled FROM fv_admin_members m LEFT JOIN fv_admin_roles r ON r.owner=m.owner ORDER BY m.created LIMIT 200")).rows.map(r=>({...r,role:r.origin==='sql'?'owner':r.role||'operator',enabled:r.enabled==null||!!r.enabled}));
    return send({items,roles:fitvynRolePermissions,service:'fitvyn'});
  }
  if(action==='plan'&&method==='GET'){await assertScope(db,user,req,'billing');return send({plan:await plan(db)})}
  if(action==='coupons'&&method==='GET'){await assertScope(db,user,req,'billing');return send({items:(await db.query('SELECT * FROM fv_coupons ORDER BY created DESC LIMIT 200')).rows.map(couponOut)})}
  if(action==='membership-analytics'&&method==='GET'){
    await assertScope(db,user,req,'billing');const current=await getDashboard(db);
    const since=new Date(Date.now()-29*86400000).toISOString().slice(0,10),grouped=(await db.query("SELECT SUBSTR(created,1,10) AS day,COUNT(*) AS activations,COALESCE(SUM(total_paise),0) AS revenue,COALESCE(SUM(discount_paise),0) AS discounts FROM fv_activations WHERE created>=? GROUP BY SUBSTR(created,1,10) ORDER BY day",[since])).rows;
    const days=Array.from({length:30},(_,i)=>new Date(Date.now()-(29-i)*86400000).toISOString().slice(0,10)).map(day=>{const r=grouped.find(x=>x.day===day);return {day,activations:Number(r?.activations||0),verifiedRevenuePaise:Number(r?.revenue||0),discountPaise:Number(r?.discounts||0)}});
    return send({metrics:current.metrics,days,paymentsEnabled:false,currency:'INR'});
  }
  if(action==='coupon-utilization'&&method==='GET'){
    await assertScope(db,user,req,'billing');
    const items=(await db.query("SELECT c.code,c.kind,c.value,c.uses,c.max_uses,c.enabled,c.expires,COUNT(a.id) AS activations,COALESCE(SUM(a.discount_paise),0) AS discounts FROM fv_coupons c LEFT JOIN fv_activations a ON a.coupon=c.code GROUP BY c.code,c.kind,c.value,c.uses,c.max_uses,c.enabled,c.expires ORDER BY c.code LIMIT 200")).rows.map(r=>({code:r.code,kind:r.kind,value:Number(r.value),uses:Number(r.uses),maxUses:Number(r.max_uses),enabled:!!r.enabled,expiresAt:r.expires,activations:Number(r.activations),discountPaise:Number(r.discounts)}));return send({items,currency:'INR'});
  }
  if(action==='coupons/edit'&&method==='PUT'){
    const b=await body(),code=couponCode(b.code);
    assert(whole(b.maxUses,1,1000000)&&typeof b.enabled==='boolean','Specify coupon limit and enabled');
    assert(typeof b.expiresAt==='string'&&Number.isFinite(Date.parse(b.expiresAt))&&Date.parse(b.expiresAt)>Date.now()&&Date.parse(b.expiresAt)<=Date.now()+3*366*86400000,'Specify a future coupon expiry within three years');
    return send(await db.transaction(async tx=>{
      await plan(tx,true);await assertScope(tx,user,req,'billing');const c=await row(tx,'SELECT * FROM fv_coupons WHERE code=?'+lock(tx),[code]);assert(c,'Coupon not found',404);
      assert(b.maxUses>=Number(c.uses),'Limit cannot be below existing uses',409);
      assert((b.kind===undefined||b.kind===c.kind)&&(b.value===undefined||b.value===Number(c.value))&&(b.eligibility===undefined||b.eligibility===c.eligibility),'Create a new coupon for a changed discount or eligibility',409);
      await tx.query('UPDATE fv_coupons SET expires=?,max_uses=?,enabled=? WHERE code=?',[new Date(b.expiresAt).toISOString(),b.maxUses,b.enabled?1:0,code]);await recordFitvynAdminAudit(tx,uid,'coupon_updated',{code,maxUses:b.maxUses,enabled:b.enabled});return {coupon:couponOut(await row(tx,'SELECT * FROM fv_coupons WHERE code=?',[code]))};
    }));
  }
  if(action==='plan'&&method==='PUT'){
    const b=await body();assert(whole(b.pricePaise,100,10000000)&&whole(b.periodDays,1,365)&&typeof b.enabled==='boolean','Specify price in paise (minimum ₹1), membership days (1–365), and enabled');
    return send(await db.transaction(async tx=>{
      const previous=await plan(tx,true);await assertScope(tx,user,req,'billing');
      await tx.query('UPDATE fv_plan SET price_paise=?,period_days=?,enabled=?,updated=? WHERE singleton=1',[b.pricePaise,b.periodDays,b.enabled?1:0,now()]);
      await recordFitvynAdminAudit(tx,uid,'plan_changed',{previous,pricePaise:b.pricePaise,periodDays:b.periodDays,enabled:b.enabled});
      return {plan:await plan(tx)};
    }));
  }
  if(action==='coupons'&&method==='POST'){
    const b=await body(),code=couponCode(b.code);
    assert(['percent','fixed'].includes(b.kind)&&whole(b.value,1,b.kind==='percent'?100:10000000)&&whole(b.maxUses,1,1000000)&&['all','first'].includes(b.eligibility),'Invalid coupon discount, use limit or eligibility');
    assert(typeof b.expiresAt==='string'&&Number.isFinite(Date.parse(b.expiresAt))&&Date.parse(b.expiresAt)>Date.now()&&Date.parse(b.expiresAt)<=Date.now()+3*366*86400000,'Specify a future coupon expiry within three years');
    const expires=new Date(b.expiresAt).toISOString();
    return send(await db.transaction(async tx=>{
      await plan(tx,true);await assertScope(tx,user,req,'billing');assert(!await row(tx,'SELECT code FROM fv_coupons WHERE code=?',[code]),'Coupon already exists',409);
      await tx.query('INSERT INTO fv_coupons(code,kind,value,expires,max_uses,eligibility,created) VALUES(?,?,?,?,?,?,?)',[code,b.kind,b.value,expires,b.maxUses,b.eligibility,now()]);
      await recordFitvynAdminAudit(tx,uid,'coupon_created',{code});
      return {coupon:couponOut(await row(tx,'SELECT * FROM fv_coupons WHERE code=?',[code]))};
    }),201);
  }
  if(action==='coupons/disable'&&method==='POST'){
    const code=couponCode((await body()).code);
    return send(await db.transaction(async tx=>{
      await plan(tx,true);await assertScope(tx,user,req,'billing');assert((await tx.query('UPDATE fv_coupons SET enabled=0 WHERE code=?',[code])).count,'Coupon not found',404);
      await recordFitvynAdminAudit(tx,uid,'coupon_disabled',{code});return {ok:true};
    }));
  }
  if(await fitvynManagementRoute(ctx,action,{assertSession,recordAudit:recordFitvynAdminAudit}))return true;
  // No generic user/record edit, user search, activity exports, or admin-created
  // memberships. Users redeem their own published coupons via their own sessions.
  assert(false,'Fitvyn administrator endpoint not found',404);
}
