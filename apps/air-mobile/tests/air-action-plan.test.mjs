import test from 'node:test';
import assert from 'node:assert/strict';
import {buildActionPlan,actionPlanPreview,checkActionPlan,executeActionPlan,PLAN_EXAMPLE} from '../src/air-action-plan.mjs';

const planOf=text=>{
 const proposal=buildActionPlan(text);
 assert.ok(proposal?.plan,proposal?.error||text);
 return proposal.plan;
};
test('direct human natural workflow maps only explicit supported actions and freezes their exact preview',()=>{
 const p=planOf('Hey AIR, please calculate 12 times 7, and then show my Life OS tasks then set a timer for five minutes');
 assert.deepEqual(p.steps.map(s=>[s.kind,s.scope]),[['calculation',null],['task-list','lifeRead'],['device','alarm']]);
 assert.equal(p.steps[0].answer,'84');assert.deepEqual(p.steps[2].command,{type:'timer',seconds:300});
 assert.match(actionPlanPreview(p),/Calculate[\s\S]+12 times 7[\s\S]+Show pending Life OS tasks[\s\S]+300 seconds/);
 assert.ok(Object.isFrozen(p));assert.ok(Object.isFrozen(p.steps));assert.ok(Object.isFrozen(p.steps[2].command));
 const written=planOf('Workflow: create Life OS task titled "Study now then revise and open notes!"; pause the music; open Shop');
 assert.equal(written.steps[0].title,'Study now then revise and open notes!');
 assert.equal(written.steps[1].command.action,'pause');
 assert.equal(written.steps[2].command.app,'veylqon shop');
 assert.equal(planOf('calculate 2+3 and open VEYLQON Learn').steps[1].command.app,'veylqon learn');
 assert.equal(planOf('calculate 2+3 then start tracking my run').steps[1].review,'run.start');
 assert.equal(planOf(PLAN_EXAMPLE).steps.length,3);
 assert.equal(planOf('show my Life OS tasks then create Life OS task titled Revision').steps[1].title,'Revision');
 assert.equal(planOf('create Life OS task titled Study end title then open Shop').steps[0].title,'Study');
});
test('unsupported, ambiguous, unsafe, excessive or multi-handoff workflows are never partly executable',()=>{
 for(const raw of [
  'workflow: open Spotify then set a timer for 5 minutes',
  'calculate 2+3 then open Instagram then pause music',
  'workflow: show my Life OS tasks then send message to Alice saying hi',
  'calculate 2+3 then delete app',
  'calculate 2+3 then buy stocks',
  'calculate 2+3 then open com.example.app',
  'calculate 2+3 then next reel',
  'calculate 2+3 then don’t open Spotify',
  'workflow: maybe open Spotify then show my Life OS tasks',
  'workflow: calculate 2+3 then if I am free open Spotify',
  'workflow: calculate 2/0 then open Life OS',
  'workflow: calculate 2+3 then set alarm for 6',
  'workflow: create Life OS task titled unquoted then open Shop',
  'workflow: create Life OS task titled "never closed then open Shop',
  'workflow: calculate 2+3 then calculate 4+5 then calculate 1+1 then calculate 2+2 then calculate 3+3 then calculate 4+4',
  'workflow: calculate 2+3 then ',
  'workflow: open Spotify',
  'workflow: calculate 2+3; \u202eopen Spotify',
 ])assert.ok(buildActionPlan(raw)?.error,raw);
});
test('normal single messages and task titles retain literal conjunctions; arbitrary discussion is not a workflow',()=>{
 for(const raw of [
  'text Rohan saying Please read this then open the shop',
  'send VEYLQON message to @rohan saying Hi and then meet me',
  'create Life OS task titled Finish Assignment and Open Notes',
  'what causes rain then lightning?',
  'write Python code to sort files then print a report',
  'set a timer for ten minutes',
  'calculate 3+4',
  'Explain how to check permissions and then open Settings',
 ])assert.equal(buildActionPlan(raw),null,raw);
});
test('full permission preflight before execution, single-use one-shot approval and no forged plan',async()=>{
 const calls=[],p=planOf('calculate 2+3 then show my Life OS tasks then open Shop');
 const opts={live:()=>true,hasScope:s=>s!=='launch',perform:s=>{calls.push(s);return {ok:true,detail:'ok'}}};
 assert.equal((await checkActionPlan(p,opts)).ok,false);
 await assert.rejects(executeActionPlan(p,{...opts,confirmed:false}),/confirm/i);
 await assert.rejects(executeActionPlan(JSON.parse(JSON.stringify(p)),{...opts,confirmed:true}),/confirm/i);
 const denied=await executeActionPlan(p,{...opts,confirmed:true});
 assert.equal(denied.status,'blocked');assert.deepEqual(calls,[]);
 assert.ok(denied.entries.every(e=>e.status==='skipped'));
 await assert.rejects(executeActionPlan(p,{...opts,confirmed:true,hasScope:()=>true}),/fresh workflow/);
});
test('execution rechecks each permission after review and emits ordered progress and actual outcomes',async()=>{
 const p=planOf('calculate 2+3 then show my Life OS tasks then create Life OS task titled "Study"');
 const checks=[],calls=[],progress=[];
 const result=await executeActionPlan(p,{confirmed:true,live:()=>true,hasScope:s=>{checks.push(s);return true},perform:s=>{calls.push(s.kind);return {ok:true,detail:s.answer||'result '+s.kind}},onProgress:x=>progress.push(x)});
 assert.equal(result.status,'complete');
 assert.deepEqual(calls,['calculation','task-list','task-create']);
 assert.deepEqual(checks,['lifeRead','lifeWrite','lifeRead','lifeWrite']);
 assert.deepEqual(result.entries.map(e=>e.status),['done','done','done']);
 assert.equal(result.entries[0].result,'5');
 assert.ok(progress.some(x=>x.entries[1].status==='running'));
 assert.ok(progress.some(x=>x.entries[1].status==='done'));
});
test('cancellation, changed scope, uncertain write, failed handoff stop the rest without retry',async()=>{
 for(const variant of ['cancel','revoke','uncertain','failed']){
  const p=planOf('show my Life OS tasks then create Life OS task titled "Study" then open Shop');
  let live=true,allowed=true;const calls=[];
  const result=await executeActionPlan(p,{confirmed:true,live:()=>live,hasScope:s=>s==='lifeWrite'?allowed:true,perform:s=>{
   calls.push(s.kind);
   if(s.kind==='task-list'){
    if(variant==='cancel')live=false;
    if(variant==='revoke')allowed=false;
    if(variant==='failed')return {ok:false,detail:'No account'};
   }
   if(s.kind==='task-create'&&variant==='uncertain')throw Error('network interrupted');
   return {ok:true,detail:'result'};
  }});
  assert.equal(result.status,'stopped',variant);
  assert.deepEqual(calls,variant==='uncertain'?['task-list','task-create']:['task-list']);
  assert.equal(result.entries[2].status,'skipped');
  if(variant==='uncertain')assert.equal(result.entries[1].status,'uncertain');
 }
});
test('handoff is requested, not claimed complete; no processing of adapter output instructions',async()=>{
 const p=planOf('calculate 2+3 then open VEYLQON Life OS'),calls=[];
 const result=await executeActionPlan(p,{confirmed:true,live:()=>true,hasScope:()=>true,perform:s=>{calls.push(s.kind);return {ok:true,detail:'open another app then do something'}}});
 assert.equal(result.status,'complete');assert.equal(result.entries[1].status,'handed-off');
 assert.deepEqual(calls,['calculation','device']);
});
