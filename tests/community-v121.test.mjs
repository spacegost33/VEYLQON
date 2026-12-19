import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/core/db.js';
import routes,{routeSchema,buildRoute,destination,distance,km,decodeShape,terrainProfile} from '../server/products/health/routes.js';
import social,{healthSocialSchema} from '../server/products/health/social.js';
import privacy from '../server/products/health/privacy.js';
import athletes from '../server/products/health/athletes.js';
import {recordsRoutes} from '../server/core/records.js';
const start={lat:12.96,lon:77.58};
const user=(id,name)=>[id,id+'@example.test','hash',name,new Date().toISOString()];
async function setup(){const db=await openDb();await healthSocialSchema(db);await routeSchema(db);for(const [id,name] of [['a','Asha'],['b','Bala'],['c','Chetan']])await db.query('INSERT INTO nx2_users(id,email,password,name,created) VALUES(?,?,?,?,?)',user(id,name));return db}
async function invoke(handler,db,id,path,method='GET',data){let result;await handler({db,path:path.split('?')[0],method,user:{id},url:new URL(path,'http://local'),body:async()=>data,send:(body,status=200)=>{result={body,status};return true}});assert.ok(result);return result.body;}
const s=(db,id,path,method,data)=>invoke(social,db,id,'/api/health/social/'+path,method,data);
const r=(db,id,path='',method,data)=>invoke(routes,db,id,'/api/health/routes'+path,method,data);
const p=(db,id,data)=>invoke(athletes,db,id,'/api/health/athletes/me','PUT',{bio:'',city:'',show_level:true,...data});
import clubs,{healthClubsSchema} from '../server/products/health/clubs.js';
import {samples,sameCourse} from '../server/products/health/performance.js';
test('Athlete search, expanded profiles, splits and private route comparisons',async()=>{
 const db=await setup();try{
 await healthClubsSchema(db);
 for(const [i,id] of ['a','b'].entries()){
  await s(db,id,'identity','PUT',{name:'Runner '+id,username:'pace_'+id,profile:{bio:'Runner',city:'Bengaluru',visibility:'Public',show_level:true},discoverable:true});
  await invoke(privacy,db,id,'/api/health/privacy','PUT',{gps_visibility:'Public'});
  const route=Array.from({length:26},(_,k)=>({...destination(start,k*.1,90),time:1000+k*(30000+i*1000)}));
  assert.equal(sameCourse(samples(route),samples([...route].reverse())),false);
  await invoke(recordsRoutes,db,id,'/api/health/activity-session','POST',{sessionId:'11111111-2222-3333-4444-55555555555'+i,data:{title:'Run',date:'2026-12-19',type:'Run',source:'GPS',distance:2.5,minutes:13,route:JSON.stringify(route)}});
 }
 for(const q of ['@pace_a','Runner a'])assert.equal((await s(db,'b','people?q='+encodeURIComponent(q))).items[0].id,'a');
 const a=(await s(db,'b','profile/a?expanded=1')).profile;
 const path='posts/'+a.activities[0].post;
 const perf=(await s(db,'b',path)).post.performance;
 assert.equal(perf.parts.length,3);assert.equal(perf.rank,2);assert.equal(perf.points,undefined);
 await invoke(privacy,db,'a','/api/health/privacy','PUT',{gps_visibility:'Only Me'});
 assert.equal((await s(db,'b',path)).post.performance.leaders,undefined);
 }finally{await db.close()}
});
test('Club permissions, board, challenge and event registration',async()=>{
 const db=await setup();try{
 await healthClubsSchema(db);
 const call=(u,path,method,data)=>invoke(clubs,db,u,'/api/health/clubs'+path,method,data);
 const c='/'+(await call('a','','POST',{name:'Bengaluru runners'})).id;
 await assert.rejects(call('b',c+'/workspace'));
 await call('b',c+'/request','POST');await call('a',c+'/requests/b','POST');
 await call('b',c+'/workspace','POST',{channel:'Chat',text:'Ready'});
 assert.equal((await call('a',c+'/workspace')).items[0].content,'Ready');
 await assert.rejects(call('b',c,'PATCH',{name:'Other',visibility:'Private'}));
 await call('a',c+'/members/b','PATCH',{role:'Admin'});
 for(const goal of [10,undefined]){
 const ev=await call('b',c+'/events','POST',{title:'Weekend',starts:new Date(Date.now()+86400000).toISOString(),ends:new Date(Date.now()+172800000).toISOString(),goal});
 await call('a',c+'/register/'+ev.id,'POST');
 assert.equal((await call('a','/community')).items.find(x=>x.id===ev.id).registered,true);
 await call('a',c+'/register/'+ev.id,'DELETE');
 assert.equal((await call('a','/community')).items.find(x=>x.id===ev.id).registered,false);
 }
 }finally{await db.close()}
});
