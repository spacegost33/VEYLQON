import {test} from 'node:test';
import assert from 'node:assert/strict';
import airDayPlan,{proposeAirDay,validateAirDay} from '../server/products/life/air-day-plan.js';
import {openDb} from '../server/core/db.js';
import {createRecord,listRecords} from '../server/core/records.js';
test('AIR selects open tasks by priority, avoids overlaps and dependencies, and checks edited drafts',()=>{
 const day='2026-12-22',task=(id,priority)=>({id,title:id,kind:'lo.tasks',status:'Planned',priority,estimate:30});
 const rows=[task('low','Low'),task('urgent','Urgent'),{...task('blocked','Urgent'),dependency:'low'}, {...task('finished','High'),status:'Completed'}, {...task('planned','High')},{kind:'lo.plans',date:day,start:'09:00',minutes:30,task:'planned'}, {kind:'lo.events',title:'Review',start:day+'T10:00',end:day+'T11:00'}];
 const draft=proposeAirDay(rows,day,540,750);assert.deepEqual(draft.proposed.map(x=>[x.task,x.start]),[['urgent','09:30'],['low','11:00']]);
 assert.throws(()=>validateAirDay(rows,day,540,750,[{...draft.proposed[0],start:'10:00'}]),/overlap/);
 assert.throws(()=>validateAirDay(rows,day,540,750,[draft.proposed[0],draft.proposed[0]]),/at most once/);
 assert.throws(()=>validateAirDay(rows,day,540,750,[{...draft.proposed[0],title:'different'}]),/changed/);
 assert.equal(validateAirDay(rows,day,540,750,[{...draft.proposed[0],start:'11:30',minutes:45}])[0].minutes,45);
 assert.equal(proposeAirDay([...rows,{kind:'lo.events',title:'Day off',start:day+'T00:00',end:day+'T23:59',allDay:true}],day,540,750).proposed.length,0);
});
test('AIR planner owner-scopes draft and saves only confirmed atomic blocks; duplicate/stale saves cannot add blocks',async()=>{
 const db=await openDb();try{
 for(const id of ['plan-owner','plan-other'])await db.query('INSERT INTO nx2_users(id,email,password,name,created,timezone) VALUES(?,?,?,?,?,?)',[id,id+'@example.test','fake',id,new Date().toISOString(),'UTC']);
 const own='plan-owner',other='plan-other',day=new Date(Date.now()+86400000*2).toISOString().slice(0,10),args={day,start:'09:00',end:'12:00'};
 const a=await createRecord(db,own,'lo.tasks',{title:'Owner urgent',priority:'Urgent',estimate:30});
 const b=await createRecord(db,own,'lo.tasks',{title:'Owner low',priority:'Low',estimate:30});
 const secret=await createRecord(db,other,'lo.tasks',{title:'Other private task',priority:'Urgent'});
 async function call(path,input,id=own){let value;await airDayPlan({db,user:{id,timezone:'UTC'},path:'/api/life/air-day-'+path,method:'POST',body:async()=>input,send:x=>{value=x;return true;}});return value;}
 await assert.rejects(call('draft',args),{status:403});
 const draft=await call('draft',{...args,consent:true});
 assert.deepEqual(draft.proposed.map(x=>x.task),[a.id,b.id]);assert.ok(!JSON.stringify(draft).includes(secret.title));
 await assert.rejects(call('save',{...args,blocks:draft.proposed}),{status:403});
 await assert.rejects(call('save',{...args,confirm:true,blocks:[draft.proposed[0],{task:secret.id,title:secret.title,start:'11:00',minutes:30}]}),{status:409});
 assert.equal((await listRecords(db,own)).filter(x=>x.kind==='lo.plans').length,0);
 const result=await call('save',{...args,confirm:true,blocks:draft.proposed});assert.equal(result.saved,2);
 await assert.rejects(call('save',{...args,confirm:true,blocks:draft.proposed}),{status:409});
 assert.equal((await listRecords(db,own)).filter(x=>x.kind==='lo.plans').length,2);
 assert.equal((await listRecords(db,other)).filter(x=>x.kind==='lo.plans').length,0);
 }finally{await db.close();}
});
