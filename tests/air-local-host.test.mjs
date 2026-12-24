import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAirModelGateway} from '../services/air-model/server.mjs';

const secret='a'.repeat(64),llamaKey='b'.repeat(64),model='qwen3.5-4b-q4';
const messages=[{role:'system',content:'Brief answer.'},{role:'user',content:'What is a vector?'}];
const endpoint='http://127.0.0.1:8081/v1/chat/completions';
const setup=async(t,fetcher,opts={})=>{
 const gateway=createAirModelGateway({secret,model,backend:'llamacpp',llamaKey,fetcher,...opts});
 await new Promise(resolve=>gateway.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>gateway.close(resolve)));
 const url='http://127.0.0.1:'+gateway.address().port;
 const post=(body,token=secret,path='/v1/chat/completions',signal)=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),signal});
 return post;
};
const completion=content=>Response.json({choices:[{message:{role:'assistant',content,reasoning_content:'PRIVATE'},finish_reason:'stop'}]});
function sse(parts){return new Response(parts.map(x=>'data: '+(typeof x==='string'?x:JSON.stringify(x))+'\n\n').join(''),{headers:{'Content-Type':'text/event-stream'}})}
const delta=content=>({choices:[{delta:{content},finish_reason:null}]});
const finish=reason=>({choices:[{delta:{},finish_reason:reason||'stop'}]});

test('local backend is operator-selected, loopback-only, and single-model',()=>{
 for(const opts of [{backend:'host-url'},{backend:'llamacpp',llamaKey:undefined},{backend:'llamacpp',llamaKey:secret},{backend:'llamacpp',llamaKey,agentModel:'other'}])
  assert.throws(()=>createAirModelGateway({secret,model,...opts}));
 assert.doesNotThrow(()=>createAirModelGateway({secret,model,backend:'llamacpp',llamaKey,agentModel:model}));
});

test('llamacpp gateway authenticates callers and forwards only bounded projected messages to fixed private runner',async t=>{
 let calls=0;
 const post=await setup(t,async(url,opts)=>{
  calls++;
  assert.equal(url,endpoint);
  assert.equal(opts.headers.Authorization,'Bearer '+llamaKey);
  assert.equal(opts.redirect,'error');
  const body=JSON.parse(opts.body);
  assert.deepEqual(body,{model,messages,stream:false,max_tokens:1000,temperature:0.2,chat_template_kwargs:{enable_thinking:false},reasoning_effort:'none',reasoning_format:'deepseek',cache_prompt:false});
  return completion('A vector has magnitude and direction.');
 });
 const req={model,messages:messages.map(m=>({...m,tool_calls:[{name:'shell'}],image_url:'file:///private'})),max_tokens:999999,upstream:'https://evil.example',backend:'evil',tools:[{name:'shell'}],reasoning_effort:'high'};
 assert.equal((await post(req,'bad')).status,401);
 assert.equal((await post({...req,model:'other'})).status,400);
 assert.equal((await post(req,secret,'/api/pull')).status,404);
 assert.equal(calls,0);
 const res=await post(req);
 assert.equal(res.status,200);
 assert.equal((await res.json()).choices[0].message.content,'A vector has magnitude and direction.');
 assert.equal(calls,1);
});

test('llamacpp structured output gets native JSON constraint and bounded answer',async t=>{
 const structured=[{role:'system',content:'You are VEYLQON AIR Agent, Return exactly one JSON object.'},messages[1]];
 let invalid=false;
 const post=await setup(t,async(url,opts)=>{
  const b=JSON.parse(opts.body);
  assert.equal(b.temperature,0);
  assert.equal(b.max_tokens,1600);
  assert.deepEqual(b.response_format,{type:'json_object'});
  return completion(invalid?'[1,2]':'{"kind":"final","reply":"Answer","artifact":null}');
 });
 const req={model,messages:structured,max_tokens:999999};
 assert.equal((await post({...req,stream:true})).status,400);
 assert.equal((await post(req)).status,200);
 invalid=true;
 assert.equal((await post(req)).status,502);
});

test('llamacpp SSE exposes only ordinary answer tokens with a completed marker',async t=>{
 const post=await setup(t,async(url,opts)=>{
  const req=JSON.parse(opts.body);assert.equal(req.stream,true);assert.equal(req.max_tokens,256);
  return sse([{choices:[{delta:{reasoning_content:'PRIVATE'},finish_reason:null}]},delta('A vector '),delta('has direction.'),finish(),'[DONE]']);
 });
 const res=await post({model,messages,max_tokens:999999,stream:true});
 assert.equal(res.status,200);
 const raw=await res.text();
 assert.match(raw,/A vector /);assert.match(raw,/has direction\./);assert.match(raw,/\[DONE\]/);
 assert.doesNotMatch(raw,/PRIVATE|reasoning_content|Bearer/);
});

test('llamacpp streaming rejects truncated, excessive, malformed and raw reasoning output across chunks',async t=>{
 const responses=[
  sse([delta('Answer'),finish('length'),'[DONE]']),
  sse([delta('Unfinished')]),
  sse([delta('x'.repeat(1801)),finish(),'[DONE]']),
  sse([delta('<thi'),delta('nk>PRIVATE'),finish(),'[DONE]']),
  sse([delta('Safe.'),finish(),delta('extra'),'[DONE]']),
  new Response('not SSE'),
 ];
 let i=0;
 const post=await setup(t,async()=>responses[i++]);
 for(let index=0;index<responses.length;index++){
  const res=await post({model,messages,stream:true});
  const raw=await res.text();
  assert.doesNotMatch(raw,/\[DONE\]|PRIVATE|<thi/);
  assert.match(raw,/interrupted/i);
 }
});

test('llamacpp non-stream replies reject raw reasoning, tool calls, oversized and incomplete responses',async t=>{
 const replies=[completion('<think>PRIVATE</think> answer'),Response.json({choices:[{message:{tool_calls:[{name:'shell'}],content:'Answer'},finish_reason:'stop'}]}),completion('x'.repeat(8001)),Response.json({choices:[{message:{content:'truncated'},finish_reason:'length'}]})];
 let i=0;const post=await setup(t,async()=>replies[i++]);
 for(let index=0;index<replies.length;index++){
  const r=await post({model,messages});assert.equal(r.status,502);assert.doesNotMatch(await r.text(),/PRIVATE/);
 }
});

test('llamacpp request disconnect aborts local inference; concurrent requests stay bounded',async t=>{
 let startedResolve,abortResolve;
 const started=new Promise(resolve=>startedResolve=resolve),aborted=new Promise(resolve=>abortResolve=resolve);
 const post=await setup(t,async(_url,{signal})=>new Promise((_,reject)=>{
  startedResolve();signal.addEventListener('abort',()=>{abortResolve();reject(Error('aborted'))},{once:true});
 }));
 const ctl=new AbortController();
 const first=post({model,messages},secret,undefined,ctl.signal);
 await started;
 assert.equal((await post({model,messages})).status,429);
 ctl.abort();await assert.rejects(first);
 await aborted;
});
