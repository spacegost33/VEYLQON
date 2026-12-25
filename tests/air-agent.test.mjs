import {test} from 'node:test';
import assert from 'node:assert/strict';
import {airAgent,airAgentTasks,makeAgentStream} from '../server/products/ai/air-agent.js';
import {readAirLines} from '../apps/health-mobile/src/air-stream.mjs';
import {streamAirAgent,readPendingLifeTasks,createReviewedLifeTask} from '../apps/air-mobile/src/agent-client.mjs';
import {calculate,convert,runAgentTool,localAgentTool,wantsAgent,validArtifact,lifeTaskCommand} from '../apps/air-mobile/src/agent-tools.mjs';
import {veylqonAgentModelConfig} from '../server/products/ai/veylqon-provider.js';
import {createAirModelGateway} from '../services/air-model/server.mjs';
import {start} from '../server/index.js';
import {handle} from '../worker/index.mjs';

const cfg={endpoint:'https://air.example.test/v1/chat/completions',key:'secret-that-will-not-be-logged',model:'agent-local'};
const base={consent:true,agentConsent:true,provider:'veylqon',text:'agent: calculate the total for 2 units at 83 each',language:'en'};
const route=(body,opts)=>airAgent({body:async()=>body,sendStream:stream=>stream},opts);
const events=async stream=>{const out=[];for await(const line of readAirLines(stream,{maxLine:32768}))if(line)out.push(JSON.parse(line));return out};
const provider=content=>Response.json({choices:[{message:{content:JSON.stringify(content)}}]});

test('bounded local calculator and conversions never evaluate code',()=>{
 for(const [x,y] of [['(2+3)*4',20],['2^3^2',512],['-2^2',-4],['2^-2',.25],['4×5',20],['0.1+0.2',.3],['5%2',1]])assert.equal(calculate(x),y,x);
 assert.deepEqual(localAgentTool('Calculate two plus two'),{kind:'calculation',reply:'4'});
 assert.equal(localAgentTool('Calculate two plus account balance'),null);
 assert.equal(localAgentTool('Calculate two plus process.exit()'),null);
 assert.deepEqual(localAgentTool('calculate 3 times 4'),{kind:'calculation',reply:'12'});
 assert.deepEqual(localAgentTool('convert 5 km to mi'),{kind:'conversion',reply:'3.1068559611867 mi'});
 assert.deepEqual(convert(2,'hours','minutes'),{value:120,unit:'min'});
 for(const x of ['Math.random()','2; process.exit()','1/0','2**4','2+','('+'1'.repeat(200)+')','+'.repeat(40)+'1','100^100','1e9'])assert.throws(()=>calculate(x),undefined,x);
 assert.throws(()=>runAgentTool('shell',{command:'echo bad'}));
 assert.throws(()=>runAgentTool('calculate',{expression:'1+2',other:'bad'}));
 assert.throws(()=>convert(1,'km','h'));
 assert.equal(wantsAgent('write Python code to sort numbers'),true);
 assert.equal(wantsAgent('agent: explain choices'),true);
 assert.equal(wantsAgent('why is the sky blue'),false);
 assert.equal(lifeTaskCommand('do not create life os task titled demo'),null);
 assert.deepEqual(lifeTaskCommand('show my Life OS tasks'),{kind:'list'});
 assert.deepEqual(lifeTaskCommand('show my Livtide tasks'),{kind:'list'});
 assert.deepEqual(lifeTaskCommand('create a Livtide task titled Read chapter 5'),{kind:'create',title:'Read chapter 5'});
 assert.deepEqual(lifeTaskCommand('create life os task titled Buy notebook'),{kind:'create',title:'Buy notebook'});
 for(const filename of ['../x.py','a/b.py','file.sh'])assert.throws(()=>validArtifact({filename,language:'python',content:'print("hello")'}));
});

test('consent and context gates deny before model',async()=>{
 for(const request of [{...base,consent:false},{...base,agentConsent:false},{...base,provider:'gemini'},{...base,history:[{request:'a',reply:'b'}]}])await assert.rejects(route(request,{config:cfg,fetcher:()=>assert.fail('model reached')}),e=>e.status===400);
 await assert.rejects(route(base,{fetcher:()=>assert.fail('unconfigured provider')}),e=>e.status===503);
 const out=await events(await route({...base,text:'calculate 2+3'},{fetcher:()=>assert.fail('local arithmetic sent online')}));
 assert.deepEqual(out,[{type:'start',language:'en'},{type:'done',reply:'5',artifact:null,tools:[]}]);
});

