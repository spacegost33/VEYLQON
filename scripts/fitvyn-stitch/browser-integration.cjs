'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const repo=path.resolve(__dirname,'../..'),generated=path.join(repo,'apps/health-mobile/src/stitch-generated'),nativeModel=path.join(repo,'apps/health-mobile/src/stitch-host-model.mjs');
function exported(p){const s=fs.readFileSync(p,'utf8'),line=s.split('\n').find(l=>l.startsWith('export default '));return JSON.parse(line.slice(15,-1))}
const common=Object.fromEntries(fs.readFileSync(path.join(generated,'common.js'),'utf8').split('\n').filter(l=>l.startsWith('export const ')).map(l=>{let i=l.indexOf('=');return [l.slice(13,i),JSON.parse(l.slice(i+1,-1))]}));
const assets=exported(path.join(generated,'assets.js'));
function screen(n){let t=exported(path.join(generated,'screen-'+String(n).padStart(3,'0')+'.js'));return t.replace(/__FV_ASSET_([a-f0-9]{64})__/g,(_,k)=>{assert.ok(assets[k]);return assets[k]}).replace('<!--FV-COMMON-STYLE-->',()=>'<style>'+common.css+'</style>').replace('<!--FV-RUNTIME-->',()=>'<script>'+common.runtime.replace(/<\/script/gi,'<\\/script')+'</script><script>'+(n<=55?common.core:common.advanced).replace(/<\/script/gi,'<\\/script')+'</script>')}
(async()=>{
 const {start}=await import(path.join(repo,'server/index.js'));const {apiDetails,htmlWithBootstrap}=await import(nativeModel);
 const server=await start(0),base='http://127.0.0.1:'+server.port;
 const password='Disposabl3-stitch-password';
 let token='',user=null,nav=0,requests=[],errors=[],bridgeErrors=[],lastData={};
 const request=async(p,m='GET',b,t=token)=>{const r=await fetch(base+p,{method:m,headers:{...(t?{Authorization:'Bearer '+t}:{}),...(b!==undefined?{'Content-Type':'application/json'}:{})},...(b!==undefined?{body:JSON.stringify(b)}:{})});const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error||data.message||'HTTP '+r.status),{status:r.status});return data};
 try{
  const r=await request('/api/mobile/register','POST',{name:'Stitch Test Runner',email:'stitchtest@example.test',username:'stitchtestrunner',phone:'+919999991234',dob:'2001-01-01',gender:'Prefer not to say',password,confirmPassword:password,timezone:'Asia/Kolkata'},'');await server.db.query('UPDATE nx2_users SET email_verified=1 WHERE id=?',[r.user.id]);assert.ok(r.user.id);
  const browser=await chromium.launch({executablePath:process.env.FITVYN_CHROMIUM||undefined,args:[],headless:true});
  const page=await browser.newPage({viewport:{width:390,height:884},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base))requests.push(r.url().slice(0,120))});
  await page.exposeFunction('testFitvynNative',async m=>{
   try{
    let data={};
    if(m.kind==='navigate'){nav=m.screen;lastData=m.params;return {id:m.id,ok:true,data:{screen:nav}}}
    if(m.kind==='state')return {id:m.id,ok:true,data:{}};
    if(m.kind==='api'){apiDetails(m.path,m.method);data=await request(m.path,m.method,m.body)}
    if(m.kind==='native'){
      if(m.action==='auth.login'){const r=await request('/api/mobile/login','POST',{...m.payload,remember:false},'');token=r.token;user=r.user;data={user,verified:true,onboarded:true,initialScreen:11}}
      else if(m.action==='auth.session')data={user,verified:!!user,onboarded:!!user,initialScreen:user?11:2};
      else if(m.action==='recorder.status')data={draft:null,points:[],running:false,elapsedMs:0,distanceKm:0,pace:'—',pendingCount:0,gpsWeak:false};
      else if(m.action==='location.status')data={servicesEnabled:true,foreground:{granted:false},background:{granted:false}};
      else if(m.action==='theme.set')data={theme:m.payload.theme};
      else throw Object.assign(Error('Device action not simulated in browser test'),{status:503});
    }
    return {id:m.id,ok:true,data}
   }catch(e){bridgeErrors.push({screen:nav,path:m.path||m.action,error:e.message,status:e.status});return {id:m.id,ok:false,error:e.message,status:e.status}}
  });
  async function render(n,params={},theme='light'){
    nav=n;await page.goto('about:blank');
    const html=htmlWithBootstrap(screen(n),{screen:n,params,theme,user,state:{},booting:false}).replace('<head>','<head><script>window.ReactNativeWebView={postMessage(raw){window.testFitvynNative(JSON.parse(raw)).then(r=>window.__fitvynReceive?.(r))}};</script>');
    await page.setContent(html,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.body?.style.visibility==='visible',{},{timeout:14000});
    assert.ok(!(await page.locator('body').innerText()).includes('Fitvyn could not load this screen. Your saved data is safe.'),'Fallback screen '+n);
    return page.locator('body').innerText();
  }
  await render(3);
  await page.locator('#email-input').fill('stitchtest@example.test');
  await page.locator('#password-input').fill(password);
  await page.locator('#toggle-password-btn').click();assert.equal(await page.locator('#password-input').getAttribute('type'),'text');await page.locator('#toggle-password-btn').click();assert.equal(await page.locator('#password-input').getAttribute('type'),'password');
  await page.screenshot({path:'./qa-login.png'});
  await page.locator('#submit-login-btn').click();for(let attempt=0;attempt<60&&nav!==11;attempt++)await new Promise(r=>setTimeout(r,250));if(nav!==11){console.log('Login bridge',bridgeErrors,'body', (await page.locator('body').innerText()).slice(-900));}assert.equal(nav,11,'real server login routes Home');assert.ok(token);
  for(const n of [11,12,13,14,15,17,18,19,23,26,36,37,40,41,47,48,51,56,65,66,68,70,72,77,83,88,97,98,99,100,101,102,103,105,110,111,112,113,114,115,116,117,118]){
   const text=await render(n);
   if([11,17,56,70,98,101,102].includes(n))assert.ok(!/Aarav Mehta|Priya Nair|18,420|₹18.42L/.test(text),'demo identity/totals at '+n);
   if([11,37,98,102].includes(n))await page.screenshot({path:'./qa-screen-'+n+'.png'});
   console.log('Rendered original screen',n);
  }
  const dark=await render(11,{},'dark');assert.ok(dark);assert.ok(await page.evaluate(()=>document.documentElement.classList.contains('dark')));await page.screenshot({path:'./qa-home-dark.png'});
  assert.equal(errors.length,0,JSON.stringify(errors));
  assert.equal(requests.length,0,'External resource attempted: '+requests.join(','));
  console.log('REAL BROWSER: login to disposable HTTP backend, password toggle, '+(44)+' selected Stitch pages incl dark, no page JS errors or external requests. Native GPS actions simulated only.');
  console.log('Bridge unavailable responses (expected for unconfigured/absent data):',JSON.stringify(bridgeErrors.slice(0,35)));
  await browser.close();
 }finally{await server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
