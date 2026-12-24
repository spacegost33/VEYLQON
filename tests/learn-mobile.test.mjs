import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {start} from '../server/index.js';
import {randomUUID} from 'node:crypto';
process.env.SQLITE_PATH=':memory:';
delete process.env.DATABASE_URL;
process.env.NODE_ENV='test';
process.env.REGISTRATION_ENABLED='true';
delete process.env.ADMIN_EMAIL;
let app,base,am,bm;
async function req(path,token,method='GET',body){
 const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
 return {status:r.status,value:await r.json()};
}
const create=(token,kind,data,path='/api/learn/records')=>req(path,token,'POST',{kind,data});
before(async()=>{app=await start(0);base='http://localhost:'+app.port;for(const [name,i] of [['learnalice',0],['learnbob',1]]){const r=await req('/api/mobile/register',null,'POST',{name,username:name,email:name+'@example.test',phone:'+91922222222'+i,dob:'2001-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'});assert.equal(r.status,200);if(i===0)am=r.value;else bm=r.value;}});
after(async()=>app.close());
test('scoped Learn endpoints preserve private other-product records and isolate account IDs',async()=>{
 const t=am.token,b=bm.token;
 assert.equal((await req('/api/learn/records',null)).status,401);
 const unrelated=(await create(t,'lo.tasks',{title:'Secret unrelated task'},'/api/records')).value;
 const linked=(await create(t,'lo.tasks',{title:'Private linked task title'},'/api/records')).value;
 const subject=(await create(t,'nl.subjects',{title:'Operating systems',semester:5,source:'https://example.test/syllabus'})).value;
 const assignment=(await create(t,'nl.assignments',{title:'Assignment',task:linked.id,description:'Study'})).value;
 const other=(await create(b,'nl.subjects',{title:'Other account subject',semester:1})).value;
 assert.equal((await create(t,'lo.tasks',{title:'No'})).status,404);
 const snap=await req('/api/learn/records',t);
 assert.equal(snap.status,200);
 assert.deepEqual(new Set(snap.value.records.map(r=>r.id)),new Set([subject.id,assignment.id]));
 assert.deepEqual(snap.value.linkedTasks,[{id:linked.id,status:'Planned'}]);
 assert.ok(Object.keys(snap.value.schemas).every(k=>k.startsWith('nl.')));
 assert.ok(!JSON.stringify(snap.value).includes('Private linked task title'));
 assert.equal((await req('/api/learn/records/'+unrelated.id,t,'PATCH',{revision:0,deleted:true})).status,404);
 assert.equal((await req('/api/learn/records/'+other.id,t,'PATCH',{revision:0,deleted:true})).status,404);
 assert.equal((await req('/api/learn/records/'+assignment.id,t,'PATCH',{revision:0,data:{...assignment,done:true}})).status,409);
 assert.equal((await req('/api/learn/records/'+subject.id,t,'PATCH',{revision:0,data:{...subject,title:'OS'}})).status,200);
 assert.equal((await req('/api/learn/records/'+subject.id,t,'PATCH',{revision:0,data:{...subject,title:'stale'}})).status,409);
 assert.equal((await req('/api/learn/records',b)).value.records.length,1);
 assert.equal((await req('/api/records',t)).value.length,4); // legacy API remains intact
});
test('course, question and flashcard CRUD uses canonical validation; result retry is idempotent',async()=>{
 const t=am.token,subject=(await req('/api/learn/records',t)).value.records.find(r=>r.kind==='nl.subjects');
 const course=(await create(t,'nl.courses',{title:'Test course',lessonLines:'Lesson one | https://www.youtube.com/watch?v=JP7ITIXGpHk'})).value;
 assert.equal(course.total,1);assert.equal(course.completed,0);
 const patched=await req('/api/learn/records/'+course.id,t,'PATCH',{revision:0,data:{...course,checkedLessons:'video:JP7ITIXGpHk'}});
 assert.equal(patched.status,200);
 assert.equal((await req('/api/learn/records',t)).value.records.find(r=>r.id===course.id).completed,1);
 assert.equal((await create(t,'nl.questions',{title:'MCQ',subject:subject.id,format:'MCQ',correctOption:1,options:'one\ntwo\nthree\nfour'})).status,201);
 assert.equal((await create(t,'nl.questions',{title:'Invalid MCQ',subject:subject.id,format:'MCQ',correctOption:9,options:'A\nB'})).status,400);
 const flash=(await create(t,'nl.flashcards',{title:'Review',answer:'Saved response',interval:1})).value;
 assert.equal((await req('/api/learn/records/'+flash.id,t,'PATCH',{revision:0,data:{...flash,interval:2,due:'2027-01-01'}})).status,200);
 const sessionId=randomUUID(),data={title:'MCQ practice',subject:subject.id,mode:'MCQ',date:'2026-12-24',correct:3,total:5,minutes:10};
 assert.equal((await create(t,'nl.results',data)).status,404);
 const first=await req('/api/learn/practice-session',t,'POST',{sessionId,data});
 assert.equal(first.status,200);
 const second=await req('/api/learn/practice-session',t,'POST',{sessionId,data});
 assert.equal(second.value.id,first.value.id);
 const b=await req('/api/learn/practice-session',bm.token,'POST',{sessionId,data:{...data,subject:''}});
 assert.equal(b.status,200);assert.notEqual(b.value.id,first.value.id);
 assert.equal((await req('/api/learn/practice-session',t,'POST',{sessionId:randomUUID(),data:{...data,correct:8}})).status,400);
 assert.equal((await req('/api/learn/records/'+first.value.id,t,'PATCH',{revision:0,data:{...first.value,correct:5}})).status,403);
 assert.equal((await req('/api/learn/records',t)).value.records.filter(r=>r.kind==='nl.results').length,1);
});
test('email verification gate applies before new Learn data routes',async()=>{
 await app.db.query('UPDATE nx2_users SET email_required=1,email_verified=0 WHERE id=?',[bm.user.id]);
 try {
   assert.equal((await req('/api/learn/records',bm.token)).status,403);
   assert.equal((await create(bm.token,'nl.flashcards',{title:'Blocked',answer:'Blocked'})).status,403);
   assert.equal((await req('/api/session',bm.token)).value.user.emailVerified,false);
 }finally{await app.db.query('UPDATE nx2_users SET email_required=0,email_verified=1 WHERE id=?',[bm.user.id]);}
});
