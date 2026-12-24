import test from 'node:test';
import assert from 'node:assert/strict';
import {modelPlanRequest,validateSuggestedDraft} from '../src/air-plan-schema.mjs';
import {buildSuggestedActionPlan,actionPlanPreview,executeActionPlan} from '../src/air-action-plan.mjs';
import {requestWorkflowDraft} from '../src/air-plan-client.mjs';

const draft={kind:'draft',steps:[{kind:'calculate',expression:'12*7'},{kind:'task-list'},{kind:'task-create',title:'Study'},{kind:'timer',seconds:1500}]};
const request='Hey AIR, plan a workflow to help me focus';
test('only an explicit human draft request selects the separate model path',()=>{
 assert.deepEqual(modelPlanRequest(request),{goal:'help me focus'});
 assert.deepEqual(modelPlanRequest('Could you draft a workflow for exam revision'),{goal:'exam revision'});
 assert.deepEqual(modelPlanRequest('plan a workflow to'),{goal:null});
 assert.deepEqual(modelPlanRequest('plan a workflow to read\nrecords'),{goal:null});
 for(const raw of ['workflow: calculate 2+3 then open Shop','plan a workflow: calculate 2+3 then open Shop','help me focus','write code to plan tasks','tell me how to plan a workflow','don\'t plan a workflow to create a task','text Rohan saying plan a workflow to study'])assert.equal(modelPlanRequest(raw),null,raw);
});
test('typed protocol rejects unrecognized tools, raw text, extra fields, bad values, multiple handoffs and ambiguous shape',()=>{
 assert.deepEqual(validateSuggestedDraft(draft),draft);
 assert.deepEqual(validateSuggestedDraft({kind:'clarify',question:'What alarm time do you mean?'}),{kind:'clarify',question:'What alarm time do you mean?'});
 const bad=[
  null,'open Shop',{kind:'draft',steps:['open Shop']},{kind:'draft',steps:[]},{kind:'draft',steps:Array(2)},
  {...draft,approved:true},{kind:'draft',steps:[{kind:'launch',app:'veylqon shop',confirmed:true}]},
  {kind:'draft',steps:[{kind:'launch',app:'https://evil.example'}]},
  {kind:'draft',steps:[{kind:'launch',app:'com.example.unknown'}]},
  {kind:'draft',steps:[{kind:'message',recipient:'parent',body:'hello'}]},
  {kind:'draft',steps:[{kind:'shell',command:'whoami'}]},
  {kind:'draft',steps:[{kind:'task-create',title:'bad\u202e'}]},
  {kind:'draft',steps:[{kind:'health',review:'hike.delete'}]},
  {kind:'draft',steps:[{kind:'calculate',expression:'process.exit()'}]},
  {kind:'draft',steps:[{kind:'calculate',expression:'1/0'}]},
  {kind:'draft',steps:[{kind:'convert',value:2,from:'km',to:'minutes'}]},
  {kind:'draft',steps:[{kind:'alarm',hour:6,minute:80}]},
  {kind:'draft',steps:[{kind:'timer',seconds:0}]},
  {kind:'draft',steps:[{kind:'media',action:'swipe'}]},
  {kind:'draft',steps:[{kind:'launch',app:'spotify'},{kind:'time'}]},
  {kind:'draft',steps:[{kind:'timer',seconds:30},{kind:'launch',app:'spotify'}]},
  {kind:'draft',steps:Array.from({length:6},()=>({kind:'time'}))},
  {kind:'clarify',question:'More details?',steps:[{kind:'time'}]},
 ];
 for(const value of bad)assert.throws(()=>validateSuggestedDraft(value),undefined,JSON.stringify(value));
});
test('typed suggestions cannot mint a plan without draft consent and cannot run without explicit second review',async()=>{
 assert.ok(buildSuggestedActionPlan(draft).error);
 assert.ok(buildSuggestedActionPlan({kind:'draft',steps:['open Shop']},{modelConsent:true}).error);
 const p=buildSuggestedActionPlan(draft,{modelConsent:true}).plan;
 assert.equal(p.source,'model-suggestion');
 assert.match(actionPlanPreview(p),/12\*7[\s\S]+Title: Study[\s\S]+1500 seconds/);
 assert.equal(p.steps[0].answer,'84');
 const calls=[],opts={live:()=>true,hasScope:()=>true,perform:s=>{calls.push(s.kind);return {ok:true,detail:'result'}}};
 await assert.rejects(executeActionPlan(p,{...opts,confirmed:false}),/confirm/i);
 assert.deepEqual(calls,[]);
 assert.equal((await executeActionPlan(p,{...opts,confirmed:true})).status,'complete');
 assert.deepEqual(calls,['calculation','task-list','task-create','device']);
 await assert.rejects(executeActionPlan(p,{...opts,confirmed:true}),/fresh workflow/);
});
test('draft client sends exactly current request after consent, revalidates response and never executes actions',async()=>{
 const opts={origin:'https://veylqon.example',token:'session',text:request,language:'en'};
 let calls=0;
 await assert.rejects(requestWorkflowDraft({...opts,fetcher:()=>assert.fail('not consented')}),/confirm/i);
 await assert.rejects(requestWorkflowDraft({...opts,confirmed:true,text:'open Shop',fetcher:()=>assert.fail('not explicit')}),/invalid/i);
 assert.deepEqual(await requestWorkflowDraft({...opts,confirmed:true,fetcher:async(url,req)=>{
  calls++;assert.equal(url,'https://veylqon.example/api/ai/air-agent/plan');
  assert.equal(req.headers.Authorization,'Bearer session');assert.equal(req.redirect,'error');assert.equal(req.credentials,'omit');
  assert.deepEqual(JSON.parse(req.body),{provider:'veylqon',consent:true,agentConsent:true,planConsent:true,text:request,language:'en'});
  return Response.json(draft);
 }}),draft);
 assert.equal(calls,1);
 await assert.rejects(requestWorkflowDraft({...opts,confirmed:true,fetcher:async()=>Response.json({kind:'draft',steps:[{kind:'shell',command:'ls'}]})}),/unsupported/i);
 const ctl=new AbortController();ctl.abort();
 await assert.rejects(requestWorkflowDraft({...opts,confirmed:true,signal:ctl.signal,fetcher:()=>assert.fail('aborted')}),/cancel/i);
});
test('model song proposals are finite, literal, reviewed, and must be the final handoff',async()=>{
 const {naturalModelAction}=await import('../src/air-plan-schema.mjs');
 const s={kind:'musicSearch',query:'Example Title',player:'spotify'};
 const plan=buildSuggestedActionPlan({kind:'draft',steps:[s]},{modelConsent:true}).plan;
 assert.equal(plan.steps[0].scope,'media');assert.equal(plan.steps[0].handoff,true);
 assert.match(actionPlanPreview(plan),/Example Title · Spotify/);
 for(const bad of [{...s,player:'evil'},{...s,query:'X then open settings'},{...s,uri:'https://example.test'}])assert.throws(()=>validateSuggestedDraft({kind:'draft',steps:[bad]}));
 assert.throws(()=>validateSuggestedDraft({kind:'draft',steps:[s,{kind:'time'}]}));
 assert.equal(naturalModelAction('Could you wake me at half past six'), 'plan a workflow to Could you wake me at half past six');
 for(const text of ['what time is it','open Instagram and scroll','open bank','play music then send text','do not set alarm','create task titled password abc','open https://example.test'])assert.equal(naturalModelAction(text),null,text);
});
