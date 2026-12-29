'use strict';const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
const repo=path.resolve(__dirname,'../..');
(async()=>{
const {start}=await import(path.join(repo,'server/index.js'));const {secret,digest,now}=await import(path.join(repo,'server/core/util.js'));const {totpAt}=await import(path.join(repo,'server/products/health/fitvyn-membership.js'));
process.env.VEYLQON_FITVYN_MFA_KEY='54'.repeat(32);
const app=await start(0),base='http://127.0.0.1:'+app.port,pass='Admin-Disposable-Password-123';let b;
try{
 const call=async(p,t,m='GET',body)=>{const r=await fetch(base+p,{method:m,headers:{...(t?{Authorization:'Bearer '+t}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();assert.ok(r.ok,JSON.stringify(data));return data};
 const account=await call('/api/mobile/register',null,'POST',{email:'stitch-admin@example.test',password:pass,confirmPassword:pass,name:'Stitch Admin Test',username:'stitch_admin_test',phone:'+919999991235',dob:'2000-01-01',gender:'Prefer not to say',timezone:'Asia/Kolkata'});await app.db.query('UPDATE nx2_users SET email_verified=1 WHERE id=?',[account.user.id]);
 const enrollment=secret();await app.db.query('INSERT INTO fv_admin_bootstrap VALUES(?,?,?)',[1,account.user.id,now()]);await app.db.query('INSERT INTO fv_admin_members(owner,status,origin,created,invite_hash,invite_expires) VALUES(?,?,?,?,?,?)',[account.user.id,'pending','sql',now(),digest(enrollment),new Date(Date.now()+86400000).toISOString()]);
 const setup=await call('/api/health/admin/enroll/start',account.token,'POST',{password:pass,enrollmentToken:enrollment});
 let bits=0,buffer=0,out=[];for(const c of setup.secret){buffer=(buffer<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);bits+=5;if(bits>=8){bits-=8;out.push((buffer>>>bits)&255)}}const seed=Buffer.from(out);
 await call('/api/health/admin/enroll/finish',account.token,'POST',{code:totpAt(seed,Math.floor(Date.now()/30000)-1),enrollmentToken:enrollment});
 b=await chromium.launch({executablePath:process.env.FITVYN_CHROMIUM||undefined,args:[],headless:true});
 const page=await b.newPage({viewport:{width:1440,height:950}});let errs=[];page.on('pageerror',e=>errs.push(String(e)));
 await page.goto(base+'/fitvyn-admin/203/index.html',{waitUntil:'commit',timeout:60000});
 await page.waitForURL('**/fitvyn-admin/201/index.html',{timeout:60000,waitUntil:'commit'});
 await page.locator('#panel-login input[type=email]').fill('stitch-admin@example.test');await page.locator('#pw-input').fill(pass);
 await page.locator('#panel-login button[type=submit]').click();
 await page.locator('#panel-mfa input[aria-label="6-digit MFA code"]').waitFor({state:'visible',timeout:30000});
 await page.locator('#panel-mfa input[aria-label="6-digit MFA code"]').fill(totpAt(seed,Math.floor(Date.now()/30000)));
 await page.locator('#panel-mfa a').click();
 await page.waitForURL('**/fitvyn-admin/202/index.html',{timeout:60000,waitUntil:'commit'});
 await page.waitForFunction(()=>document.body?.style.visibility==='visible',{},{timeout:60000});
 await page.goto(base+'/fitvyn-admin/203/index.html',{waitUntil:'commit',timeout:60000});
 await page.waitForFunction(()=>document.body.style.visibility==='visible',{},{timeout:60000});
 const body=await page.locator('body').innerText();assert.ok(!/18,420|₹18.42L|99.4%|486/.test(body),body.slice(0,2000));assert.equal(errs.length,0,JSON.stringify(errs));await page.screenshot({path:'./qa-admin-overview.png'});
 console.log('REAL browser admin direct-page unauthenticated redirect, actual cookie login, server-side TOTP, service selector, aggregate dashboard passed.');
}finally{if(b)await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
