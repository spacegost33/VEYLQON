import test from 'node:test';
import assert from 'node:assert/strict';
import {activeAccount,validSession,refreshSession} from '../src/auth-session.mjs';
import {origin,airSignIn,airRestoreSession} from '../src/api.js';
const session=(overrides={})=>({origin,token:'x'.repeat(43),expires:new Date(Date.now()+60000).toISOString(),user:{id:'account-A',emailRequired:true,emailVerified:true},...overrides});
const response=(json,status=200)=>({ok:status===200,status,json:async()=>json});
test('signed out, unverified, expired, different origin and guest never activate AIR',()=>{
 for(const s of [null,session({token:''}),session({expires:new Date(0).toISOString()}),session({origin:'https://other.example'}),session({user:{id:'local-device'}}),session({user:{id:'account-A',emailRequired:true,emailVerified:false}})])assert.equal(activeAccount(origin,s),'');
 assert.ok(validSession(origin,session()));
 assert.equal(activeAccount(origin,session()),origin+'|account-A');
 assert.equal(activeAccount(origin,session({user:{id:'account-B',emailRequired:false}})),origin+'|account-B');
});
test('restore honors current server identity and email status rather than cached claims',()=>{
 const saved=session();
 assert.equal(refreshSession(origin,saved,null),null);
 assert.equal(refreshSession(origin,saved,{id:'account-B'}),null);
 assert.equal(activeAccount(origin,refreshSession(origin,saved,{id:'account-A',emailRequired:true,emailVerified:false})),'');
});
test('existing mobile sign-in returns verified account only on valid response',async()=>{
 const s=session();
 const result=await airSignIn('person','password',async(url,args)=>{
  assert.equal(url,origin+'/api/mobile/login');assert.equal(args.credentials,'omit');
  assert.deepEqual(JSON.parse(args.body),{identifier:'person',password:'password',remember:true});
  return response(s);
 });
 assert.equal(activeAccount(origin,result),origin+'|account-A');
 await assert.rejects(airSignIn('person','bad',async()=>response({error:'Invalid login or password'},401)),/Invalid login/);
 await assert.rejects(airSignIn('person','password',async()=>response({user:s.user})),/valid session/);
});
test('cold start verifies session with backend; invalidated and offline sessions cannot activate',async()=>{
 const s=session();
 const restored=await airRestoreSession(s,async(url,args)=>{
  assert.equal(url,origin+'/api/session');assert.equal(args.headers.Authorization,'Bearer '+s.token);
  return response({user:s.user});
 });
 assert.equal(activeAccount(origin,restored),origin+'|account-A');
 assert.equal(await airRestoreSession(s,async()=>response({user:null})),null);
 assert.equal(await airRestoreSession(s,async()=>response({},401)),null);
 await assert.rejects(airRestoreSession(s,async()=>{throw Error('offline')}),e=>e.transportUnavailable===true);
 await assert.rejects(airRestoreSession(s,async()=>response({},503)),e=>e.transportUnavailable===true);
 let called=false;assert.equal(await airRestoreSession(session({expires:null}),async()=>{called=true}),null);assert.equal(called,false);
});
