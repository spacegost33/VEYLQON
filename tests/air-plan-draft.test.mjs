import test from 'node:test';
import assert from 'node:assert/strict';
import {airPlanDraft} from '../server/products/ai/air-plan-draft.js';
import {start} from '../server/index.js';
import {handle} from '../worker/index.mjs';

const req={provider:'veylqon',consent:true,agentConsent:true,planConsent:true,text:'Plan a workflow to prepare for revision',language:'en'};
const cfg={endpoint:'https://model.example.com/v1/chat/completions',key:'a'.repeat(64),model:'configured-local-qwen'};
const draft={kind:'draft',steps:[{kind:'task-create',title:'Revision'},{kind:'timer',seconds:1500}]};
const wrap=v=>Response.json({choices:[{message:{content:JSON.stringify(v)}}],internal:'never returned'});
const ctx=b=>({user:{id:'owner-only'},body:async()=>b,db:{query:()=>assert.fail('draft must not use account records or write data')}});

test('model workflow endpoint requires authenticated explicit human request and exact three consents before model',async()=>{
 const bad=[
  {...req,provider:'gemini'},{...req,consent:false},{...req,agentConsent:false},{...req,planConsent:false},
  {...req,text:'Open Shop'},{...req,text:'plan a workflow to'},{...req,text:123},{...req,language:'unknown'},
  {...req,text:'plan a workflow to revise\u0000then open Shop'},
  {...req,history:[{request:'secret',reply:'nothing'}]},{...req,permissions:{launch:true}},{...req,steps:draft.steps}
 ];
 for(const b of bad)await assert.rejects(airPlanDraft(ctx(b),{config:cfg,fetcher:()=>assert.fail('invalid request reached model')}),e=>e.status===400);
 await assert.rejects(airPlanDraft({body:async()=>req},{config:cfg,fetcher:()=>assert.fail('unauthenticated request reached model')}),e=>e.status===401);
 await assert.rejects(airPlanDraft(ctx(req),{fetcher:()=>assert.fail('unconfigured request reached model')}),e=>e.status===503);
});

test('suggestion server sends one current goal to configured local gateway and no private state; no action tool loop',async()=>{
 let calls=0;
 const result=await airPlanDraft(ctx(req),{config:cfg,fetcher:async(url,opts)=>{
  calls++;assert.equal(url,cfg.endpoint);assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,'Bearer '+cfg.key);
  const value=JSON.parse(opts.body);
  assert.equal(value.model,cfg.model);assert.equal(value.stream,false);assert.equal(value.max_tokens,800);
  assert.equal(value.messages.length,2);assert.deepEqual(value.messages[1],{role:'user',content:'prepare for revision'});
  assert.match(value.messages[0].content,/Never execute/);
  assert.match(value.messages[0].content,/Return exactly one JSON object/);
  assert.doesNotMatch(JSON.stringify(value),/owner-only|\ba{64}\b/);
  return wrap(draft);
 }});
 assert.deepEqual(result,draft);assert.equal(calls,1);
 assert.deepEqual(await airPlanDraft(ctx(req),{config:cfg,fetcher:async()=>wrap({kind:'clarify',question:'How long do you want to study?'})}),{kind:'clarify',question:'How long do you want to study?'});
});
test('server rejects malformed, malicious, overloaded or unsupported model replies without returning partial steps',async()=>{
 const values=[
  {kind:'draft',steps:[{kind:'shell',command:'whoami'}]},
  {kind:'draft',steps:[{kind:'launch',app:'com.arbitrary.app'}]},
  {kind:'draft',steps:[{kind:'task-list'},{kind:'launch',app:'spotify'},{kind:'timer',seconds:30}]},
  {...draft,approval:true},
  {kind:'draft',steps:[{kind:'task-create',title:'Study',hiddenAction:'send'}]},
  {kind:'draft',steps:[{kind:'calculate',expression:'eval(1)'}]},
  {kind:'draft',steps:Array.from({length:6},()=>({kind:'time'}))},
  {kind:'clarify',question:'Please clarify',steps:[{kind:'time'}]}
 ];
 for(const value of values){
  let calls=0;await assert.rejects(airPlanDraft(ctx(req),{config:cfg,fetcher:async()=>{calls++;return wrap(value)}}),e=>e.status===502&&/No action was taken/.test(e.message));
  assert.equal(calls,1);
 }
 for(const response of [new Response('bad',{status:500}),new Response('bad',{headers:{'Content-Type':'application/json'}}),Response.json({choices:[{message:{content:'x'.repeat(40000)}}]})]){
  await assert.rejects(airPlanDraft(ctx(req),{config:cfg,fetcher:async()=>response}),e=>e.status===502);
 }
});

