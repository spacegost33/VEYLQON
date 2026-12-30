import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOnboarding,completeFitvynOnboarding,fitvynPublicLink} from '../src/fitvyn-account-model.mjs';
import {validScreen,apiDetails} from '../src/stitch-host-model.mjs';
import {readFileSync} from 'node:fs';
const user={id:'a123',emailRequired:true,emailVerified:true,timezone:'Asia/Kolkata'};
const callsFixture=()=>{let revision=0;const settings={},privacy={},goals=[],calls=[];let commit=0;
 const request=async(path,token,method,body)=>{assert.equal(token,'session');calls.push([path,method,body]);if(path.endsWith('/preferences')){if(method==='PUT'){assert.equal(body.revision,revision++);Object.assign(settings,body.settings)}return {revision,settings:{...settings}}}if(path.endsWith('/privacy')){assert.equal(method,'PUT');assert.equal(body.futureOnly,true);Object.assign(privacy,body);return {settings:{...privacy}}}if(path.endsWith('/goals')){if(method==='POST'){const item={id:'goal1',...body};goals.push(item);return {item}}return {items:goals}}throw Error('Unexpected call')};
 return {request,calls,settings,privacy,goals,saveLocal:async()=>{commit++},commits:()=>commit};
}
test('explicit onboarding writes chosen sport, private GPS, and real selected target; retry idempotently preserves goal',async()=>{
 const f=callsFixture(),s={user,onboarded:false};assert.equal(validScreen(10,s),true);assert.equal(validScreen(11,s),false);
 const args={payload:{sports:['Running','Walk','Run','Mobility'],goal:'Train for an event',weeklyTarget:35,privacy:'Followers',maskStartEnd:false},user,token:'session',request:f.request,saveLocal:f.saveLocal,checkAccount:()=>true};
 const info=await completeFitvynOnboarding(args);assert.deepEqual(info.sports,['Run','Walk','Workout']);assert.equal(info.maskStartEnd,false);assert.equal(f.settings.onboarded,true);assert.equal(f.privacy.activity_visibility,'Followers');assert.equal(f.privacy.gps_visibility,'Only Me');assert.equal(f.goals.length,1);assert.equal(f.goals[0].target,35);assert.equal(f.commits(),1);
 await completeFitvynOnboarding(args);assert.equal(f.goals.length,1);assert.equal(f.calls.filter(x=>x[0].endsWith('/goals')&&x[1]==='POST').length,1);assert.equal(validScreen(11,{user,onboarded:true}),true);
});
test('skip and untrusted input do not broaden audience or create a goal',()=>{
 const x=buildOnboarding({sport:'Unknown',privacy:'anything',weeklyTarget:-9,secret:'never-store'},user);assert.equal(x.target,null);assert.equal(x.privacy.activity_visibility,'Only Me');assert.equal(x.info.maskStartEnd,true);assert.deepEqual(x.settings.sports,[]);assert.equal(Object.hasOwn(x.info,'secret'),false);
});
test('fresh auth validation, account switch and missing confirmations stop before local completion',async()=>{
 const f=callsFixture();let current=true;const args={user,token:'session',request:f.request,saveLocal:f.saveLocal,checkAccount:()=>current};
 await assert.rejects(completeFitvynOnboarding({...args,user:{...user,emailVerified:false}}),/verify/);assert.equal(f.calls.length,0);
 await assert.rejects(completeFitvynOnboarding({...args,request:async(...a)=>{const r=await f.request(...a);current=false;return r}}),/Account changed/);assert.equal(f.commits(),0);current=true;
 await assert.rejects(completeFitvynOnboarding({...args,request:async(...a)=>a[0].endsWith('/privacy')?{settings:{activity_visibility:'Public'}}:f.request(...a)}),/privacy service/);assert.equal(f.commits(),0);
});
test('password endpoint authorized only for explicit own-account change; public external links are exact and allowlisted',()=>{
 assert.equal(apiDetails('/api/account/password','POST').method,'POST');assert.throws(()=>apiDetails('/api/account/password','GET'));assert.throws(()=>apiDetails('/api/account/delete','POST'));
 assert.equal(fitvynPublicLink('privacy'),'https://veylqon.pages.dev/privacy.html');assert.equal(fitvynPublicLink('terms'),'https://veylqon.pages.dev/terms.html');assert.match(fitvynPublicLink('support'),/^mailto:veylqon\.notification@gmail\.com\?/);for(const k of ['__proto__','constructor','https://evil.example/','file:///secret','javascript:alert(1)'])assert.throws(()=>fitvynPublicLink(k));
});
test('native host uses isolated onboarding action, current-password API, and public link allowlist; no pre-onboarding bridge bypass',()=>{
 const host=readFileSync(new URL('../App.js',import.meta.url),'utf8'),root=new URL('../../../',import.meta.url),core=readFileSync(new URL('scripts/fitvyn-stitch/wiring/core.js',root),'utf8'),advanced=readFileSync(new URL('scripts/fitvyn-stitch/wiring/advanced.js',root),'utf8');
 const s10=core.slice(core.indexOf('case 10:'),core.indexOf('case 11:'));assert.match(s10,/nat\('auth.onboardingComplete'/);assert.doesNotMatch(s10,/await api\(/);assert.match(s10,/(?:foreground\?\.granted|gpsGranted\(s\?\.foreground\))/);assert.match(host,/completeFitvynOnboarding\(\{payload,user:s\.user,token:s\.token,request/);assert.match(host,/Linking\.openURL\(url\)/);assert.match(advanced,/api\('\/api\/account\/password','POST',\{current:values\.current,password:values\.password\}/);assert.doesNotMatch(advanced,/bind\(pw,\(\)=>go\(6/);
});
