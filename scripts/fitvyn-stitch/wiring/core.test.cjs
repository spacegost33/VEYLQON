'use strict';
const {JSDOM}=require(process.env.FITVYN_JSDOM||'jsdom'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=process.env.FITVYN_STITCH_SOURCE||path.resolve(__dirname,'../../../../fitvyn-stitch-source/stitch_fitness_app_android_dashboard');
const code=fs.readFileSync(path.join(__dirname,'core.js'),'utf8');
const original=n=>fs.readFileSync(path.join(base,fs.readdirSync(base).find(s=>s.startsWith(String(n).padStart(2,'0')+'._')),'code.html'),'utf8');
const strip=s=>s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'').replace(/\sonclick=/gi,' data-fv-original-click=').replace(/<\/head>/i,'<style>.hidden{display:none!important}body{visibility:hidden}</style></head>');
const athlete={id:'user-1',name:'Real Athlete',username:'real.athlete',email:'real@example.com'};
const route={id:'route-1',owner:athlete.id,title:'Actual Route',sport:'Run',type:'Track',visibility:'Private',distance:2.5,seconds:900,points:[{lat:12.11,lon:77.11},{lat:12.12,lon:77.12}]};
const draft={id:'draft-1',type:'Run',date:'2026-12-28',title:'Actual Activity'};
const snapshot={draft,elapsedMs:450000,distanceKm:1.5,pace:'5:00 /km',points:route.points,running:true,elevationGainMeters:14};
const receipt={sessionId:'activity-1',sport:'Run',title:'Actual Activity',distanceKm:1.5,minutes:7.5,synced:true,quote:'Keep it up'};
const goal={id:'goal-1',title:'Actual Goal',sport:'Run',metric:'distance',target:10,period:'week',active:true,revision:1};
const item={id:'activity-1',title:'Actual Activity',type:'Run',date:'2026-12-28',distance:1.5,minutes:7.5};
const summary={start:'2026-12-28',end:'2027-01-03',totals:{distance:1.5,minutes:7.5,activities:1},days:[{date:'2026-12-28',distance:1.5,minutes:7.5,activities:1}],streak:1};
(async()=>{
let dom,win;let failures=[],errors=[],warn=[];
async function boot(n,params={},options={}){
 errors=[];warn=[];
 if(dom)dom.window.close();dom=new JSDOM(strip(original(n)),{runScripts:'outside-only',url:'https://fitvyn.test/'});win=dom.window;win.addEventListener('error',e=>errors.push(e.message));win.console.warn=(...args)=>warn.push(args.join(' '));
 win.eval('('+(({n,params,options,athlete,route,draft,snapshot,receipt,goal,item,summary})=>{
  window.calls=[];window.nav=[];window.toasts=[];window.mem={};window.confirm=()=>true;
  const api=async(path,method='GET',body)=>{calls.push({path,method,body});if(options.fail)throw Error('Offline');if(options.empty){if(path.includes('/summary'))return {...summary,totals:{distance:0,minutes:0,activities:0},days:[],streak:0};if(path.includes('/goals')||path.includes('/activities')||path.includes('/notifications'))return {items:[]};if(path.includes('/training'))return {}}if(path.includes('/goals'))return method==='GET'?{items:[goal]}:{item:goal};if(path.includes('/summary'))return summary;if(path.includes('/activities'))return {items:[item]};if(path.includes('/training'))return {today:{date:'2026-12-29',title:'Actual Workout',minutes:30,distanceKm:3,sport:'Run',instructions:'Warm up'}};if(path.includes('/preferences'))return {settings:{},revision:0};if(path.includes('/notifications'))return {items:[{id:'notification-1',kind:'message',body:'Real notification',created:'2026-12-28',actor_name:'Athlete',actor:'peer-1'}]};if(path.includes('/requests'))return {items:[]};if(path.includes('/conversations'))return {items:[{peer:'peer-1',peer_name:'Actual Peer',body:'Actual message',created:'2026-12-28',pinned:false}]};if(path.includes('/threads/'))return {items:[{id:'message-1',sender:'peer-1',body:'Actual message',created:'2026-12-28'}]};if(path.includes('/social/feed'))return {items:[{id:'post-1',owner:'peer-1',author:'Actual Peer',body:'Actual post',created:'2026-12-28',activity:item,likes:1,comments:1}]};if(path.includes('/people')||path.includes('/suggested'))return {items:[{id:'peer-1',name:'Actual Peer',username:'peer1',city:'Actual City'}]};if(path.includes('/follow/'))return {state:'following'};if(path.includes('/clubs'))return {items:[{id:'club-1',name:'Actual Club'}]};if(path.includes('/routes/discover')||path.endsWith('/routes')&&method==='GET')return {items:[route]};if(path.includes('/routes/'))return {route};if(path.includes('/records'))return item;if(path.includes('/imports'))return {preview:{points:10}};return {ok:true}};
  const native=async(action,payload={})=>{calls.push({action,payload});if(action==='auth.session')return {user:athlete,verified:true,onboarded:true,initialScreen:11};if(action.startsWith('auth.'))return {user:athlete,verified:true,onboarded:true,initialScreen:11};if(action==='recorder.save')return {receipt,pendingCount:0};if(action==='recorder.discard')return {discarded:true};if(action==='recorder.sync')return {pendingCount:0};if(action.startsWith('recorder.'))return snapshot;if(action==='location.request')return {servicesEnabled:true,foreground:'granted',background:'granted'};if(action==='location.current')return {latitude:12.11,longitude:77.11,accuracy:8};if(action==='location.search')return {items:[{latitude:12.1,longitude:77.1}]};return {}};
  window.FV={screen:n,params,api,native,go:(screen,params={})=>nav.push({screen,params}),back:()=>nav.push({screen:'back'}),toast:t=>toasts.push(t),state:(k,v)=>v===undefined?mem[k]:(mem[k]=v),setTheme:()=>{},ready:()=>{document.body.style.visibility='visible';window.ready=true}};
  window.ready=false;
 }).toString()+')('+JSON.stringify({n,params,options,athlete,route,draft,snapshot,receipt,goal,item,summary})+')');
 win.eval(code);for(let i=0;i<100&&!win.ready;i++)await new Promise(r=>setTimeout(r,10));assert(win.ready,'not ready');
}
for(let n=1;n<=55;n++){
const params=n===7?{email:athlete.email,reset:true}:n===14||n===15?{id:goal.id}:n===20?{q:'Actual'}:n===24?{peer:'peer-1',name:'Actual Peer'}:n===29?{coord:route.points[0]}:[30,34,35].includes(n)?{routeId:route.id}:n===31?{points:route.points}:n===50||n===51?{receipt}: {};
try{await boot(n,params);const result=win.eval('({body:document.body.textContent, nav,toasts,calls,inputs:[...document.querySelectorAll("input")].map(e=>e.value)})');
 if(errors.length||warn.length)throw Error(JSON.stringify({errors,warn,result:result.body.slice(0,200)}));
 if(n<=7&&result.inputs.some(x=>/aarav|482910|Fitvyn2026|98765/i.test(x)))throw Error('demonstration auth values');
 if(n===11)assert(result.body.includes('Actual Activity'));
 if(n===12)assert(result.body.includes('1.50 km'));
 if(n===15)assert(result.inputs.includes('Actual Goal'));
 if(n===17)assert(result.body.includes('Actual Peer'));
 if(n===18)assert(result.body.includes('Real notification'));
 if(n===20)assert(result.body.includes('Actual Peer'));
 if(n===23)assert(result.body.includes('Actual message'));
 if(n===24)assert(result.body.includes('Actual message'));
 if(n===29||n===30||n===33)assert(result.body.includes('Actual Route'));
 if(n===40)assert(result.body.includes('1.50 km'));
 if(n===51)assert(result.body.includes('Actual Activity'));
 console.log('OK',n);
}catch(e){failures.push(n+': '+e.message);console.error(failures.at(-1))}
}
const fill=(s,v)=>{win.document.querySelector(s).value=v};const click=s=>win.document.querySelector(s).click();const delay=()=>new Promise(r=>setTimeout(r,30));const nav=()=>win.nav.at(-1);
await boot(3);fill('#email-input','real@example.com');fill('#password-input','test-password-12');win.document.querySelector('#login-form').dispatchEvent(new win.Event('submit',{cancelable:true,bubbles:true}));await delay();assert.equal(nav()?.screen,11);
await boot(36);click('[data-sport=Walking]');click('#continue-btn');await delay();assert.equal(nav()?.params.sport,'Walk');
await boot(40);click('[data-toast="Activity paused"]');await delay();assert.equal(nav()?.screen,41);
await boot(48);click('[data-toast="Saving activity..."]');await delay();assert.equal(nav()?.screen,51);
await boot(12,{}, {fail:true});assert(win.document.querySelector('main').textContent.includes('Could not load live data'));
await boot(11,{}, {empty:true});let goalCard=win.document.querySelector('main > section:nth-child(2) article');assert.equal(goalCard.querySelector('.tabular-nums').textContent,'0.0');assert(goalCard.innerText===undefined||!goalCard.innerText.includes('40 km'));assert(goalCard.textContent.includes('No active goal yet'));assert(goalCard.querySelector('[role=progressbar]').hidden);assert.equal(goalCard.querySelector('.liquid-progress-fill').style.width,'0%');assert(win.document.querySelector('header a[aria-label*="profile"] span').textContent);assert(!win.document.querySelector('header a[aria-label*="profile"] img'));assert(win.document.querySelector('header button[aria-label=Notifications] span.absolute').hidden);assert(win.document.querySelector('main > section:first-child img'));assert(!win.document.querySelector('main > section:first-child img').hidden);
await boot(12,{}, {empty:true});assert.equal(win.document.querySelector('#total-dist').textContent,'0.00 km');assert(win.document.querySelector('#chart-bars').textContent.includes('No recorded activity'));
await boot(13,{}, {empty:true});assert(win.document.querySelector('main > section:first-child .font-display').textContent==='0 days');assert(!win.document.querySelector('.day-btn.bg-success-container,.day-btn.bg-light-secondary-container'));assert(win.document.querySelector('main > section:nth-child(2)').textContent.includes('0 active days'));
await boot(14,{}, {empty:true});assert(win.document.querySelector('main > section:first-child').hidden);assert(!win.document.querySelector('footer').textContent.includes('5.2 km'));assert(win.document.querySelector('main').textContent.includes('No active goal yet'));
await boot(15,{}, {empty:true});assert.equal(win.document.querySelector('#goal-title').value,'');assert.equal(win.document.querySelector('#goal-value').textContent,'5 km');
dom.window.close();assert.deepEqual(failures,[]);console.log('55 screen load + 5 workflow + 5 empty data tests passed');
})().catch(e=>{console.error(e);process.exit(1)});