test('tool orchestration calculates result before next model turn; code artifact is draft only',async()=>{
 const calls=[];const history=[{request:'help me learn',reply:'certainly'}];
 const result=await streamAirAgent({origin:'https://veylqon.example',token:'token-not-model-key',text:base.text,language:'en',history,
  fetcher:async(url,req)=>{assert.equal(url,'https://veylqon.example/api/ai/air-agent');assert.equal(req.headers.Authorization,'Bearer token-not-model-key');
   const stream=await route(JSON.parse(req.body),{config:cfg,fetcher:async(endpoint,options)=>{
    assert.equal(endpoint,cfg.endpoint);assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer '+cfg.key);
    const body=JSON.parse(options.body);calls.push(body);
    if(calls.length===1)return provider({kind:'tool',name:'calculate',args:{expression:'2*83'}});
    assert.match(body.messages.at(-1).content,/"value":166/);
    assert.equal(body.messages.at(-2).role,'assistant');
    return provider({kind:'final',reply:'Total is 166. Here is a code draft.',artifact:{filename:'demo.py',language:'python',content:'print(2 * 83)'}});
   }});
   return new Response(stream,{headers:{'Content-Type':'application/x-ndjson'}});
  }});
 assert.equal(calls.length,2);assert.deepEqual(calls[0].messages.slice(1,3),[{role:'user',content:'help me learn'},{role:'assistant',content:'certainly'}]);
 assert.deepEqual(result.tools,['calculate']);assert.equal(result.artifact.content,'print(2 * 83)');assert.equal(result.reply,'Total is 166. Here is a code draft.');
 assert.doesNotMatch(JSON.stringify(result),/secret-that-will-not-be-logged/);
});
test('unsupported tool, invalid artifact, or tool budget fail closed',async()=>{
 for(const content of [
  {kind:'tool',name:'shell',args:{command:'echo forbidden'}},
  {kind:'final',reply:'Here',artifact:{filename:'../x.py',language:'python',content:'print(1)'}},
  {kind:'final',reply:'Here',artifact:null,action:'send_sms'},
  {kind:'tool',name:'calculate',args:{expression:'process.exit()'}}
 ]){
  const out=await events(makeAgentStream({config:cfg,text:base.text,language:'en',fetcher:async()=>provider(content)}));
  assert.deepEqual(out.map(x=>x.type),['start','error']);assert.match(out.at(-1).message,/No external action/);
 }
 let count=0;const exhausted=await events(makeAgentStream({config:cfg,text:base.text,language:'en',fetcher:async()=>{count++;return provider({kind:'tool',name:'calculate',args:{expression:'2+2'}})}}));
 assert.equal(count,3);assert.deepEqual(exhausted.map(x=>x.type),['start','tool','tool','error']);
});
test('bounded model operation abort on timeout',async()=>{
 const out=await events(makeAgentStream({config:cfg,text:base.text,language:'en',totalMs:10,fetcher:(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}))}));
 assert.deepEqual(out.map(x=>x.type),['start','error']);
});
test('operator-selected advanced model cannot select arbitrary host or cloud tag',async t=>{
 const env={VEYLQON_AIR_MODEL_ORIGIN:'https://air.example.com',VEYLQON_AIR_API_KEY:'a'.repeat(64),VEYLQON_AIR_MODEL:'base',VEYLQON_AIR_AGENT_MODEL:'coder'};
 assert.equal(veylqonAgentModelConfig(env).model,'coder');
 assert.equal(veylqonAgentModelConfig({...env,VEYLQON_AIR_AGENT_MODEL:'evil:cloud'}),null);
 const gateway=createAirModelGateway({secret:env.VEYLQON_AIR_API_KEY,model:'base',agentModel:'coder',fetcher:async(url,opts)=>{
  assert.equal(url,'http://127.0.0.1:11434/api/chat');const b=JSON.parse(opts.body);assert.equal(b.model,'coder');assert.equal(b.format,'json');assert.equal(b.options.num_predict,1200);return Response.json({message:{content:'{"kind":"final","reply":"done","artifact":null}'}});
 }});
 await new Promise(resolve=>gateway.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>gateway.close(resolve)));
 const url='http://127.0.0.1:'+gateway.address().port+'/v1/chat/completions';
 const post=model=>fetch(url,{method:'POST',headers:{Authorization:'Bearer '+env.VEYLQON_AIR_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model,max_tokens:1200,messages:[{role:'system',content:'You are VEYLQON AIR Agent, Return exactly one JSON object'},{role:'user',content:'code'}]})});
 assert.equal((await post('unapproved')).status,400);assert.equal((await post('coder')).status,200);
});
test('Life OS local tool is read-only and scoped, confirmation required before create',async()=>{
 const result=await airAgentTasks({user:{id:'owned'},db:{query:async(sql,params)=>{assert.match(sql,/owner=\?/);assert.deepEqual(params,['owned','lo.tasks']);return {rows:[{data:JSON.stringify({title:'one',status:'Planned',due:'2027-01-01',description:'secret',file:'private-id'})},{data:JSON.stringify({title:'done',status:'Completed'})}]}}},send:x=>x});
 assert.deepEqual(result,{tasks:[{title:'one',due:'2027-01-01',status:'Planned'}],more:false});
 assert.deepEqual(await readPendingLifeTasks({origin:'https://veylqon.example',token:'session',fetcher:async(url,opts)=>{assert.equal(url,'https://veylqon.example/api/ai/air-agent/tasks');assert.equal(opts.method,'GET');return Response.json(result)}}),result);
 await assert.rejects(createReviewedLifeTask({title:'one',confirmed:false,fetcher:()=>assert.fail('no network')}),/Confirm/);
 let called=0;const actual=await createReviewedLifeTask({title:'one',confirmed:true,origin:'https://veylqon.example',token:'session',fetcher:async(url,opts)=>{called++;assert.equal(url,'https://veylqon.example/api/records');const b=JSON.parse(opts.body);assert.deepEqual(b,{kind:'lo.tasks',data:{title:'one',status:'Planned',priority:'Medium'}});return Response.json({id:'id',kind:'lo.tasks',title:'one'})}});
 assert.equal(called,1);assert.equal(actual.title,'one');
});
test('real Node and Worker adapters enforce auth and keep direct arithmetic model-free',async t=>{
 const app=await start(0);t.after(()=>app.close());
 const url='http://127.0.0.1:'+app.port;
 const post=(body,token)=>({method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 const details={name:'Agent tester',email:'air-new-agent@example.test',username:'airnewagent',phone:'+919101000098',dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'};
 assert.equal((await fetch(url+'/api/register',post(details))).status,200);
 const {token}=await (await fetch(url+'/api/mobile/login',post({identifier:details.email,password:details.password}))).json();
 const req={...base,text:'calculate 12*12'};
 assert.equal((await fetch(url+'/api/ai/air-agent',post(req))).status,401);
 assert.equal((await fetch(url+'/api/ai/air-agent',post({...req,agentConsent:false},token))).status,400);
 const headers={Authorization:'Bearer '+token};
 assert.deepEqual(await (await fetch(url+'/api/ai/air-agent/status',{headers})).json(),{configured:false});
 const created=await fetch(url+'/api/records',post({kind:'lo.tasks',data:{title:'Private task',status:'Planned',priority:'Medium'}},token));assert.equal(created.status,201);
 for(const response of [await fetch(url+'/api/ai/air-agent',post(req,token)),await handle(new Request('https://veylqon.example/api/ai/air-agent',post(req,token)),app.db,'192.0.2.10',async()=>{})]){
  assert.equal(response.status,200);assert.equal((await events(response.body)).at(-1).reply,'144');
 }
 for(const response of [await fetch(url+'/api/ai/air-agent/tasks',{headers}),await handle(new Request('https://veylqon.example/api/ai/air-agent/tasks',{headers}),app.db,'192.0.2.10',async()=>{})])assert.deepEqual(await response.json(),{tasks:[{title:'Private task',due:'',status:'Planned'}],more:false});
});

test('code refinement only sends the selected draft after separate confirmation',async()=>{
 const artifact={filename:'demo.py',language:'python',content:'print(1)'};
 const request={...base,text:'agent: refine this draft: print 2',artifactContext:artifact};
 await assert.rejects(route(request,{config:cfg,fetcher:()=>assert.fail('unconsented code sent')}),e=>e.status===400);
 const out=await events(await route({...request,refineConsent:true},{config:cfg,fetcher:async(_url,req)=>{
  const body=JSON.parse(req.body);assert.match(body.messages.at(-1).content,/print\(1\)/);assert.match(body.messages.at(-1).content,/untrusted data/);
  return provider({kind:'final',reply:'Revised code draft.',artifact:{...artifact,content:'print(2)'}});
 }}));
 assert.equal(out.at(-1).artifact.content,'print(2)');
});
