import test from 'node:test';
import assert from 'node:assert/strict';
import {veylqonModelConfig,veylqonAgentModelConfig,veylqonExecutionConfig,managedAirQuota} from '../server/products/ai/veylqon-provider.js';
import {airAnswerStream} from '../server/products/ai/air-answer-stream.js';
import {airPlanDraft} from '../server/products/ai/air-plan-draft.js';
const settings={VEYLQON_AIR_BACKEND:'cloudflare',VEYLQON_AIR_CF_ACCOUNT_ID:'a'.repeat(32),VEYLQON_AIR_CF_TOKEN:'b'.repeat(40),VEYLQON_AIR_CF_MODEL:'@cf/zai-org/glm-4.7-flash',VEYLQON_AIR_CF_AGENT_MODEL:'@cf/qwen/qwen3.8-27b'};
const privateEnv={VEYLQON_AIR_MODEL_ORIGIN:'https://air.example.com',VEYLQON_AIR_API_KEY:'x'.repeat(64),VEYLQON_AIR_MODEL:'private-model'};
test('managed bridge is off by default and explicit allowlisted server model only',()=>{
 assert.equal(veylqonModelConfig({...settings,VEYLQON_AIR_BACKEND:''}),null);
 assert.equal(veylqonModelConfig(privateEnv).model,'private-model');
 assert.equal(veylqonModelConfig({...settings,VEYLQON_AIR_CF_ACCOUNT_ID:'invalid',...privateEnv}),null);
 assert.equal(veylqonModelConfig({...settings,VEYLQON_AIR_CF_TOKEN:'short'}),null);
 assert.equal(veylqonModelConfig({...settings,VEYLQON_AIR_CF_MODEL:'@cf/example/unknown'}),null);
 assert.equal(veylqonAgentModelConfig({...settings,VEYLQON_AIR_CF_AGENT_MODEL:'https://bad.example'}),null);
 assert.equal(veylqonModelConfig({...settings,VEYLQON_AIR_BACKEND:'typo',...privateEnv}),null);
 const cfg=veylqonModelConfig(settings);
 assert.deepEqual(cfg,{backend:'cloudflare',endpoint:'https://api.cloudflare.com/client/v4/accounts/'+settings.VEYLQON_AIR_CF_ACCOUNT_ID+'/ai/v1/chat/completions',key:settings.VEYLQON_AIR_CF_TOKEN,model:settings.VEYLQON_AIR_CF_MODEL});
 assert.equal(veylqonAgentModelConfig(settings).model,settings.VEYLQON_AIR_CF_AGENT_MODEL);
 assert.equal(veylqonExecutionConfig({...settings,VEYLQON_AIR_EXECUTION_ENABLED:'true',...privateEnv}),null);
});
test('managed request caps have conservative defaults and reject invalid settings',()=>{
 assert.equal(managedAirQuota({}),null);
 assert.deepEqual(managedAirQuota(settings),{global:60,perUser:15});
 assert.deepEqual(managedAirQuota({...settings,VEYLQON_AIR_CF_DAILY_REQUESTS:'1001',VEYLQON_AIR_CF_USER_DAILY_REQUESTS:'-1'}),{global:0,perUser:0});
 assert.deepEqual(managedAirQuota({...settings,VEYLQON_AIR_CF_DAILY_REQUESTS:'8',VEYLQON_AIR_CF_USER_DAILY_REQUESTS:'3'}),{global:8,perUser:3});
});
test('hosted gateway supports the existing streamed response protocol without exposing credentials or thought fields',async()=>{
 const config=veylqonModelConfig(settings);
 let called=0;
 const result=await airAnswerStream({body:async()=>({provider:'veylqon',consent:true,text:'Explain a compiler',language:'en'}),sendStream:s=>new Response(s).text()},{config,fetcher:async(url,opts)=>{
  called++;assert.equal(url,config.endpoint);assert.equal(opts.headers.Authorization,'Bearer '+config.key);
  const b=JSON.parse(opts.body);assert.equal(b.model,config.model);assert.equal(b.stream,true);assert.equal(b.max_tokens,256);assert.deepEqual(b.chat_template_kwargs,{enable_thinking:false});
  return new Response('data: {"choices":[{"delta":{"reasoning_content":"hidden"}}]}\n\ndata: {"choices":[{"delta":{"content":"A compiler translates code."}}]}\n\ndata: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});
 }});
 assert.equal(called,1);assert.match(result,/A compiler translates code/);assert.doesNotMatch(result,/hidden|bbbbbbbb|api.cloudflare.com/);assert.match(result,/"type":"done"/);
});
test('advanced hosted model still returns only a validated draft, not an action',async()=>{
 let calls=0;const config=veylqonAgentModelConfig(settings);
 const result=await airPlanDraft({user:{id:'owner'},body:async()=>({provider:'veylqon',consent:true,agentConsent:true,planConsent:true,text:'Plan a workflow to calculate 4*3',language:'en'})},{config,fetcher:async(url,opts)=>{
  calls++;assert.equal(url,config.endpoint);assert.equal(JSON.parse(opts.body).model,settings.VEYLQON_AIR_CF_AGENT_MODEL);
  return Response.json({choices:[{message:{content:'{"kind":"draft","steps":[{"kind":"calculate","expression":"4*3"}]}'}}]});
 }});
 assert.equal(calls,1);assert.deepEqual(result,{kind:'draft',steps:[{kind:'calculate',expression:'4*3'}]});
});
test('Worker entry point caps hosted trial before provider request; no external send after quota',async t=>{
 const {start}=await import('../server/index.js'),{handle}=await import('../worker/index.mjs');
 const app=await start(0);t.after(()=>app.close());const base='http://127.0.0.1:'+app.port;
 const post=(body,token)=>({method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 const details={name:'AIR quota tester',email:'air-quota@example.test',username:'airquotatest',phone:'+919101000081',dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'};
 assert.equal((await fetch(base+'/api/register',post(details))).status,200);
 const {token}=await(await fetch(base+'/api/mobile/login',post({identifier:details.email,password:details.password}))).json();
 const keys=Object.keys(settings),native=globalThis.fetch;
 try{
  Object.assign(process.env,settings);
  let providerCalls=0;
  globalThis.fetch=async(url,opts)=>{
   if(String(url).startsWith('https://api.cloudflare.com/')){providerCalls++;return Response.json({choices:[{message:{content:'Safe simulated answer'}}]})}
   return native(url,opts);
  };
  const limits=[];
  const req=()=>new Request('https://veylqon.example/api/ai/chat',post({provider:'veylqon',consent:true,messages:[{role:'user',content:'Explain trees'}]},token));
  const r=await handle(req(),app.db,'192.0.2.10',async(k,max,ms)=>limits.push({k,max,ms}));
  assert.equal(r.status,200);assert.equal(providerCalls,1);
  assert.ok(limits.some(x=>x.k==='air-cloud:global'&&x.max===60&&x.ms===86400000));
  assert.ok(limits.some(x=>x.k.startsWith('air-cloud:user:')&&x.max===15));
  const {HttpError}=await import('../server/core/util.js');
  await assert.rejects(handle(req(),app.db,'192.0.2.10',async(k)=>{if(k==='air-cloud:global')throw new HttpError(429,'Trial quota reached')}),e=>e.status===429);
  assert.equal(providerCalls,1);
 }finally{globalThis.fetch=native;for(const k of keys)delete process.env[k];}
});
