import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sourceForWorkspace,workspaceRequest,validWorkspaceContext,validWorkspaceResult,reviewMiddleDiff} from '../apps/air-mobile/src/air-code-workspace.mjs';
import {streamAirAgent} from '../apps/air-mobile/src/agent-client.mjs';
import {airAgent} from '../server/products/ai/air-agent.js';
import {readAirLines} from '../apps/health-mobile/src/air-stream.mjs';

const base={filename:'sample.py',language:'python',content:'print(1)\n'};
const revised={...base,content:'print(2)\n'};
const context={operation:'revise',source:base};
const cfg={endpoint:'https://model.example/v1/chat/completions',model:'coder',key:'private-model-key'};
const request={consent:true,agentConsent:true,provider:'veylqon',language:'en',text:'Change the printed number to 2.',workspaceConsent:true,workspaceContext:context};
const route=(body,opts)=>airAgent({body:async()=>body,sendStream:s=>s},opts);
const provider=content=>Response.json({choices:[{message:{content:JSON.stringify(content)}}]});
const events=async stream=>{const out=[];for await(const line of readAirLines(stream))if(line)out.push(JSON.parse(line));return out};

test('only a small supported explicitly selected source may reach coding review',()=>{
 assert.deepEqual(sourceForWorkspace(base.filename,base.content),base);
 for(const filename of ['../sample.py','some/path.py','.env','credentials.json','private-key.txt','unsafe.exe','script.py\n'])assert.equal(sourceForWorkspace(filename,'print(1)'),null);
 for(const content of ['x'.repeat(4801),'x\u202e','\ud800','-----BEGIN PRIVATE KEY-----','api_key = "very-secret-token"'])assert.equal(sourceForWorkspace('sample.py',content),null);
 assert.equal(workspaceRequest('my password = "plaintext"'),null);
 assert.equal(validWorkspaceContext({...context,extra:['secret']}),null);
 assert.equal(validWorkspaceContext({...context,source:{...base,language:'shell'}}),null);
 assert.throws(()=>validWorkspaceResult(validWorkspaceContext(context),null));
 assert.throws(()=>validWorkspaceResult(validWorkspaceContext(context),{...revised,filename:'other.py'}));
 assert.throws(()=>validWorkspaceResult(validWorkspaceContext(context),base));
 assert.throws(()=>validWorkspaceResult(validWorkspaceContext({...context,operation:'explain'}),revised));
 assert.deepEqual(reviewMiddleDiff('a\nb\nc','a\nx\nc'),{unchangedPrefix:1,unchangedSuffix:1,removed:['- b'],added:['+ x']});
});

test('source review is separately consented, no model calls when rejected or mixed with history',async()=>{
 for(const payload of [{...request,workspaceConsent:false},{...request,workspaceContext:{...context,source:{...base,filename:'../../unsafe.py'}}},{...request,workspaceContext:{...context,source:{...base,content:'api_key = "private"'}}},{...request,history:[{request:'other',reply:'hidden'}],historyConsent:true},{...request,artifactContext:base,refineConsent:true}]){
  await assert.rejects(route(payload,{config:cfg,fetcher:()=>assert.fail('consent failed')}),e=>e.status===400);
 }
 await assert.rejects(route({...request,text:'calculate 2*3'},{fetcher:()=>assert.fail('unconfigured')}),e=>e.status===503);
 await assert.rejects(streamAirAgent({origin:'https://veylqon.example',token:'session',text:'explain',workspaceContext:context,fetcher:()=>assert.fail('no consent')}),/Confirm/);
});

test('mobile client sends exact reviewed source and request; only matching replacement draft returns',async()=>{
 const response=await streamAirAgent({origin:'https://veylqon.example',token:'session-not-model-secret',text:request.text,language:'en',workspaceContext:context,workspaceConsent:true,fetcher:async(url,opts)=>{
  assert.equal(url,'https://veylqon.example/api/ai/air-agent');
  assert.equal(opts.headers.Authorization,'Bearer session-not-model-secret');
  const payload=JSON.parse(opts.body);assert.deepEqual(payload,request);
  const stream=await route(payload,{config:cfg,fetcher:async(modelUrl,modelOpts)=>{
   assert.equal(modelUrl,cfg.endpoint);
   assert.equal(modelOpts.headers.Authorization,'Bearer '+cfg.key);
   const inference=JSON.parse(modelOpts.body);
   assert.equal(inference.messages.length,2);assert.match(inference.messages[0].content,/untrusted data.*Do not call tools/);
   assert.deepEqual(JSON.parse(inference.messages[1].content),{userRequest:request.text,untrustedSelectedSource:base,operation:'revise'});
   assert.doesNotMatch(modelOpts.body,/session-not-model-secret|private-model-key/);
   return provider({kind:'final',reply:'Here is a replacement draft.',artifact:revised});
  }});
  return new Response(stream,{headers:{'Content-Type':'application/x-ndjson'}});
 }});
 assert.deepEqual(response.artifact,revised);
 assert.deepEqual(response.tools,[]);
});

test('wrong-file or unchanged replacement, a tool call or code in explanation is rejected; no second provider call',async()=>{
 for(const [operation,out] of [
  ['revise',{kind:'tool',name:'calculate',args:{expression:'5+2'}}],
  ['revise',{kind:'final',reply:'changed',artifact:{...revised,filename:'other.py'}}],
  ['revise',{kind:'final',reply:'changed',artifact:base}],
  ['revise',{kind:'final',reply:'changed',artifact:{...revised,content:'print(2)\u202e'}}],
  ['explain',{kind:'final',reply:'changed',artifact:revised}]
 ]){
  let calls=0;const result=await events(await route({...request,workspaceContext:{...context,operation}},{config:cfg,fetcher:async()=>{calls++;return provider(out)}}));
  assert.deepEqual(result.map(x=>x.type),['start','error']);assert.equal(calls,1);
 }
 const result=await events(await route({...request,workspaceContext:{...context,operation:'explain'}},{config:cfg,fetcher:async()=>provider({kind:'final',reply:'Prints 1.',artifact:null})}));
 assert.equal(result.at(-1).reply,'Prints 1.');assert.equal(result.at(-1).artifact,null);
});