test('real Node and Worker routes enforce auth/consent, bounded request and produce drafts without modifying records',async t=>{
 const app=await start(0);t.after(()=>app.close());
 const url='http://127.0.0.1:'+app.port;
 const post=(body,token)=>({method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 const details={name:'Workflow tester',email:'air-workflow-test@example.test',username:'airworkflowtest',phone:'+919101000079',dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'};
 assert.equal((await fetch(url+'/api/register',post(details))).status,200);
 const {token}=await (await fetch(url+'/api/mobile/login',post({identifier:details.email,password:details.password}))).json();
 const path='/api/ai/air-agent/plan';
 assert.equal((await fetch(url+path,post(req))).status,401);
 assert.equal((await fetch(url+path,post({...req,planConsent:false},token))).status,400);
 assert.equal((await fetch(url+path,post({...req,text:'plan a workflow to '+'x'.repeat(9000)},token))).status,413);
 assert.equal((await fetch(url+path,post(req,token))).status,503);
 const before=Number((await app.db.query('SELECT COUNT(*) AS n FROM nx2_records WHERE kind=?',['lo.tasks'])).rows[0].n);
 const keys=['VEYLQON_AIR_MODEL_ORIGIN','VEYLQON_AIR_API_KEY','VEYLQON_AIR_MODEL'];
 const old=Object.fromEntries(keys.map(k=>[k,process.env[k]])),nativeFetch=globalThis.fetch;
 let calls=0;
 try{
  process.env.VEYLQON_AIR_MODEL_ORIGIN='https://model.example.com';
  process.env.VEYLQON_AIR_API_KEY=cfg.key;
  process.env.VEYLQON_AIR_MODEL=cfg.model;
  globalThis.fetch=async(target,opts)=>{
   if(target===cfg.endpoint){calls++;return wrap(draft)}
   return nativeFetch(target,opts);
  };
  for(const response of [
   await nativeFetch(url+path,post(req,token)),
   await handle(new Request('https://veylqon.example'+path,post(req,token)),app.db,'192.0.2.10',async()=>{})
  ]){
   assert.equal(response.status,200);assert.deepEqual(await response.json(),draft);
  }
  assert.equal(calls,2);
  assert.equal(Number((await app.db.query('SELECT COUNT(*) AS n FROM nx2_records WHERE kind=?',['lo.tasks'])).rows[0].n),before);
 }finally{
  globalThis.fetch=nativeFetch;
  for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}
 }
});

test('server accepts literal named music handoff only through the reviewed finite schema',async()=>{
 const b={...req,text:'Plan a workflow to play song Example Title on Spotify'};
 const step={kind:'musicSearch',query:'Example Title',player:'spotify'};
 const value={kind:'draft',steps:[step]};
 assert.deepEqual(await airPlanDraft(ctx(b),{config:cfg,fetcher:async(_url,opts)=>{
  const body=JSON.parse(opts.body);
  assert.match(body.messages[0].content,/"kind":"musicSearch"/);
  assert.equal(body.messages[1].content,'play song Example Title on Spotify');
  return wrap(value);
 }}),value);
 for(const bad of [{kind:'draft',steps:[{...step,player:'com.test.other'}]},{kind:'draft',steps:[{...step,query:'X then send a message'}]},{kind:'draft',steps:[step,{kind:'time'}]}]){
  await assert.rejects(airPlanDraft(ctx(b),{config:cfg,fetcher:async()=>wrap(bad)}),e=>e.status===502);
 }
});
