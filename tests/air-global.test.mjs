import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webRoute,webProduct} from '../web/core/ecosystem-model.js';
import health from '../web/products/health/index.js';
import {airIntent,invokeAir} from '../web/core/air-core.js';
import {start} from '../server/index.js';

test('AIR command contract stays identical on web and Android; Health GPS is explicitly exposed',async()=>{
 const urls=['../web/core/air-core.js','../apps/health-mobile/src/air-core.mjs'].map(p=>new URL(p,import.meta.url));
 const [web,native]=await Promise.all(urls.map(u=>readFile(u,'utf8')));
 assert.equal(web,native);
 assert.equal(airIntent('Hey AIR, record running'),'health.run.start');
 assert.deepEqual(webRoute('health','gps'),['health','gps']);
 assert.deepEqual(webRoute('health','coach'),['health','hub']); // no other legacy routes reopened
 assert.deepEqual(webProduct(health,()=>{}).sections.map(([id])=>id),['hub','gps']);
 await assert.rejects(invokeAir('health.run.start',{account:'u1',grants:new Set(['life.task.create']),handlers:{'health.run.start'(){throw Error('permission bypass');}}}),/Allow AIR/);
});

test('A privately saved web GPS session is owner-scoped and never creates a feed post',async()=>{
 process.env.REGISTRATION_ENABLED='true';
 const app=await start(0);
 async function req(path,method='GET',data,cookie){
  const r=await fetch('http://localhost:'+app.port+path,{method,headers:{...(cookie?{cookie}:{}),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
  return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
 }
 try{
  const reg=(name,i)=>req('/api/register','POST',{name,email:name+'@example.test',username:name,phone:'+91900000000'+i,dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'});
  const a=await reg('airrunner',0),b=await reg('airsecond',1);
  assert.equal(a.status,200);assert.equal(b.status,200);
  const date=new Date().toISOString().slice(0,10),time=Date.now();
  const save=(sessionId,privateOnly)=>req('/api/health/activity-session','POST',{sessionId,privateOnly,data:{title:privateOnly?'AIR private run':'Regular Health run',type:'Run',date,distance:0.02,minutes:1,steps:0,source:'GPS',route:JSON.stringify([{lat:12.9,lon:77.6,time:time-20000,accuracy:5,segment:true},{lat:12.9002,lon:77.6,time,accuracy:5}])}},a.cookie);
  const run=await save('66f70e7c-b3e0-43d2-9ee0-6af072f17223',true);
  assert.equal(run.status,200,JSON.stringify(run.body));assert.ok(run.body.distance>0);
  const retry=await save('66f70e7c-b3e0-43d2-9ee0-6af072f17223',true);
  assert.equal(retry.body.id,run.body.id);
  const regular=await save('bb5f71cc-e9ae-419b-a421-3a8c4e44297c',false);assert.equal(regular.status,200);
  const own=await req('/api/records','GET',undefined,a.cookie),other=await req('/api/records','GET',undefined,b.cookie);
  assert.ok(own.body.some(x=>x.id===run.body.id));
  assert.ok(!other.body.some(x=>x.id===run.body.id));
  const feed=await req('/api/health/social/feed?scope=public','GET',undefined,b.cookie);
  assert.equal(feed.status,200);
  assert.match(JSON.stringify(feed.body),/Regular Health run/);
  assert.doesNotMatch(JSON.stringify(feed.body),/AIR private run/);
 }finally{await app.close();}
});
