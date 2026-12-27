import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDb} from '../server/core/db.js';
import coach,{healthCoachSchema} from '../server/products/health/coach.js';
import {addDays} from '../apps/health-mobile/src/coach-schedule.mjs';
async function setup(){
 const db=await openDb(),a=randomUUID(),b=randomUUID();
 await healthCoachSchema(db);await healthCoachSchema(db); // idempotent migration
 for(const id of [a,b])await db.query('INSERT INTO nx2_users(id,email,password,name,created) VALUES(?,?,?,?,?)',[id,id+'@example.test','hash','Athlete',new Date().toISOString()]);
 await db.query('INSERT INTO fv_memberships(owner,expires,updated) VALUES(?,?,?)',[a,new Date(Date.now()+86400000).toISOString(),new Date().toISOString()]);
 const call=async(owner,path,method='GET',data)=>{let result;await coach({db,user:{id:owner},path:'/api/health/coach/'+path,method,body:async()=>data,send:(payload,status=200)=>{result={payload,status};return true}});assert.ok(result);return result.payload};
 return {db,a,b,call};
}
test('plan metadata persists and old plan is archived; stale preview is rejected',async()=>{
 const {db,a,b,call}=await setup();try{
 const today=new Date().toISOString().slice(0,10),input={today,startDate:today,targetDate:addDays(today,55),goal:'10K',days:4,minutes:35,experience:'Intermediate',weekdays:[0,2,4,5],lowRecovery:false,confirmed:true,basePlanId:null};
 const {plan:p}=await call(a,'plan','PUT',input);assert.equal(p.targetDate,input.targetDate);assert.deepEqual(p.weekdays,input.weekdays);assert.equal(p.schedule.filter(s=>s.minutes>0).length,4);
 await assert.rejects(call(a,'plan','PUT',input),{status:409});assert.equal((await call(b,'plan')).plan,null);
 const {plan:q}=await call(a,'plan','PUT',{...input,goal:'5K',basePlanId:p.id});assert.notEqual(q.id,p.id);assert.equal((await call(a,'history')).items[0].plan.id,p.id);assert.equal((await call(b,'history')).items.length,0);
 await call(a,'plan','DELETE');assert.equal((await call(a,'plan')).plan,null);assert.equal((await db.query('SELECT owner FROM nh_coach_settings WHERE owner=?',[a])).rows.length,0);
 }finally{await db.close()}
});
test('coach chats persist server-side, use only owned context, retry idempotently, consent, rename and erase',async()=>{
 const {db,a,b,call}=await setup();
 const oldFetch=globalThis.fetch,oldKey=process.env.GROQ_API_KEY,oldModel=process.env.GROQ_MODEL,requests=[];let fail=false;
 process.env.GROQ_API_KEY='test-fixture-key';process.env.GROQ_MODEL='test-fixture-model';
 globalThis.fetch=async (url,opts)=>{requests.push(JSON.parse(opts.body));assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');return fail?new Response('{}',{status:503}):new Response(JSON.stringify({choices:[{message:{content:'Mock coach response'}}]}),{status:200})};
 try{
 const id=randomUUID(),other=randomUUID();await call(a,'conversations','POST',{id});await call(a,'conversations','POST',{id});await call(b,'conversations','POST',{id:other,title:'Private other'});
 assert.equal((await call(a,'conversations')).items.length,1);
 for(const method of ['GET','PATCH','DELETE'])await assert.rejects(call(b,'conversations/'+id,method,{title:'Hacked'}),{status:404});
 const route='conversations/'+id+'/turns',q={id:randomUUID(),question:'How to recover?',provider:'groq',consent:true};
 await assert.rejects(call(a,route,'POST',{...q,consent:false}),{status:400});assert.equal(requests.length,0);
 await assert.rejects(call(b,route,'POST',q),{status:404});
 const r=await call(a,route,'POST',q);assert.equal(r.items[0].reply,'Mock coach response');assert.equal(r.thread.title,q.question);
 await call(a,route,'POST',q);assert.equal(requests.length,1);
 await assert.rejects(call(a,route,'POST',{...q,question:'changed'}),{status:409});
 const q2={...q,id:randomUUID(),question:'What about yesterday?'};
 fail=true;await assert.rejects(call(a,route,'POST',q2),{status:502});let history=(await call(a,'conversations/'+id)).items;assert.equal(history.length,2);assert.equal(history[1].status,'failed');
 fail=false;await call(a,route,'POST',q2);history=(await call(a,'conversations/'+id)).items;assert.equal(history.length,2);assert.equal(history[1].status,'complete');
 assert.deepEqual(requests.at(-1).messages.slice(1).map(m=>m.content),[q.question,'Mock coach response',q2.question]);
 assert.ok(!JSON.stringify(requests.at(-1)).includes('Private other'));
 const today=new Date().toISOString().slice(0,10);
 for(const [owner,km] of [[a,4.25],[b,999]])await db.query('INSERT INTO nx2_records(id,owner,kind,data,created,updated) VALUES(?,?,?,?,?,?)',[randomUUID(),owner,'nh.activities',JSON.stringify({date:today,distance:km,minutes:25,route:'PRIVATE GPS DATA'}),new Date().toISOString(),new Date().toISOString()]);
 const shared={...q,id:randomUUID(),question:'Review my recent totals',shareTraining:true};
 await call(a,route,'POST',shared);const systemMessage=requests.at(-1).messages[0].content;
 assert.match(systemMessage,/"count":1,"km":4.3,"minutes":25/);
 assert.ok(!systemMessage.includes('999')&&!systemMessage.includes('PRIVATE GPS DATA'));
 const privateQ={...q,id:randomUUID(),question:'Do not share workouts'};
 await call(a,route,'POST',privateQ);assert.ok(!requests.at(-1).messages[0].content.includes('recentSavedActivities'));

 await call(a,'conversations/'+id,'PATCH',{title:'Recovery chat'});assert.equal((await call(a,'conversations')).items[0].title,'Recovery chat');
 await call(a,'conversations/'+id,'DELETE');assert.equal((await db.query('SELECT id FROM nh_coach_turns WHERE thread_id=?',[id])).rows.length,0);
 await assert.rejects(call(a,'conversations/'+id),{status:404});assert.equal((await call(b,'conversations')).items.length,1);
 }finally{globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.GROQ_API_KEY;else process.env.GROQ_API_KEY=oldKey;if(oldModel===undefined)delete process.env.GROQ_MODEL;else process.env.GROQ_MODEL=oldModel;await db.close()}
});
