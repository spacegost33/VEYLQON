'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require(process.env.FITVYN_JSDOM||'jsdom');
const motion=fs.readFileSync(path.join(__dirname,'motion.js'),'utf8');
const runtime=fs.readFileSync(path.join(__dirname,'runtime.js'),'utf8');
const advanced=fs.readFileSync(path.join(__dirname,'wiring','advanced.js'),'utf8');
const core=fs.readFileSync(path.join(__dirname,'wiring','core.js'),'utf8');
const generated=path.resolve(__dirname,'../../apps/health-mobile/src/stitch-generated');
const source=n=>JSON.parse(fs.readFileSync(path.join(generated,'screen-'+String(n).padStart(3,'0')+'.js'),'utf8').split('\n').find(s=>s.startsWith('export default ')).slice(15,-1)).replace(/__FV_ASSET_[a-f0-9]{64}__/g,'data:image/png;base64,iVBORw0KGgo=');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f){for(let i=0;i<120;i++){if(f())return;await delay(15)}throw Error('Timed out waiting for motion state')}
let dom;
function boot(n,{reduce=false,receipt,respond={},visualTransition=false,html,wire=false}={}){
 dom?.window.close();dom=new JSDOM(html||source(n),{runScripts:'outside-only',url:'https://fitvyn.local/',pretendToBeVisual:true});
 const w=dom.window,d=w.document,calls=[];
 w.__FV_BOOT={screen:n,params:receipt?{receipt}:{},user:{id:'athlete-1',name:'Test Athlete'},state:{},theme:'light',themePreference:'light',reducedMotion:reduce};
 w.matchMedia=()=>({matches:false,addEventListener(){}});w.confirm=()=>true;
 let transitions=0;
 if(visualTransition)d.startViewTransition=fn=>{transitions++;fn();return {finished:Promise.resolve()}};
 w.ReactNativeWebView={postMessage(raw){const m=JSON.parse(raw);calls.push(m);const handler=respond[m.action||m.path]||((input)=>input.action==='theme.set'?{theme:input.payload.theme==='system'?'dark':input.payload.theme,preference:input.payload.theme}:input.path==='/api/health/fitvyn/preferences'?{revision:1,settings:{reduceMotion:reduce}}:{ok:true});Promise.resolve().then(()=>handler(m)).then(data=>{if(!w.closed)w.__fitvynReceive({id:m.id,ok:true,data})}).catch(e=>{if(!w.closed)w.__fitvynReceive({id:m.id,ok:false,error:e.message})})}};
 w.eval(motion);w.eval(runtime);if(wire)w.eval(n<=55?core:advanced);
 return {w,d,calls,transitionCount:()=>transitions};
}
(async()=>{
 try{
  // Loading is honest and no artificial delay; fast actual completion hides it.
  let b=boot(11);await delay(220);assert(b.d.querySelector('.fp-wait'));assert.equal(b.w.getComputedStyle(b.d.querySelector('.fp-wait')).visibility,'visible');assert.equal(b.d.body.style.visibility,'hidden');assert.equal(b.w.getComputedStyle(b.d.querySelector('main')).visibility,'hidden');assert(!b.d.querySelector('.fp-wait').textContent.includes('%'));b.w.FV.ready();assert(!b.d.querySelector('.fp-wait'));assert(b.d.querySelector('.fp-motion-marker[data-mode=gait]'));assert.equal(b.d.querySelectorAll('.fp-motion-marker .fp-shin').length,2);assert(b.d.querySelector('img[alt="3D athletic runner figure in mid-stride"]'));console.log('Delayed loader hides demo content; real ready shows original-slot articulated athlete.');
  b=boot(11);b.w.FV.ready();await delay(220);assert(!b.d.querySelector('.fp-wait'));console.log('Fast cached readiness does not flash a loading view.');
  // A real theme action awaits confirmed native persistence, with click-origin reveal.
  let resolveTheme; b=boot(11,{visualTransition:true,respond:{'theme.set':()=>new Promise(r=>{resolveTheme=r})}});b.w.FV.ready();const target=b.d.querySelector('#fitvyn-theme-toggle'),p=b.w.FV.setTheme('dark',{target,clientX:15,clientY:21,detail:1});await until(()=>resolveTheme);assert(!b.d.documentElement.classList.contains('dark'));assert.equal(b.transitionCount(),0);resolveTheme({theme:'dark',preference:'dark'});await p;assert(b.d.documentElement.classList.contains('dark'));assert.equal(b.transitionCount(),1);assert.equal(b.d.documentElement.style.getPropertyValue('--fp-x'),'15px');assert.equal(b.d.documentElement.style.getPropertyValue('--fp-y'),'21px');assert.equal(b.w.FV.themePreference,'dark');assert.equal(b.calls.filter(x=>x.action==='theme.set').length,1);assert.equal(target.getAttribute('aria-pressed'),'true');console.log('Theme persists before one reveal; click origin and accessibility state correct.');
  b=boot(11,{reduce:true,visualTransition:true});b.w.FV.ready();await b.w.FV.setTheme('dark');assert(b.d.documentElement.classList.contains('dark'));assert.equal(b.transitionCount(),0);assert(b.d.documentElement.classList.contains('fp-motion-reduced'));assert.equal(b.w.getComputedStyle(b.d.querySelector('.fp-motion-marker')).display,'none');console.log('Saved reduced-motion switches immediately and keeps the static authored image.');
  b=boot(11,{respond:{'theme.set':()=>{throw Error('Appearance store denied')}}});b.w.FV.ready();await assert.rejects(b.w.FV.setTheme('dark'),/denied/);assert.equal(b.w.FV.theme,'light');assert(!b.d.documentElement.classList.contains('dark'));console.log('Failed theme persistence leaves original theme intact.');
  b=boot(11);b.w.FV.ready();await b.w.FV.setTheme('dark');assert(b.d.documentElement.classList.contains('fp-theme-fallback'));await delay(260);assert(!b.d.documentElement.classList.contains('fp-theme-fallback'));console.log('Older-WebView fallback cleans itself up.');
  let resolveWrite; b=boot(11,{respond:{'/api/health/fitvyn/gear':()=>new Promise(r=>{resolveWrite=r})}});b.w.FV.ready();const btn=b.d.querySelector('button[aria-label="Messages"]');btn.dataset.fvBound='true';btn.addEventListener('click',()=>b.w.FV.api('/api/health/fitvyn/gear','POST',{}));btn.click();await until(()=>resolveWrite&&btn.querySelector('[data-kind=pending]'));assert.equal(btn.getAttribute('aria-busy'),'true');resolveWrite({ok:true});await until(()=>btn.querySelector('[data-kind=confirmed]'));assert.equal(btn.hasAttribute('aria-busy'),false);await delay(700);assert(!btn.querySelector('.fp-action-indicator'));console.log('Only a real confirmed write shows success; busy and animation cleaned up.');
  b=boot(11,{respond:{'/api/health/fitvyn/gear':()=>new Promise(r=>{resolveWrite=r})}});b.w.FV.ready();const cancel=b.d.querySelector('button[aria-label="Messages"]');cancel.dataset.fvBound='true';cancel.addEventListener('click',()=>b.w.FV.api('/api/health/fitvyn/gear','POST',{}));cancel.click();await until(()=>cancel.querySelector('[data-kind=pending]'));resolveWrite({cancelled:true});await delay(100);assert(!cancel.querySelector('.fp-action-indicator'));assert(!cancel.hasAttribute('aria-busy'));console.log('Cancelled actions do not show a check.');
  b=boot(11);b.w.FV.ready();await b.w.FV.api('/api/health/fitvyn/preferences');assert(!b.d.querySelector('.fp-action-indicator'));console.log('Background preference fetch shows no false operation indicator.');
  b=boot(51,{receipt:{sessionId:'session-1',sport:'Walk',distanceKm:1.2,minutes:15,title:'Actual walk',quote:'Every step counts',synced:false}});b.w.FV.ready();assert(b.d.querySelector('.fp-motion-marker[data-mode=celebrate][data-sport=walk]'));assert(b.d.querySelector('img[alt="3D runner celebrating finished run"]'));b=boot(51);b.w.FV.ready();assert(!b.d.querySelector('.fp-motion-marker'));console.log('Only a real saved receipt triggers bounded celebration art.');
  b=boot(112,{wire:true,visualTransition:true});await until(()=>b.d.body.style.visibility==='visible');const radio=b.d.querySelectorAll('input[type=radio]')[1];radio.checked=true;radio.dispatchEvent(new b.w.Event('change',{bubbles:true}));await until(()=>b.w.FV.theme==='dark');assert.equal(b.calls.filter(x=>x.action==='theme.set').length,1);console.log('Real Settings screen 112 uses one native theme write and updates selected radio.');
  console.log('11 motion workflow checks passed (DOM integration; Android WebView frame performance not measured).');
 }finally{dom?.window.close()}
})().catch(e=>{console.error(e);process.exit(1)});
