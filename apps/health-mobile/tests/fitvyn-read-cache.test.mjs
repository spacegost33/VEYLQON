import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadCache,readPolicy,safeToPersist} from '../src/fitvyn-read-cache.mjs';
const a='owner-a',b='owner-b',api='https://fitvyn.test',p='/api/health/fitvyn/summary?period=week&date=2026-12-30';
function fixtures(fetcher){
 let now=1000,network=0,changed=[],failures=[],disk=new Map(),next=1;
 const store={get:(origin,owner,path)=>disk.get(JSON.stringify([origin,owner,path])),put:(origin,owner,path,row)=>disk.set(JSON.stringify([origin,owner,path]),row),clear:(origin,owner)=>{for(const k of disk.keys())if(JSON.parse(k).slice(0,2).join()===origin+','+owner)disk.delete(k)}};
 const cache=()=>createReadCache({clock:()=>now,store,fetcher:async(path,token)=>{network++;return fetcher?fetcher(path,token):{totals:{distance:next}}},onChange:x=>changed.push(x),onFailure:x=>failures.push(x)});
 return {cache,store,disk,changed,failures,get network(){return network},time:n=>now+=n,set:n=>next=n};
}
const later=()=>new Promise(resolve=>setImmediate(resolve));
test('warm navigation serves snapshots immediately and revalidates changed summaries once',async()=>{
 const f=fixtures(),c=f.cache();c.activate(a,'t-a',api);
 assert.equal((await c.read(p)).data.totals.distance,1);assert.equal(f.network,1);
 assert.equal((await c.read(p)).cache.state,'fresh');assert.equal(f.network,1);
 f.time(21_000);f.set(2);
 const [x,y]=await Promise.all([c.read(p),c.read(p)]);
 assert.equal(x.data.totals.distance,1);assert.equal(y.cache.state,'refreshing');
 await later();assert.equal(f.network,2);assert.equal(f.changed[0].changed,true);
 assert.equal((await c.read(p)).data.totals.distance,2);assert.equal(f.network,2);
});
test('disk fallback is account and server scoped; logout clears only display cache',async()=>{
 const f=fixtures(),c=f.cache();c.activate(a,'t-a',api);await c.read(p);assert.equal(f.disk.size,1);
 const restarted=f.cache();restarted.activate(a,'t-a',api);assert.equal((await restarted.read(p)).cache.state,'fresh');assert.equal(f.network,1);
 restarted.activate(b,'t-b',api);await restarted.read(p);assert.equal(f.network,2);assert.equal(f.disk.size,2);
 restarted.logout();assert.equal(f.disk.size,1);
 restarted.activate(a,'t-a','https://other.test');await restarted.read(p);assert.equal(f.network,3);
});
test('write invalidation prevents an in-flight older response repopulating snapshots',async()=>{
 let resolve;
 const f=fixtures(()=>new Promise(r=>resolve=r)),c=f.cache();c.activate(a,'t-a',api);
 const old=c.read(p);await later();c.invalidate();resolve({totals:{distance:1}});
 await assert.rejects(old,/superseded/);assert.equal(c.peek(p),null);assert.equal(f.disk.size,0);
});
test('privacy and security endpoints are not persisted or served stale',async()=>{
 for(const q of ['/api/account/sessions','/api/health/privacy','/api/health/inbox/threads/a','/api/health/fitvyn/activities/123','/api/health/membership/receipts','/api/session','/api/health/social/profile/another'])assert.equal(readPolicy(q,a),null,q);
 assert.equal(readPolicy('/api/health/social/feed?filter=All',a).disk,false);
 for(const data of [{password:'x'},{routePoints:[1]},{x:{longitude:10}},{avatar:'x'},{message:'x'}])assert.equal(safeToPersist(data),false);
 assert.equal(safeToPersist({totals:{distance:4,activities:2},days:[{date:'2026-12-30',distance:4}]}),true);
 const f=fixtures(),c=f.cache();c.activate(a,'t-a',api);
 await c.read('/api/health/inbox/notifications');assert.equal(f.disk.size,0);
 f.time(10_001);await c.read('/api/health/inbox/notifications');assert.equal(f.network,2);
});
test('offline background failures preserve own cached data, but permission failures purge',async()=>{
 let fault=null;const f=fixtures(()=>{if(fault)throw fault;return {totals:{distance:3}}}),c=f.cache();c.activate(a,'t-a',api);await c.read(p);
 f.time(21000);fault=Error('offline');assert.equal((await c.read(p)).data.totals.distance,3);await later();assert.equal(f.failures.length,1);assert.equal(c.peek(p).totals.distance,3);
 fault=Object.assign(Error('Forbidden'),{status:403});await c.read(p);await later();assert.equal(c.peek(p),null);assert.equal(f.disk.size,0);
});
test('forced refresh always uses network but can show still-valid private summary offline',async()=>{
 let fault=false;const f=fixtures(()=>{if(fault)throw Error('offline');return {totals:{distance:7}}}),c=f.cache();c.activate(a,'t-a',api);await c.read(p);
 fault=true;const value=await c.read(p,{force:true});assert.equal(value.cache.state,'offline');assert.equal(value.data.totals.distance,7);assert.equal(f.network,2);
});
