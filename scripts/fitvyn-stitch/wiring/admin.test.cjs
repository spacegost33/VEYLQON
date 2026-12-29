'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const sourceDir=process.env.FITVYN_STITCH_SOURCE||path.resolve(__dirname,'../../../../fitvyn-stitch-source/stitch_fitness_app_android_dashboard');
const wire=fs.readFileSync(path.resolve(__dirname,'admin.js'),'utf8');
const source=n=>fs.readFileSync(process.env.FITVYN_ADMIN_COMPILED?path.join(process.env.FITVYN_ADMIN_COMPILED,String(n),'index.html'):path.join(sourceDir,fs.readdirSync(sourceDir).find(s=>s.startsWith('admin_'+String(n-200).padStart(2,'0')+'.')),'code.html'),'utf8');
const scrub=s=>s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'').replace(/\son[a-z]+=(?:"[^"]*"|'[^']*')/gi,'').replace(/<\/head>/i,'<style>.hidden{display:none!important;}body{visibility:hidden}</style></head>');
const end=new Date(Date.now()+15*60000).toISOString(),start=new Date(Date.now()-86400000).toISOString(),future=new Date(Date.now()+86400000*3).toISOString();
const plan={pricePaise:1000,periodDays:30,enabled:true,currency:'INR'};
const coupon={code:'TEST100',kind:'percent',value:100,uses:3,maxUses:10,activations:3,discountPaise:3000,enabled:true,expiresAt:future,eligibility:'all'};
const train={id:'plan-1',title:'Verified training plan',description:'Real description',goal:'5 km',sport:'Run',weeks:4,sessions:[{week:1,day:2,title:'Easy session',minutes:30,distanceKm:3,intensity:'Easy',instructions:'Easy effort'}],status:'published',version:1};
const challenge={id:'challenge-1',title:'Verified challenge',description:'Public rules',sport:'Run',kind:'Challenge',metric:'distanceKm',target:50,startsAt:start,endsAt:future,status:'published',version:1,participants:8};
const m={activeMembers:3,totalActivations:4,verifiedRevenuePaise:0};
const perms=['overview','billing','training','challenges','moderation','diagnostics','audit','admins'];
const responses={
 'access':{admin:true,status:'active',mfaVerified:true,mfaExpiresAt:end,role:'owner'},
 'services':{services:[{id:'fitvyn',available:true,role:'owner',permissions:perms}]},
 'dashboard':{plan,metrics:m,paymentsEnabled:false},
 'plan':{plan},'coupons':{items:[coupon]},'coupon-utilization':{items:[coupon]},
 'membership-analytics':{metrics:m,days:[{day:'2026-12-29',activations:3,verifiedRevenuePaise:0,discountPaise:3000}]},
 'catalogue':{items:[train]},'catalogue/plan-1':{item:train},
 'challenges':{items:[challenge]},'challenges/challenge-1':{item:challenge},
 'moderation':{items:[{target:'post1',kind:'post',excerpt:'Visible public excerpt',created:start,reports:2,hidden:false,reason:'spam'}]},
 'diagnostics':{status:'ready',checkedAt:start,database:'reachable',databaseProbeMs:4,payments:'not_configured',mfaConfigured:true},
 'audit':{items:[{id:'event1',actor:'operator-1',action:'plan_changed',detail:{code:'TEST100'},created:start}]},
 'roles':{items:[{owner:'admin-owner',role:'owner',status:'active',enabled:true,created:start,activated:start},{owner:'admin-2',role:'reviewer',status:'active',enabled:true,created:start}]},
 'verify':{admin:true,mfaVerified:true},'lock':{ok:true}
};
(async()=>{
 const {JSDOM}=require(process.env.JSDOM_MODULE||'jsdom');
 let dom,window,document,errors=[];
 async function boot(n,params={},extra={}){
   dom?.window.close();
   errors=[];
   dom=new JSDOM(scrub(source(n)),{runScripts:'outside-only',url:'https://example.invalid/admin.html'});
   window=dom.window;document=window.document;
   window.calls=[];window.nav=[];window.toasts=[];
   const fixtures={...responses,...extra};
   window.FV={screen:n,params,
      api:async(p,m='GET',body)=>{window.calls.push({p,m,body});if(p==='/api/login')return {user:{email:'admin@example.com'}};const key=p.replace('/api/health/admin/','').split('?')[0];if(m!=='GET'&&fixtures[key+' '+m])return fixtures[key+' '+m];if(!(key in fixtures))throw Error('Unexpected mock API '+key);return fixtures[key];},
      go:(n,p={})=>window.nav.push({n,p}),toast:t=>window.toasts.push(t),setTheme:t=>document.documentElement.classList.toggle('dark',t==='dark'),ready:()=>{document.body.style.visibility='visible';window.fvReady=true;}};
   window.addEventListener('error',e=>errors.push(e.message));
   window.eval(wire);
   await new Promise(r=>setTimeout(r,25));
 }
 function plainVisible(el=document.body){if(el.nodeType===3)return el.nodeValue;if(el.nodeType!==1)return '';if(el.hidden||el.classList.contains('hidden')||el.tagName==='STYLE'||el.tagName==='SCRIPT')return '';return Array.from(el.childNodes).map(plainVisible).join(' ');}
 for(let n=201;n<=218;n++){
   const p=n===208||n===209?{code:'TEST100'}:n===211?{id:'plan-1'}:n===213?{id:'challenge-1'}:{};
   await boot(n,p);
   assert.deepEqual(errors,[],n+' page errors');
   const result={body:plainVisible(),visible:document.body.style.visibility,nav:window.nav,toasts:window.toasts,calls:window.calls};
   assert.equal(window.fvReady,true,n+' did not acknowledge runtime readiness');
   if(result.visible!=='visible')throw Error(n+' failed to reveal: '+JSON.stringify(result.nav)+' '+JSON.stringify(result.toasts)+' '+JSON.stringify(result.calls));
   for(const fake of ['18,420','₹18.42L','₹18,42,000','A. Mehta','Monsoon 100K Run','N. Kulkarni','TRN-10K-V3','RPT-4812','99.99%'])assert(!result.body.includes(fake),n+' leaked '+fake);
   if(n>201) assert(result.calls.some(x=>x.p.endsWith('/access')),n+' missing MFA check');
   if(n===203)assert(result.body.includes('Current active memberships'));
   if(n===207)assert(result.body.includes('TEST100'));
   if(n===210)assert(result.body.includes('Verified training plan'));
   if(n===212)assert(result.body.includes('Verified challenge'));
   if(n===216)assert(result.body.includes('plan_changed'));
   console.log('OK',n);
 }
 await boot(203,{}, {access:{admin:true,status:'active',mfaVerified:false}});
 assert.equal(document.body.style.visibility,'hidden');assert.equal(window.nav[0].n,201);assert.equal(window.calls.length,1);
 await boot(201);
 document.querySelector('input[type=email]').value='admin@example.com';document.querySelector('#pw-input').value='test-password-12';document.querySelector('button[type=submit]').click();await new Promise(r=>setTimeout(r,25));
 document.querySelector('[aria-label="6-digit MFA code"]').value='123456';document.querySelector('#panel-mfa a').click();await new Promise(r=>setTimeout(r,25));
 assert.equal(window.nav[0].n,202);assert(window.calls.some(x=>x.p.endsWith('/verify')&&x.body.code==='123456'));
 await boot(204,{}, {services:{services:[{id:'fitvyn',available:true,role:'reviewer',permissions:['overview','moderation']}]}});
 assert.equal(window.nav[0].n,202);
 // Pricing: a real step-up must occur before the mutation.
 await boot(206,{}, {'plan PUT':{plan:{...plan,pricePaise:2500}}});
 const number=document.querySelectorAll('form input[type=number]');number[0].value='25';number[1].value='30';
 Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Publish with MFA').click();
 await new Promise(r=>setTimeout(r,10));
 const dialog=document.querySelector('dialog');
 dialog.querySelector('input[type=password]').value='test-password-12';
 dialog.querySelector('input[inputmode=numeric]').value='234567';
 dialog.querySelector('form').dispatchEvent(new window.Event('submit',{cancelable:true,bubbles:true}));
 await new Promise(r=>setTimeout(r,25));
 const verifyIndex=window.calls.findIndex(x=>x.p.endsWith('/verify')&&x.m==='POST'),changeIndex=window.calls.findIndex(x=>x.p.endsWith('/plan')&&x.m==='PUT');
 assert(verifyIndex>=0&&changeIndex>verifyIndex);assert.equal(window.calls[changeIndex].body.pricePaise,2500);
 // Coupon create asks actual expiry and uses integer amounts.
 await boot(208,{}, {'coupons POST':{coupon}});
 const getField=l=>Array.from(document.querySelectorAll('form label')).find(e=>e.querySelector('span')?.textContent===l)?.querySelector('input,select,textarea');
 getField('Coupon Code').value='TESTNEW';getField('Value').value='100';getField('Max Total Uses').value='20';getField('Expiry date').value=future.slice(0,10);
 Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Activate Coupon').click();await new Promise(r=>setTimeout(r,25));
 const newCoupon=window.calls.find(x=>x.p.endsWith('/coupons')&&x.m==='POST');assert.equal(newCoupon.body.code,'TESTNEW');assert.equal(newCoupon.body.value,100);assert(newCoupon.body.expiresAt);
 // Moderation is visibility-only, not deletion or account mutation.
 await boot(214,{}, {'moderation POST':{ok:true}});
 Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Hide public content').click();await new Promise(r=>setTimeout(r,10));
 document.querySelector('dialog form').dispatchEvent(new window.Event('submit',{cancelable:true,bubbles:true}));await new Promise(r=>setTimeout(r,25));
 const decision=window.calls.find(x=>x.p.endsWith('/moderation')&&x.m==='POST');assert.equal(decision.body.kind,'post');assert.equal(decision.body.hidden,true);assert.equal(decision.body.confirmed,true);
 dom.window.close();console.log('24 authentic page/API/Gate and mutation checks passed');
})().catch(e=>{console.error(e);process.exit(1);});
