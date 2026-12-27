import test from 'node:test';
import assert from 'node:assert/strict';
import {start} from '../server/index.js';
import {handle} from '../worker/index.mjs';
import {secret,digest,now} from '../server/core/util.js';
import {totpAt} from '../server/products/health/fitvyn-membership.js';
const KEY='42'.repeat(32), PASSWORD='test-secure-password-1';
const step=()=>Math.floor(Date.now()/30000);
const base32=s=>{
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,buffer=0,out=[];
 for(const c of s){buffer=(buffer<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){bits-=8;out.push((buffer>>>bits)&255)}}
 return Buffer.from(out);
};
const future=()=>new Date(Date.now()+86400000).toISOString();
test('RFC 6238 SHA-1 authenticator vectors (six digits)',()=>{
 const seed=Buffer.from('12345678901234567890');
 for(const [seconds,expected] of [[59,'287082'],[1111111109,'081804'],[1111111111,'050471'],[1234567890,'005924'],[2000000000,'279037'],[20000000000,'353130']])assert.equal(totpAt(seed,Math.floor(seconds/30)),expected);
});
test('Fitvyn product admin, MFA enrollment, session binding, secure invite, coupon membership and private-data boundaries over HTTP',async t=>{
 const oldKey=process.env.VEYLQON_FITVYN_MFA_KEY;process.env.VEYLQON_FITVYN_MFA_KEY=KEY;
 const app=await start(0);t.after(async()=>{await app.close();if(oldKey===undefined)delete process.env.VEYLQON_FITVYN_MFA_KEY;else process.env.VEYLQON_FITVYN_MFA_KEY=oldKey});
 const root='http://127.0.0.1:'+app.port, db=app.db;
 const call=async(path,token,method='GET',data)=>{
  const response=await fetch(root+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});
  return {status:response.status,data:await response.json()};
 };
 const admin=(path,token,method,data)=>call('/api/health/admin/'+path,token,method,data);
 const membership=(path,token,method,data)=>call('/api/health/membership'+(path?'/'+path:''),token,method,data);
 async function register(name,n,verified=true){
  const email=name+'@example.test',b={name:'TEST '+name,email,username:'fv'+name,phone:'+919999991'+String(n).padStart(3,'0'),dob:'2000-01-01',gender:'Prefer not to say',password:PASSWORD,confirmPassword:PASSWORD,timezone:'Asia/Kolkata'};
  const reg=await call('/api/mobile/register',null,'POST',b);assert.equal(reg.status,200,JSON.stringify(reg));
  const id=reg.data.user.id;
  if(verified)await db.query('UPDATE nx2_users SET email_verified=1 WHERE id=?',[id]);
  return {id,email,token:reg.data.token};
 }
 const a=await register('owner',101),b=await register('operator',102),c=await register('member',103),d=await register('rival',104),e=await register('unverified',105,false);
 const login=async person=>(await call('/api/mobile/login',null,'POST',{identifier:person.email,password:PASSWORD})).data.token;
 const secondToken=await login(a);
 // Manual bootstrap SQL represented by the same table writes; PostgreSQL's owner
 // script additionally locks the marker and refuses an existing initial grant.
 const token=secret(),ts=now();
 await db.query('INSERT INTO fv_admin_bootstrap VALUES(?,?,?)',[1,a.id,ts]);
 await db.query('INSERT INTO fv_admin_members(owner,status,origin,created,invite_hash,invite_expires) VALUES(?,?,?,?,?,?)',[a.id,'pending','sql',ts,digest(token),future()]);
 await assert.rejects(db.query('INSERT INTO fv_admin_bootstrap VALUES(?,?,?)',[1,b.id,ts]));
 await db.query('INSERT INTO nx2_admins(owner) VALUES(?)',[c.id]);
 assert.equal((await admin('access',null)).status,401);
 assert.deepEqual((await admin('access',c.token)).data,{admin:false});
 assert.equal((await admin('dashboard',c.token)).status,403);
 assert.equal((await admin('plan',c.token,'PUT',{pricePaise:1,periodDays:30,enabled:true})).status,403);
 assert.equal((await admin('enroll/start',c.token,'POST',{password:PASSWORD,enrollmentToken:token})).status,403);
 assert.equal((await admin('access',a.token)).data.status,'pending');
 assert.equal((await admin('dashboard',a.token)).status,403);
 assert.equal((await admin('enroll/start',a.token,'POST',{password:PASSWORD,enrollmentToken:secret()})).status,403);
 const setup=await admin('enroll/start',a.token,'POST',{password:PASSWORD,enrollmentToken:token});
 assert.equal(setup.status,200,JSON.stringify(setup));assert.match(setup.data.otpauthUri,/^otpauth:\/\/totp\/Fitvyn/);
 assert.equal((await admin('lock',a.token,'POST',{})).status,200);
 const repeated=await admin('enroll/start',a.token,'POST',{password:PASSWORD,enrollmentToken:token});assert.equal(repeated.status,200);assert.equal(repeated.data.secret,setup.data.secret);
 const seed=base32(setup.data.secret);
 const cipher=(await db.query('SELECT totp_cipher FROM fv_admin_members WHERE owner=?',[a.id])).rows[0].totp_cipher;
 assert.equal(cipher.split('.').length,3);assert.ok(!cipher.includes(setup.data.secret)&&!cipher.includes(seed.toString('base64url')));
 const code=totpAt(seed,step()-1);
 const finished=await admin('enroll/finish',a.token,'POST',{enrollmentToken:token,code});
 assert.equal(finished.status,200,JSON.stringify(finished));assert.equal(finished.data.mfaVerified,true);
 assert.equal((await admin('dashboard',secondToken)).status,403);
 assert.equal((await admin('access',secondToken)).data.mfaVerified,false);
 assert.equal((await admin('verify',secondToken,'POST',{password:PASSWORD,code})).status,403);
 assert.equal((await admin('invite',a.token,'POST',{email:b.email,password:PASSWORD,code})).status,403);
 assert.equal((await admin('invite',a.token,'POST',{email:e.email,password:PASSWORD,code:totpAt(seed,step())})).status,400);
 const invite=await admin('invite',a.token,'POST',{email:b.email,password:PASSWORD,code:totpAt(seed,step())});
 assert.equal(invite.status,200,JSON.stringify(invite));assert.match(invite.data.enrollmentToken,/^[A-Za-z0-9_-]{43}$/);
 assert.equal((await admin('access',b.token)).data.status,'pending');
 assert.equal((await admin('dashboard',b.token)).status,403);
 assert.equal((await admin('invite',b.token,'POST',{email:d.email,password:PASSWORD,code:'000000'})).status,403);
 assert.equal((await admin('enroll/start',b.token,'POST',{password:PASSWORD,enrollmentToken:token})).status,403);
 const bSetup=await admin('enroll/start',b.token,'POST',{password:PASSWORD,enrollmentToken:invite.data.enrollmentToken});
 assert.equal(bSetup.status,200);const bSeed=base32(bSetup.data.secret);
 assert.equal((await admin('enroll/finish',b.token,'POST',{enrollmentToken:invite.data.enrollmentToken,code:totpAt(bSeed,step())})).status,200);
 assert.equal((await call('/api/session',b.token)).data.admin,false,'Fitvyn grant must not elevate global privileges');
 assert.equal((await call('/api/admin/metrics',b.token)).status,403);

 const privateMarker='PRIVATE-ROUTE-FITVYN-123';
 await db.query('INSERT INTO nx2_records(id,owner,kind,data,created,updated) VALUES(?,?,?,?,?,?)',[secret(),d.id,'nh.activities',JSON.stringify({route:privateMarker,date:'2026-11-26',distance:42}),now(),now()]);
 const dashboard=await admin('dashboard',b.token);
 assert.equal(dashboard.status,200);assert.equal(dashboard.data.admins.length,2);assert.equal(dashboard.data.plan.pricePaise,1000);
 assert.equal(dashboard.data.metrics.verifiedRevenuePaise,0);assert.equal(dashboard.data.paymentsEnabled,false);
 const dump=JSON.stringify(dashboard.data);
 for(const marker of [privateMarker,d.email,c.email,e.email,token,invite.data.enrollmentToken,setup.data.secret,bSetup.data.secret,cipher,digest(token),digest(invite.data.enrollmentToken)])assert.ok(!dump.includes(marker),'Sensitive field leaked');
 for(const [p,m] of [['users','GET'],['users/'+d.id,'PUT'],['activities/'+d.id,'DELETE'],['memberships/'+d.id,'PUT']])assert.equal((await admin(p,b.token,m,m==='GET'?undefined:{})).status,404);
 assert.equal((await admin('plan',b.token,'PUT',{pricePaise:1200,periodDays:45,enabled:true})).status,200);
 const quote=await membership('quote',c.token,'POST',{});
 assert.equal(quote.data.totalPaise,1200);assert.equal(quote.data.periodDays,45);assert.equal(quote.data.paymentsEnabled,false);
 assert.equal((await membership('',c.token)).data.active,false);
 const free={code:'FREE45',kind:'percent',value:100,expiresAt:future(),maxUses:1,eligibility:'all'};
 assert.equal((await admin('coupons',b.token,'POST',free)).status,201);
 assert.equal((await admin('coupons',b.token,'POST',free)).status,409);
 assert.equal((await membership('quote',c.token,'POST',{code:'free45'})).data.totalPaise,0);
 assert.equal((await membership('redeem',e.token,'POST',{code:'FREE45'})).status,403);
 const input={goal:'10K',days:4,minutes:30,lowRecovery:false,confirmed:true};
 const coach=(person,method,data)=>call('/api/health/coach/plan',person.token,method,data);
 assert.equal((await coach(c,'PUT',input)).status,403);
 const redemptions=await Promise.all([membership('redeem',c.token,'POST',{code:'FREE45'}),membership('redeem',d.token,'POST',{code:'FREE45'})]);
 assert.deepEqual(redemptions.map(r=>r.status).sort(),[200,409]);const winner=redemptions[0].status===200?c:d,loser=winner===c?d:c;
 const current=(await membership('',winner.token)).data;
 assert.equal(current.active,true);const again=await membership('redeem',winner.token,'POST',{code:'FREE45'});assert.equal(again.data.alreadyRedeemed,true);assert.equal(again.data.expiresAt,current.expiresAt);
 assert.equal((await membership('',loser.token)).data.active,false);assert.equal((await coach(winner,'PUT',input)).status,200);
 assert.equal((await coach(loser,'PUT',input)).status,403);
 // Even an active admin cannot grant a private user's entitlement or mutate their plan.
 assert.equal((await coach(b,'GET')).data.plan,null);
 assert.equal((await admin('coupons',b.token,'POST',{...free,code:'FIRST',maxUses:10,eligibility:'first'})).status,201);
 assert.equal((await membership('redeem',winner.token,'POST',{code:'FIRST'})).status,409);
 assert.equal((await admin('coupons',b.token,'POST',{...free,code:'PARTIAL',kind:'fixed',value:100,maxUses:10})).status,201);
 assert.equal((await membership('quote',loser.token,'POST',{code:'PARTIAL'})).data.totalPaise,1100);
 assert.equal((await membership('redeem',loser.token,'POST',{code:'PARTIAL'})).status,503);
 assert.equal((await admin('coupons/disable',b.token,'POST',{code:'PARTIAL'})).status,200);
 assert.equal((await membership('quote',loser.token,'POST',{code:'PARTIAL'})).status,409);
 assert.equal((await membership('',loser.token)).data.active,false);
 await db.query('UPDATE fv_memberships SET expires=? WHERE owner=?',['2000-01-01T00:00:00.000Z',winner.id]);
 assert.equal((await coach(winner,'PUT',input)).status,403);
 assert.equal((await coach(winner,'GET')).data.plan.goal,'10K');assert.equal((await coach(winner,'DELETE')).status,200);
 const after=await admin('dashboard',b.token);assert.equal(after.data.metrics.totalActivations,1);assert.equal(after.data.metrics.activeMembers,0);assert.equal(after.data.metrics.verifiedRevenuePaise,0);

 // The deployed Worker uses the same authenticated dispatch, not a separate
 // simulated client. This exercises the Worker HTTP adapter against the real DB.
 const edge=async(path,token)=>handle(new Request('https://veylqon.example'+path,{headers:{Authorization:'Bearer '+token}}),db,'192.0.2.8',async()=>{});
 assert.equal((await edge('/api/health/admin/dashboard',b.token)).status,200);
 await assert.rejects(edge('/api/health/admin/dashboard',c.token),{status:403});
 assert.equal((await admin('lock',b.token,'POST',{})).status,200);assert.equal((await admin('dashboard',b.token)).status,403);
 assert.equal((await admin('dashboard',a.token)).status,200);
 delete process.env.VEYLQON_FITVYN_MFA_KEY;assert.equal((await admin('access',a.token)).data.mfaVerified,false);assert.equal((await admin('dashboard',a.token)).status,503);
 process.env.VEYLQON_FITVYN_MFA_KEY=KEY;
 assert.equal((await call('/api/logout',a.token,'POST',{})).status,200);assert.equal((await admin('dashboard',a.token)).status,401);
});
