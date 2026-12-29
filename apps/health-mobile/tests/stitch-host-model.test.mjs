import test from 'node:test';
import assert from 'node:assert/strict';
import {apiDetails,healthRecords,healthSchemas,validRecordScope,safeUser,validScreen,initialScreen,jsonScript,setSafeState,safeParams,visibilityValue,bridgeMessage,htmlWithBootstrap,allowedNavigation} from '../src/stitch-host-model.mjs';
const owner='c66fe9db-882c-8191-a542-1b83e127b536';
test('consumer bridge accepts only documented methods and paths; no corporate admin or arbitrary network',()=>{
 for(const [path,method] of [
  ['/api/health/fitvyn/preferences','PUT'],
  ['/api/health/fitvyn/activities/'+owner,'GET'],
  ['/api/health/fitvyn/training/2026-12-30','PUT'],
  ['/api/health/routes/discover?lat=12.9&lon=77.6&sport=Run','GET'],
  ['/api/health/inbox/pins/'+owner,'PUT'],
  ['/api/health/membership/redeem','POST'],
  ['/api/account/profile','PATCH'],
  ['/api/records/'+owner,'PATCH']
 ])assert.equal(apiDetails(path,method).method,method);
 for(const [path,method] of [
  ['/api/health/admin','GET'],['/api/health/membership/../../admin','POST'],
  ['/api/health/admin/coupons','POST'],['https://other.example/api/health/privacy','GET'],
  ['/api/health//privacy','GET'],['/api/health/privacy%2f..','GET'],['/api/account/delete','POST'],
  ['/api/account/export','GET'],['/api/ai/chat','POST'],['/api/bookvyn/products','GET'],
  ['/api/mobile/login','POST'],['/api/health/fitvyn/summary','POST'],
  ['/api/health/activity-session','POST'],['/api/health/privacy\n','GET']
 ])assert.throws(()=>apiDetails(path,method));
});
test('generic shared record bridge exposes Fitvyn only and cannot fabricate recorded GPS',()=>{
 const rows=[{id:owner,kind:'nh.activities',source:'GPS',distance:1,minutes:5,route:'[]'},{id:'foreign',kind:'lo.tasks'}];
 assert.equal(healthRecords(rows).length,1);assert.deepEqual(Object.keys(healthSchemas({'nh.activities':{},'lo.tasks':{}})),['nh.activities']);
 assert.throws(()=>validRecordScope(apiDetails('/api/records','POST'),{kind:'lo.tasks',data:{}}));
 assert.throws(()=>validRecordScope(apiDetails('/api/records','POST'),{kind:'nh.activities',data:{source:'GPS'}}));
 assert.throws(()=>validRecordScope(apiDetails('/api/records/'+owner,'PATCH'),{data:{distance:8}},healthRecords(rows)));
 assert.equal(validRecordScope(apiDetails('/api/records/'+owner,'PATCH'),{data:{title:'Morning run'}},healthRecords(rows)),true);
 assert.equal(validRecordScope(apiDetails('/api/records','POST'),{kind:'nh.activities',data:{source:'Manual'}},healthRecords(rows)),true);
});
test('native navigation gates unverified, signed-out, and authenticated screens',()=>{
 const u={id:owner,emailRequired:true,emailVerified:false};
 assert.equal(initialScreen({user:null}),2);assert.equal(initialScreen({user:u}),5);
 assert.equal(validScreen(11,{user:null}),false);assert.equal(validScreen(116,{user:null}),true);
 assert.equal(validScreen(3,{user:u}),false);assert.equal(validScreen(5,{user:u}),true);
 const auth={user:{...u,emailVerified:true},onboarded:false};
 assert.equal(initialScreen(auth),8);assert.equal(validScreen(40,auth),false);assert.equal(validScreen(10,auth),true);
 auth.onboarded=true;
 assert.equal(initialScreen({...auth,draft:{id:owner,runningSince:42}}),40);
 assert.equal(initialScreen({...auth,draft:{id:owner}}),54);
 assert.equal(initialScreen(auth),11);assert.equal(validScreen(118,auth),true);assert.equal(validScreen('admin_01',auth),false);
});
test('no token leakage, unsafe script embedding, oversized or sensitive state',()=>{
 assert.deepEqual(safeUser({id:owner,token:'hidden',password:'hidden',name:'Name'}),{id:owner,name:'Name'});
 const bad='</script><script>alert(1)</script>\u2028\u2029';
 const payload=jsonScript({bad});assert(!payload.includes('</script>'));assert.deepEqual(JSON.parse(payload),{bad});
 assert.deepEqual(setSafeState({},'sport','Run'),{sport:'Run'});
 assert.throws(()=>setSafeState({},'authPassword','abc'));
 assert.throws(()=>setSafeState({},'nested',{token:'abc'}));
 assert.throws(()=>setSafeState({},'__proto__','abc'));
 assert.throws(()=>safeParams({password:'abc'}));assert.deepEqual(safeParams({email:'a@b.com',sport:'Run'}),{email:'a@b.com',sport:'Run'});
 assert.deepEqual(setSafeState({sport:'Run'},'sport',null,true),{});
 assert.throws(()=>bridgeMessage('{"kind":"exec","id":"1"}'));
 assert.throws(()=>bridgeMessage('{}'));
 assert.equal(bridgeMessage('{"kind":"native","id":"1","action":"auth.session"}').action,'auth.session');
 assert.equal(visibilityValue('Everyone'),'Public');assert.equal(visibilityValue('bad'),'Only Me');assert.equal(visibilityValue('Followers'),'Followers');
});

test('trusted screen receives native bootstrap before its code, with network denied',()=>{
 const source='<!doctype html><html><head><script>window.example=window.__FV_BOOT;</script></head><body>Original Stitch</body></html>';
 const html=htmlWithBootstrap(source,{screen:3,user:{name:'</script><script>bad()'}});
 assert(html.indexOf('__FV_BOOT={')<html.indexOf('window.example'));
 assert(html.includes('Content-Security-Policy')&&html.includes("connect-src 'none'"));
 assert(html.includes('Original Stitch'));assert(!html.includes('</script><script>bad()'));
 assert.equal(allowedNavigation('https://fitvyn.local/'),true);
 assert.equal(allowedNavigation('about:blank'),true);
 for(const unsafe of ['https://fitvyn.local/../../other','https://fitvyn.local.evil.example/','http://fitvyn.local/','file:///private','javascript:alert(1)'])assert.equal(allowedNavigation(unsafe),false);
});
