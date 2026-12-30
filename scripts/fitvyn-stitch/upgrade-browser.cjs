'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const repo=path.resolve(__dirname,'../..'),generated=path.join(repo,'apps/health-mobile/src/stitch-generated');
function exported(p){return JSON.parse(fs.readFileSync(p,'utf8').split('\n').find(l=>l.startsWith('export default ')).slice(15,-1))}
const common=Object.fromEntries(fs.readFileSync(path.join(generated,'common.js'),'utf8').split('\n').filter(l=>l.startsWith('export const ')).map(l=>{let i=l.indexOf('=');return [l.slice(13,i),JSON.parse(l.slice(i+1,-1))]}));
const assets=exported(path.join(generated,'assets.js'));
function screen(n){return exported(path.join(generated,'screen-'+String(n).padStart(3,'0')+'.js')).replace(/__FV_ASSET_([a-f0-9]{64})__/g,(_,k)=>assets[k]).replace('<!--FV-COMMON-STYLE-->',()=>'<style>'+common.css+'</style>').replace('<!--FV-RUNTIME-->',()=>'<script>'+common.runtime.replace(/<\/script/gi,'<\\/script')+'</script><script>'+(n<=55?common.core:common.advanced).replace(/<\/script/gi,'<\\/script')+'</script>')}
(async()=>{
 await import(path.join(repo,'tests/test-env.mjs'));const {start}=await import(path.join(repo,'server/index.js'));const {htmlWithBootstrap,apiDetails}=await import(path.join(repo,'apps/health-mobile/src/stitch-host-model.mjs'));const {profileQr}=await import(path.join(repo,'apps/health-mobile/src/fitvyn-qr.mjs'));const server=await start(0);
 const base='http://127.0.0.1:'+server.port;let browser,token,user,nav,navParams,awake=false,scanned=false,saved=false;const errors=[];
 const xml='<gpx><trkpt lat="12" lon="77"><time>2026-01-01T00:00:00Z</time></trkpt><trkpt lat="12.1" lon="77.1"><time>2026-01-01T00:01:00Z</time></trkpt></gpx>';
 const req=async(p,m='GET',b)=>{const r=await fetch(base+p,{method:m,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(b?{'Content-Type':'application/json'}:{})},...(b?{body:JSON.stringify(b)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||r.status);return d};
 try{
 const r=await req('/api/mobile/register','POST',{name:'Upgrade Runner',email:'upgrade-runner@example.test',username:'upgraderunner',phone:'+919999936012',dob:'2001-01-01',gender:'Prefer not to say',password:'disposable-upgrade-pass123',confirmPassword:'disposable-upgrade-pass123',timezone:'Asia/Kolkata'});user=r.user;token=r.token;await server.db.query('UPDATE nx2_users SET email_verified=1 WHERE id=?',[user.id]);
 browser=await chromium.launch({executablePath:process.env.FITVYN_CHROMIUM||undefined,headless:true,args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:390,height:884},isMobile:true,hasTouch:true});page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.exposeFunction('bridge',async m=>{try{let data={};if(m.kind==='navigate'){nav=m.screen;navParams=m.params}
 if(m.kind==='api'){apiDetails(m.path,m.method);data=await req(m.path,m.method,m.body)}
 if(m.kind==='native'){
  if(m.action==='auth.session')data={user,onboarded:true,verified:true};
  else if(m.action==='file.pickTrack')data={name:'test.gpx',xml};
  else if(m.action==='media.profileQr')data=profileQr(user.id);
  else if(m.action==='media.scanProfileQr'){scanned=true;data={id:user.id}}
  else if(m.action==='media.saveProfileQr'){assert.match(m.payload.base64,/^iVBORw0KGgo/);saved=true;data={saved:true}}
  else if(m.action==='recorder.keepAwake'){if(typeof m.payload.enabled==='boolean')awake=m.payload.enabled;data={enabled:awake}}
  else throw Error('Unexpected native action '+m.action)
 }return {id:m.id,ok:true,data}}catch(e){return {id:m.id,ok:false,error:e.message}}});
 async function render(n,p={}){nav=n;await page.goto('about:blank');const h=htmlWithBootstrap(screen(n),{screen:n,params:p,theme:'light',user,state:{},booting:false}).replace('<head>','<head><script>window.ReactNativeWebView={postMessage(raw){bridge(JSON.parse(raw)).then(r=>window.__fitvynReceive(r))}};</script>');await page.setContent(h);await page.waitForFunction(()=>document.body.style.visibility==='visible');}
 await render(53);const submit=page.locator('button[data-toast="Select a file to import"]');assert.equal(await submit.isDisabled(),true);await page.locator('button[data-toast^="Opening file picker"]').click();await page.waitForFunction(()=>!document.querySelector('button[data-toast="Select a file to import"]').disabled);assert.match(await page.locator('main').innerText(),/2 timed points/);await submit.click();await page.waitForFunction(()=>document.querySelector('main').innerText.includes('Saved in your private import archive'));assert.equal((await req('/api/health/imports')).items.length,1);
 await render(69);await page.locator('#g-brand').fill('Test runner shoe');await page.locator('#g-limit').fill('500');await page.locator('#def-toggle').click();assert.equal(await page.locator('#def-toggle').getAttribute('aria-checked'),'true');await page.getByRole('button',{name:'Save Gear'}).click();for(let i=0;i<30&&nav!==68;i++)await new Promise(r=>setTimeout(r,100));assert.equal(nav,68);assert.equal((await req('/api/health/fitvyn/gear')).items[0].isDefault,true);
 await render(22);assert.ok(await page.locator('#qr-panel-code svg path').count());await page.getByRole('button',{name:'Save QR card'}).click();for(let i=0;i<30&&!saved;i++)await new Promise(r=>setTimeout(r,100));assert.equal(saved,true);await page.locator('#qr-tab-scan').click();await page.getByRole('button',{name:'Scan QR with camera'}).click();for(let i=0;i<30&&!scanned;i++)await new Promise(r=>setTimeout(r,100));assert.ok(scanned);for(let i=0;i<30&&nav!==73;i++)await new Promise(r=>setTimeout(r,100));assert.equal(nav,73);assert.equal(navParams.id,user.id);
 await render(44);await page.locator('[data-setting="Keep Screen Awake"]').click();for(let i=0;i<30&&!awake;i++)await new Promise(r=>setTimeout(r,100));assert.equal(awake,true);
 await render(111);assert.equal(await page.locator('input[type=checkbox]').isChecked(),true);await page.locator('input[type=checkbox]').uncheck();for(let i=0;i<30&&awake;i++)await new Promise(r=>setTimeout(r,100));assert.equal(awake,false);
 assert.deepEqual(errors,[]);console.log('Compiled Stitch browser integration: import/preview/commit, default gear, QR render/save/scan navigation, persistent keep-awake controls passed. Native device actions mocked; HTTP and QR generation real.');
 }finally{await browser?.close();await server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
