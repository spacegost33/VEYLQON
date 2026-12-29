import test from 'node:test';
import assert from 'node:assert/strict';
import {start} from '../server/index.js';
import {handle} from '../worker/index.mjs';
import {secret,digest,now,uuid} from '../server/core/util.js';
import {totpAt} from '../server/products/health/fitvyn-membership.js';
const PASSWORD='test-secure-password-1',KEY='54'.repeat(32),step=()=>Math.floor(Date.now()/30000),iso=delta=>new Date(Date.now()+delta).toISOString();
const seedFromBase32=s=>{const a='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,buffer=0,out=[];for(const c of s){buffer=(buffer<<5)|a.indexOf(c);bits+=5;if(bits>=8){bits-=8;out.push((buffer>>>bits)&255)}}return Buffer.from(out)};
const plan={title:'Begin with walking',description:'Gradual plan',sport:'Walk',goal:'General Fitness',weeks:1,sessions:[{week:1,day:1,title:'Easy walk',minutes:20,distanceKm:null,intensity:'Easy',instructions:'Comfortable effort'}]};
const challenge={title:'Five kilometre walk',description:'Verified GPS distance only',sport:'Walk',kind:'Challenge',metric:'distanceKm',target:5,startsAt:iso(-3600000),endsAt:iso(86400000)};
async function harness(t){
 const prev=process.env.VEYLQON_FITVYN_MFA_KEY;process.env.VEYLQON_FITVYN_MFA_KEY=KEY;
 const app=await start(0);t.after(async()=>{await app.close();if(prev===undefined)delete process.env.VEYLQON_FITVYN_MFA_KEY;else process.env.VEYLQON_FITVYN_MFA_KEY=prev});
 const db=app.db,root='http://127.0.0.1:'+app.port;
 const call=async(path,token,method='GET',body)=>{const r=await fetch(root+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()}};
 const admin=(p,a,m,b)=>call('/api/health/admin/'+p,a?.token,m,b),member=(p,a,m,b)=>call('/api/health/membership'+(p?'/'+p:''),a?.token,m,b);
 async function register(name,n){const email=name+'@example.test',b={name:'FITVYN '+name,email,username:'fvm'+name,phone:'+919999992'+String(n).padStart(3,'0'),dob:'2000-01-01',gender:'Prefer not to say',password:PASSWORD,confirmPassword:PASSWORD,timezone:'Asia/Kolkata'};const r=await call('/api/mobile/register',null,'POST',b);assert.equal(r.status,200,JSON.stringify(r));const id=r.data.user.id;await db.query('UPDATE nx2_users SET email_verified=1 WHERE id=?',[id]);return {id,email,token:r.data.token}}
 async function enroll(a,token){const setup=await admin('enroll/start',a,'POST',{password:PASSWORD,enrollmentToken:token});assert.equal(setup.status,200,JSON.stringify(setup));const seed=seedFromBase32(setup.data.secret);const done=await admin('enroll/finish',a,'POST',{code:totpAt(seed,step()-1),enrollmentToken:token});assert.equal(done.status,200,JSON.stringify(done));return seed}
 const owner=await register('owner',101),token=secret();await db.query('INSERT INTO fv_admin_bootstrap VALUES(?,?,?)',[1,owner.id,now()]);await db.query('INSERT INTO fv_admin_members(owner,status,origin,created,invite_hash,invite_expires) VALUES(?,?,?,?,?,?)',[owner.id,'pending','sql',now(),digest(token),iso(86400000)]);const seed=await enroll(owner,token);
 return {db,call,admin,member,register,enroll,owner,seed};
}
test('Catalogue and challenges are versioned and publication drives consumer access',async t=>{
 const {db,call,admin,member,register,owner}=await harness(t),a=await register('athlete',102);
 assert.equal((await admin('services',a)).status,403);assert.deepEqual((await admin('services',owner)).data.services.map(s=>s.id),['fitvyn']);
 const edge=(p,token)=>handle(new Request('https://veylqon.example'+p,{headers:{Authorization:'Bearer '+token}}),db,'192.0.2.9',async()=>{});
 assert.equal((await edge('/api/health/admin/services',owner.token)).status,200);await assert.rejects(edge('/api/health/admin/services',a.token),{status:403});
 assert.equal((await admin('diagnostics',owner)).data.database,'reachable');
 assert.equal((await admin('catalogue',owner,'POST',{...plan,sessions:[plan.sessions[0],plan.sessions[0]]})).status,400);
 const p=await admin('catalogue',owner,'POST',plan);assert.equal(p.status,201,JSON.stringify(p));const id=p.data.item.id;
 assert.deepEqual((await member('catalogue',a)).data.items,[]);
 assert.equal((await admin('catalogue/'+id+'/publication',owner,'POST',{status:'published',version:1,confirmed:false})).status,400);
 assert.equal((await admin('catalogue/'+id+'/publication',owner,'POST',{status:'published',version:1,confirmed:true})).status,200);
 const preview=(await member('catalogue',a)).data.items[0];assert.equal(preview.id,id);assert.equal(preview.locked,true);assert.deepEqual(preview.sessions,[]);
 assert.equal((await admin('catalogue/'+id,owner,'PUT',{...plan,version:2})).status,409);
 assert.equal((await admin('catalogue/'+id+'/publication',owner,'POST',{status:'archived',version:1,confirmed:true})).status,409);
 assert.equal((await admin('catalogue/'+id+'/publication',owner,'POST',{status:'archived',version:2,confirmed:true})).status,200);
 assert.deepEqual((await member('catalogue',a)).data.items,[]);
 const c=await admin('challenges',owner,'POST',challenge);assert.equal(c.status,201,JSON.stringify(c));const cid=c.data.item.id;
 assert.equal((await call('/api/health/global/'+cid,a.token)).status,404);
 assert.deepEqual((await call('/api/health/global',a.token)).data.items,[]);
 assert.equal((await admin('challenges/'+cid+'/publication',owner,'POST',{status:'published',version:1,confirmed:true})).status,200);
 assert.equal((await call('/api/health/global/'+cid+'/join',a.token,'POST',{})).status,200);
 assert.equal((await admin('challenges/'+cid+'/publication',owner,'POST',{status:'draft',version:2,confirmed:true})).status,409);
 assert.equal((await admin('challenges/'+cid+'/publication',owner,'POST',{status:'archived',version:2,confirmed:true})).status,200);
 assert.equal((await call('/api/health/global/'+cid,a.token)).status,200);assert.equal((await db.query('SELECT COUNT(*) AS n FROM nh_global_members WHERE event=?',[cid])).rows[0].n,1);
});
test('Scoped MFA roles and public reported moderation preserve originals and private content',async t=>{
 const {db,call,admin,register,enroll,owner,seed}=await harness(t),r=await register('reviewer',102),a=await register('athlete',103);
 const invite=await admin('invite',owner,'POST',{email:r.email,password:PASSWORD,code:totpAt(seed,step()),role:'reviewer'});assert.equal(invite.status,200,JSON.stringify(invite));await enroll(r,invite.data.enrollmentToken);
 assert.equal((await admin('access',r)).data.role,'reviewer');const d=await admin('dashboard',r);assert.equal(d.status,200);for(const key of ['audit','admins','coupons'])assert.equal(d.data[key],undefined);
 for(const p of ['catalogue','challenges','audit','roles','coupons','plan','membership-analytics'])assert.equal((await admin(p,r)).status,403,p);
 assert.equal((await admin('invite',r,'POST',{email:a.email,password:PASSWORD,code:'000000'})).status,403);
 const post=uuid(),priv=uuid(),comment=uuid(),privateComment=uuid();
 for(const [person,v] of [[a,'Public'],[r,'Only Me']])await db.query("INSERT INTO nh_athlete_profiles(owner,bio,city,visibility,show_level,updated) VALUES(?,'','',?,0,?)",[person.id,v,now()]);
 for(const [id,v,caption] of [[post,'Public','Visible report'],[priv,'Only Me','PRIVATE CAPTION']])await db.query('INSERT INTO nh_social_posts(id,owner,body,visibility,activity_id,created) VALUES(?,?,?,?,NULL,?)',[id,a.id,caption,v,now()]);
 for(const [id,person,caption] of [[comment,a,'Public reply'],[privateComment,r,'PRIVATE COMMENT']])await db.query('INSERT INTO nh_social_comments(id,post,owner,body,created) VALUES(?,?,?,?,?)',[id,post,person.id,caption,now()]);
 for(const [kind,id] of [['post',post],['post',priv],['comment',comment],['comment',privateComment]])await db.query('INSERT INTO nh_social_reports(id,reporter,kind,target,reason,created) VALUES(?,?,?,?,?,?)',[uuid(),r.id,kind,id,'PRIVATE REPORTER NOTE',now()]);
 const mod=await admin('moderation',r);assert.equal(mod.status,200,JSON.stringify(mod));assert.deepEqual(mod.data.items.map(x=>x.target).sort(),[post,comment].sort());assert.ok(!JSON.stringify(mod.data).includes('PRIVATE'));
 const decision={kind:'post',target:priv,hidden:true,reason:'spam',confirmed:true};assert.equal((await admin('moderation',r,'POST',decision)).status,404);assert.equal((await admin('moderation',r,'POST',{...decision,target:post})).status,200);assert.equal((await db.query('SELECT deleted FROM nh_social_posts WHERE id=?',[post])).rows[0].deleted,0);
 assert.equal((await db.query("SELECT hidden FROM fv_public_moderation WHERE kind='post' AND target=?",[post])).rows[0].hidden,1);
 const revoke=await admin('roles/change',owner,'POST',{owner:r.id,role:'reviewer',enabled:false,confirmed:true,password:PASSWORD,code:totpAt(seed,step()+1)});assert.equal(revoke.status,200,JSON.stringify(revoke));assert.equal((await admin('moderation',r)).status,403);assert.equal((await call('/api/session',r.token)).status,200);
});
test('Actual coupon receipts are private and aggregate revenue remains zero without payment provider',async t=>{
 const {admin,member,register,owner}=await harness(t),a=await register('customer',102),b=await register('other',103);
 const free={code:'FULLFREE10',kind:'percent',value:100,expiresAt:iso(86400000),maxUses:1,eligibility:'all'};
 assert.equal((await admin('coupons',owner,'POST',free)).status,201);assert.equal((await member('redeem',a,'POST',{code:free.code})).status,200);const receipts=await member('receipts',a);assert.equal(receipts.data.items[0].totalPaise,0);assert.equal(receipts.data.items[0].discountPaise,1000);assert.deepEqual((await member('receipts',b)).data.items,[]);
 assert.equal((await admin('coupons/edit',owner,'PUT',{code:free.code,maxUses:2,expiresAt:iso(172800000),enabled:true,value:50})).status,409);
 assert.equal((await admin('coupons/edit',owner,'PUT',{code:free.code,maxUses:2,expiresAt:iso(172800000),enabled:true})).status,200);
 const p=await admin('catalogue',owner,'POST',plan),id=p.data.item.id;await admin('catalogue/'+id+'/publication',owner,'POST',{status:'published',version:1,confirmed:true});assert.equal((await member('catalogue',a)).data.items[0].sessions.length,1);assert.equal((await member('catalogue',b)).data.items[0].sessions.length,0);
 const analytics=await admin('membership-analytics',owner);assert.equal(analytics.data.metrics.verifiedRevenuePaise,0);assert.equal(analytics.data.days.length,30);assert.equal((await admin('coupon-utilization',owner)).data.items[0].activations,1);
});
