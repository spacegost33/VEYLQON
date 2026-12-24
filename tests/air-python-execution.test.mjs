import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPythonSandbox} from '../services/air-model/python-sandbox.mjs';
import {createAirModelGateway} from '../services/air-model/server.mjs';
import {airAgentExecute,makeAgentStream} from '../server/products/ai/air-agent.js';
import {veylqonExecutionConfig} from '../server/products/ai/veylqon-provider.js';
import {executeReviewedPythonDraft} from '../apps/air-mobile/src/agent-client.mjs';
import {readAirLines} from '../apps/health-mobile/src/air-stream.mjs';
import {start} from '../server/index.js';

const artifact={filename:'answer.py',language:'python',content:'print(6*7)'};
const result={status:'completed',stdout:'42\n',stderr:'',exitCode:0};
const request={consent:true,confirmed:true,artifact};
const cfg={endpoint:'https://model.example.test/v1/air/sandbox/python',key:'a'.repeat(64)};
const context=b=>({user:{id:'owner-only'},body:async()=>b});

test('Python execution is separately authenticated, confirmed and explicitly enabled',async()=>{
 const env={VEYLQON_AIR_MODEL_ORIGIN:'https://model.example.com',VEYLQON_AIR_MODEL:'local',VEYLQON_AIR_API_KEY:cfg.key};
 assert.equal(veylqonExecutionConfig(env),null);
 assert.equal(veylqonExecutionConfig({...env,VEYLQON_AIR_EXECUTION_ENABLED:'true'}).endpoint,'https://model.example.com/v1/air/sandbox/python');
 for(const bad of [{...request,consent:false},{...request,confirmed:false},{...request,artifact:{filename:'x.sh',language:'shell',content:'echo 1'}},{...request,artifact:{...artifact,filename:'../evil.py'}}])
  await assert.rejects(airAgentExecute(context(bad),{config:cfg,fetcher:()=>assert.fail('unapproved execution')}),e=>e.status===400);
 await assert.rejects(airAgentExecute({body:async()=>request},{config:cfg,fetcher:()=>assert.fail('unapproved execution')}),e=>e.status===401);
 await assert.rejects(airAgentExecute(context(request),{fetcher:()=>assert.fail('disabled execution')}),e=>e.status===503);
 const response=await airAgentExecute(context(request),{config:cfg,fetcher:async(url,req)=>{
  assert.equal(url,cfg.endpoint);assert.equal(req.redirect,'error');assert.equal(req.headers.Authorization,'Bearer '+cfg.key);assert.deepEqual(JSON.parse(req.body),{code:artifact.content});
  return Response.json({...result,hostSecret:'not-returned'});
 }});
 assert.deepEqual(response,result);
});
test('phone only sends reviewed Python source once and displays bounded actual output',async()=>{
 await assert.rejects(executeReviewedPythonDraft({origin:'https://veylqon.example',token:'session',artifact,confirmed:false,fetcher:()=>assert.fail('automatic run')}),/Confirm/);
 const out=await executeReviewedPythonDraft({origin:'https://veylqon.example',token:'session',artifact,confirmed:true,fetcher:async(url,opts)=>{
  assert.equal(url,'https://veylqon.example/api/ai/air-agent/execute');assert.equal(opts.headers.Authorization,'Bearer session');assert.deepEqual(JSON.parse(opts.body),request);
  return Response.json(result);
 }});
 assert.deepEqual(out,result);
 let calls=0;
 await assert.rejects(executeReviewedPythonDraft({origin:'https://veylqon.example',token:'session',artifact,confirmed:true,fetcher:async()=>{calls++;return Response.json({status:'completed',stdout:'x'.repeat(20000),stderr:'',exitCode:0})}}),/unavailable/);
 assert.equal(calls,1);
});
test('model tool outputs cannot invoke the execution endpoint',async()=>{
 let out=[];const stream=makeAgentStream({config:{endpoint:'https://model.example.test/v1/chat/completions',key:cfg.key,model:'local'},text:'agent: execute me',language:'en',fetcher:async(url)=>{
  assert.match(url,/chat\/completions$/);
  return Response.json({choices:[{message:{content:JSON.stringify({kind:'tool',name:'execute',args:{code:'print(42)'}})}}]});
 }});
 for await(const l of readAirLines(stream))out.push(JSON.parse(l));
 assert.deepEqual(out.map(x=>x.type),['start','error']);
});
test('private gateway execution auth, disabled behavior and exact source allowlist',async t=>{
 const secret=cfg.key;
 const servers=[createAirModelGateway({secret,model:'local'}),createAirModelGateway({secret,model:'local',pythonSandbox:async code=>{assert.equal(code,artifact.content);return result},fetcher:()=>assert.fail('execution went to LLM')})];
 for(const server of servers){await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)))}
 const post=(server,b,key=secret)=>fetch('http://127.0.0.1:'+server.address().port+'/v1/air/sandbox/python',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(b)});
 assert.equal((await post(servers[1],{code:artifact.content},'wrong')).status,401);
 assert.equal((await post(servers[0],{code:artifact.content})).status,503);
 assert.equal((await post(servers[1],{code:artifact.content,path:'/etc/passwd'})).status,400);
 assert.deepEqual(await (await post(servers[1],{code:artifact.content})).json(),result);
});
test('real Node endpoint rejects unsigned requests and configured-off execution',async t=>{
 const app=await start(0);t.after(()=>app.close());
 const url='http://127.0.0.1:'+app.port;
 const post=(body,token)=>({method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 const registration={name:'Runner tester',email:'air-sandbox@example.test',username:'airsandbox',phone:'+919101000099',dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'};
 assert.equal((await fetch(url+'/api/register',post(registration))).status,200);
 const {token}=await (await fetch(url+'/api/mobile/login',post({identifier:registration.email,password:registration.password}))).json();
 assert.equal((await fetch(url+'/api/ai/air-agent/execute',post(request))).status,401);
 assert.equal((await fetch(url+'/api/ai/air-agent/execute',post({...request,confirmed:false},token))).status,400);
 assert.equal((await fetch(url+'/api/ai/air-agent/execute',post(request,token))).status,503);
});
// Opt in only on a suitable non-root Linux execution host. This is a real
// probe, not mocked. Unsupported hosts must fail boot rather than weaken policy.
test('real Linux sandbox enforces non-root, private-path, process, network, output, memory, file and timeout limits',{skip:process.env.AIR_SANDBOX_TEST!=='1'},async()=>{
 const run=await createPythonSandbox();
 assert.deepEqual(await run(artifact.content),result);
 const shape=await run('import os\nprint(os.getuid())\nprint(os.path.exists("/workspace"))\nprint(os.path.exists("/etc/passwd"))\nprint(os.getenv("VEYLQON_AIR_API_KEY"))');
 assert.match(shape.stdout,/^\d+\nFalse\nFalse\nNone\n$/);assert.doesNotMatch(shape.stdout,/^0\n/);
 for(const code of ['import os\nos.fork()','import os\nos.execv("/usr/bin/python3",["python3","-c","print(1)"])','import socket\nsocket.socket()','open("/etc/passwd").read()','open("/write-root","w")','x=bytearray(512*1024*1024)','open("/tmp/x","wb").write(b"x"*1024*1024)']){
  assert.equal((await run(code)).status,'failed',code);
 }
 const flooded=await run('print("x"*100000)');assert.equal(flooded.status,'output-limit');assert.ok(flooded.stdout.length<=16384);
 const cpu=Date.now();assert.equal((await run('while True: pass')).status,'failed');assert.ok(Date.now()-cpu<5500);
 const wall=Date.now();assert.equal((await run('import time\ntime.sleep(10)')).status,'timeout');assert.ok(Date.now()-wall<8000);
 const one=run('import time\ntime.sleep(.3)');assert.equal((await run('print(42)')).status,'busy');assert.equal((await one).status,'completed');
 const abort=new AbortController();const running=run('import time\ntime.sleep(10)',{signal:abort.signal});setTimeout(()=>abort.abort(),100);assert.equal((await running).status,'cancelled');
 assert.deepEqual(await run(artifact.content),result);
 // Real execution through the authenticated gateway, then the direct server
 // route and Android client adapter. No model request or mock runner.
 const gateway=createAirModelGateway({secret:cfg.key,model:'local',pythonSandbox:run,fetcher:()=>assert.fail('model reached')});
 await new Promise(resolve=>gateway.listen(0,'127.0.0.1',resolve));
 try{
  const actual=await executeReviewedPythonDraft({origin:'https://veylqon.example',token:'session',artifact,confirmed:true,fetcher:async(_url,req)=>{
   const value=await airAgentExecute(context(JSON.parse(req.body)),{config:{endpoint:'http://127.0.0.1:'+gateway.address().port+'/v1/air/sandbox/python',key:cfg.key}});
   return Response.json(value);
  }});
  assert.deepEqual(actual,result);
 }finally{await new Promise(resolve=>gateway.close(resolve))}
});
