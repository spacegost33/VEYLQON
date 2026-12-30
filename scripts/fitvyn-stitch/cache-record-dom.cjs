'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require(process.env.FITVYN_JSDOM||'jsdom');
const here=__dirname,gen=path.join(here,'../../apps/health-mobile/src/stitch-generated');
const source=n=>JSON.parse(fs.readFileSync(path.join(gen,'screen-'+String(n).padStart(3,'0')+'.js'),'utf8').split('\n').find(x=>x.startsWith('export default ')).slice(15,-1));
const runtime=fs.readFileSync(path.join(here,'runtime.js'),'utf8');
const user={id:'11111111-1111-4111-8111-111111111111',name:'Verified Runner',username:'runner'};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(cond){for(let n=0;n<150;n++){if(cond())return;await wait(15)}throw Error('Timed out waiting for Fitvyn state')}
function make(n,respond,params={}){
 const dom=new JSDOM(source(n),{runScripts:'outside-only',pretendToBeVisual:true,url:'https://fitvyn.local/'}),w=dom.window,d=w.document,calls=[];
 w.__FV_BOOT={screen:n,params,theme:'light',themePreference:'light',state:{},user};
 w.matchMedia=()=>({matches:false,addEventListener(){}});w.confirm=()=>true;
 w.ReactNativeWebView={postMessage(raw){const m=JSON.parse(raw);calls.push(m);
   Promise.resolve().then(()=>respond(m)).then(out=>{if(out!==null&&w.__fitvynReceive)w.__fitvynReceive({id:m.id,ok:true,...(out.cache?out:{data:out})})}).catch(e=>{if(w.__fitvynReceive)w.__fitvynReceive({id:m.id,ok:false,error:e.message})});
 }};
 w.eval(runtime);w.eval(fs.readFileSync(path.join(here,'wiring',n<=55?'core.js':'advanced.js'),'utf8'));
 return {w,d,calls,close:()=>w.close()};
}
const summary=(distance)=>({totals:{distance,minutes:42,activities:3},streak:{current:4},days:[]});
function apiFixture(m,pathRef){
 if(m.action==='auth.session')return {user,verified:true,onboarded:true};
 if(m.kind==='state'||m.kind==='navigate')return {};
 if(m.path?.includes('fitvyn/summary')){pathRef.value=m.path;return {data:summary(5),cache:{path:m.path,state:'refreshing',age:30000}}}
 if(m.path?.includes('fitvyn/goals'))return {items:[]};
 if(m.path?.includes('fitvyn/activities'))return {items:[]};
 if(m.path?.includes('fitvyn/training'))return {plan:null};
 if(m.path?.includes('inbox/notifications'))return null; // never answered, must not block Home
 if(m.path?.includes('social/profile/'))return {profile:{name:user.name,username:user.username,followers:3,follows:2,activities:[]}};
 if(m.path?.includes('membership'))return null; // must not block profile
 return {};
}
(async()=>{
 let o,ref={value:null};
 try{
  o=make(11,m=>apiFixture(m,ref));await until(()=>o.d.body.style.visibility==='visible');
  assert.match(o.d.body.textContent,/5\.0/);assert.match(o.d.body.textContent,/Verified/);assert.ok(ref.value);
  const original=o.d.querySelector('main');o.w.__fitvynFresh({path:ref.value,ok:true,changed:true,data:summary(8)});
  assert.equal(o.d.querySelector('main'),original);assert.match(o.d.body.textContent,/8\.0/);
  assert.equal(o.d.body.textContent.includes('Updating saved data…'),false);
  o.close();ref={value:null};
  o=make(102,m=>apiFixture(m,ref));await until(()=>o.d.body.style.visibility==='visible');
  assert.match(o.d.body.textContent,/Verified Runner/);assert.ok(ref.value);
  o.w.__fitvynFresh({path:ref.value,ok:true,changed:true,data:summary(9)});
  assert.match(o.d.body.textContent,/9\.00 km/);o.close();
  let saved=null;
  o=make(45,m=>{if(m.action==='recorder.settings'){if(m.payload?.settings){saved=m.payload.settings;return saved}return {autoPause:false,countdown:3,metrics:['Elapsed Time','Distance','Avg Pace','Elevation']}}if(m.kind==='navigate')return {};return {}},{returnTo:40});
  await until(()=>o.d.body.style.visibility==='visible');
  o.d.querySelector('[data-metric="Distance"]').click();await wait(20);o.d.querySelector('[data-metric="Current Pace"]').click();await wait(20);
  assert.equal(o.d.querySelector('[data-metric="Current Pace"]').getAttribute('aria-pressed'),'true');
  [...o.d.querySelectorAll('button')].find(e=>e.textContent.trim()==='Apply Layout').click();
  await until(()=>!!saved);assert.deepEqual(saved.metrics,['Elapsed Time','Avg Pace','Elevation','Current Pace']);
  await until(()=>o.calls.some(m=>m.kind==='navigate'&&m.screen===40));
  console.log('PASS: cached Home opens without pending notifications; in-place Home and profile update; persistent metric control changes selected metrics and returns to recording.');
 }finally{o?.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
