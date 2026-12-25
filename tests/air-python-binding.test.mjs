import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {pythonAirClient,pythonAirHealthy} from '../server/products/ai/air-python-binding.js';
import {airAnswerStream} from '../server/products/ai/air-answer-stream.js';
import {airAgent} from '../server/products/ai/air-agent.js';
import {airPlanDraft} from '../server/products/ai/air-plan-draft.js';

const fixture=fileURLToPath(new URL('../services/air-python/bridge_fixture.py',import.meta.url));
const setup=(t)=>{
 const env={VEYLQON_AIR_AGENT_ENGINE:'python',VEYLQON_AIR_BACKEND:'cloudflare',VEYLQON_AIR_PYTHON_SECRET:'a'.repeat(64)};
 const prev=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);
 t.after(()=>{for(const [k,v] of Object.entries(prev)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
 const calls=[];
 const binding={async fetch(req){
  assert.equal(req.headers.get('X-AIR-Internal'),env.VEYLQON_AIR_PYTHON_SECRET);
  assert.equal(req.headers.has('Authorization'),false);
  assert.equal(req.headers.has('Cookie'),false);
  const path=new URL(req.url).pathname.slice(1),data=await req.json();
  calls.push({path,data});
  const replies=path==='plan'?[{kind:'draft',steps:[{kind:'timer',seconds:300}]}]:[{kind:'tool',name:'calculate',args:{expression:'4*5'}},{kind:'final',reply:'Twenty.',artifact:null}];
  const p=spawnSync('python3',[fixture],{input:JSON.stringify({path,data,replies}),encoding:'utf8'});
  assert.equal(p.status,0,p.stderr);
  const result=JSON.parse(p.stdout);
  return path==='answer'?new Response(result.stream,{headers:{'Content-Type':'text/event-stream'}}):Response.json(result);
 }};
 return {binding,calls};
};
const text='Explain DNS to a student';
const answer={provider:'veylqon',consent:true,text,language:'en'};
const agent={...answer,agentConsent:true,text:'Explain arithmetic using a multiplication example'};
const plan={...answer,agentConsent:true,planConsent:true,text:'Plan a workflow to set a five-minute timer'};
const stream=async s=>(await new Response(s).text()).trim().split('\n').map(JSON.parse);

test('Python routing is explicit and requires quota configuration and private binding',t=>{
 const {binding}=setup(t);
 assert.ok(pythonAirClient({airPython:binding}));
 process.env.VEYLQON_AIR_BACKEND='private';
 assert.throws(()=>pythonAirClient({airPython:binding}),e=>e.status===503);
 delete process.env.VEYLQON_AIR_AGENT_ENGINE;
 assert.equal(pythonAirClient({airPython:binding}),null);
});

test('private health check invokes the actual bound worker without model input or credentials in the body',async t=>{
 const {binding}=setup(t);
 const check={async fetch(req){assert.equal(new URL(req.url).pathname,'/probe');assert.equal(req.headers.get('X-AIR-Internal'),'a'.repeat(64));assert.deepEqual(await req.json(),{});return Response.json({ready:true})}};
 assert.equal(await pythonAirHealthy({airPython:check}),true);
 assert.equal(await pythonAirHealthy({airPython:{fetch:async()=>Response.json({ready:false})}}),false);
 assert.equal(await pythonAirHealthy({airPython:{fetch:async()=>new Response('Not found',{status:404})}}),false);
 assert.equal(await pythonAirHealthy({}),false);
});

test('real Python answer, agent loop and reviewed plan via existing route entry functions',async t=>{
 const {binding,calls}=setup(t);
 const context=b=>({body:async()=>b,sendStream:stream,user:{id:'private-user'},airPython:binding});
 const a=await airAnswerStream(context(answer));
 assert.deepEqual(a.map(x=>x.type),['start','delta','done']);
 assert.match(a[1].text,/DNS/);
 const b=await airAgent(context(agent));
 assert.deepEqual(b.map(x=>x.type),['start','tool','done']);
 assert.equal(b[2].reply,'Twenty.');
 const c=await airPlanDraft(context(plan));
 assert.deepEqual(c,{kind:'draft',steps:[{kind:'timer',seconds:300}]});
 assert.equal(calls.length,3);
 assert.ok(calls.every(c=>!JSON.stringify(c.data).includes('private-user')));
 assert.equal(calls[2].data.text,'set a five-minute timer');
});

test('consent rejection and local tools avoid Python; malformed result cannot propose unapproved action',async t=>{
 const {binding,calls}=setup(t);
 const context=b=>({body:async()=>b,sendStream:stream,user:{id:'owner'},airPython:binding});
 await assert.rejects(airAnswerStream(context({...answer,consent:false})));
 const result=await airAgent(context({...agent,text:'Calculate 2+2'}));
 assert.equal(result.at(-1).reply,'4');
 assert.equal(calls.length,0);
 const bad={fetch:async()=>Response.json({kind:'draft',steps:[{kind:'send',message:'hi'}]})};
 await assert.rejects(airPlanDraft({...context(plan),airPython:bad}),e=>e.status===502);
});

test('authenticated Worker HTTP boundary applies quotas before private Python invocation',async t=>{
 const {binding,calls}=setup(t);
 const [{start},{handle},{HttpError}]=await Promise.all([import('../server/index.js'),import('../worker/index.mjs'),import('../server/core/util.js')]);
 const app=await start(0);t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.port;
 const post=(body,token)=>({method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 const owner={name:'AIR Python tester',email:'air-python@example.test',username:'airpythontest',phone:'+919101000082',dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'};
 assert.equal((await fetch(base+'/api/register',post(owner))).status,200);
 const {token}=await(await fetch(base+'/api/mobile/login',post({identifier:owner.email,password:owner.password}))).json();
 const make=(auth)=>new Request('https://veylqon.example/api/ai/air-agent',post(agent,auth));
 await assert.rejects(handle(make(undefined),app.db,'192.0.2.10',async()=>{},binding),e=>e.status===401);
 assert.equal(calls.length,0);
 const rates=[];
 let r=await handle(make(token),app.db,'192.0.2.10',async(k,max,ms)=>rates.push({k,max,ms}),binding);
 assert.equal(r.status,200);
 assert.match(await r.text(),/"type":"done"/);
 assert.equal(calls.length,1);
 assert.ok(rates.some(x=>x.k==='air-cloud:global'&&x.ms===86400000));
 assert.ok(rates.some(x=>x.k.startsWith('air-cloud:user:')));
 await assert.rejects(handle(make(token),app.db,'192.0.2.10',async(k)=>{if(k==='air-cloud:global')throw new HttpError(429,'Trial quota reached')},binding),e=>e.status===429);
 assert.equal(calls.length,1);
});
