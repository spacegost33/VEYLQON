import test from 'node:test';
import assert from 'node:assert/strict';
import {networkInfo,getNetwork,wifiDownloadAllowed,cloudAvailable,canAutoPrepare} from '../src/air-auto-routing.mjs';
import {deviceOnlySession,activeAccount,validSession} from '../src/auth-session.mjs';
const origin='https://veylqon.example',now=Date.now();
test('cloud automatic routing respects consent, real session token, network and backoff',async()=>{
 const off=networkInfo({internet:false,wifi:false,unmetered:false}),on=networkInfo({internet:true,wifi:true,unmetered:true});
 assert.equal(cloudAvailable({consent:true,token:'token',network:off,now}),false);
 assert.equal(cloudAvailable({consent:true,token:'token',network:on,now}),true);
 assert.equal(cloudAvailable({consent:false,token:'token',network:on,now}),false);
 assert.equal(cloudAvailable({consent:true,token:null,network:on,now}),false);
 assert.equal(cloudAvailable({consent:true,token:'token',network:on,now,backoff:now+1}),false);
 assert.equal((await getNetwork({networkStatus:async()=>{throw Error('not available')}})).known,false);
});
test('automatic model preparation requires approved foreground idle unmetered Wi-Fi and throttles retry',()=>{
 const net=networkInfo({internet:true,wifi:true,unmetered:true}),opts={optedIn:true,active:true,idle:true,alreadyInstalled:false,network:net,now};
 assert.ok(wifiDownloadAllowed(net));assert.ok(canAutoPrepare(opts));
 for(const x of [{optedIn:false},{active:false},{idle:false},{alreadyInstalled:true},{lastAttempt:now-30},{network:{known:true,internet:true,wifi:true,unmetered:false}},{network:{known:true,internet:true,wifi:false,unmetered:true}}])assert.equal(canAutoPrepare({...opts,...x}),false);
});
test('bounded device-only session cannot expose token, outlive prior verification or unverified account',()=>{
 const cached={origin,token:'A'.repeat(43),user:{id:'owner-1',emailRequired:true,emailVerified:true},verifiedAt:now-1000,expires:new Date(now+86400000).toISOString()};
 const local=deviceOnlySession(origin,cached,now);
 assert.equal(local.token,undefined);assert.equal(local.deviceOnly,true);assert.equal(activeAccount(origin,local,now),origin+'|owner-1');assert.equal(validSession(origin,local,now),false);
 assert.equal(Date.parse(local.expires),cached.verifiedAt+12*60*60*1000);
 for(const c of [{...cached,verifiedAt:now-12*60*60*1000},{...cached,verifiedAt:now+1},{...cached,user:{...cached.user,emailVerified:false}},{...cached,verifiedAt:undefined}])assert.equal(deviceOnlySession(origin,c,now),null);
});
