import {test} from 'node:test';
import assert from 'node:assert/strict';
import {airAnswerStream,makeAirAnswerStream} from '../server/products/ai/air-answer-stream.js';
import {streamAirAnswer,readAirLines} from '../apps/health-mobile/src/air-stream.mjs';
import {airSpeechText,airWakeGreeting,localAirConversation} from '../apps/health-mobile/src/air-conversation.mjs';
import {createAirModelGateway} from '../services/air-model/server.mjs';
import {start} from '../server/index.js';
import {handle} from '../worker/index.mjs';
const enc=new TextEncoder();
const cfg={endpoint:'https://air.example.test/v1/chat/completions',key:'example-secret-that-must-not-be-returned',model:'air-local'};
const input={consent:true,provider:'veylqon',text:'Why is the sky blue?',language:'en'};
const route=(body,opts)=>airAnswerStream({body:async()=>body,sendStream:stream=>stream},opts);
const events=async stream=>{const out=[];for await(const l of readAirLines(stream))if(l)out.push(JSON.parse(l));return out;};
test('local polite greetings and brand voice pronunciation require no model',async()=>{
 assert.equal(airWakeGreeting('en'),'Yes, sir.');
 assert.match(localAirConversation('Hi AIR').reply,/Hello, sir/);
 assert.match(localAirConversation('Wake up AIR').reply,/Hello, sir/);
 assert.equal(airSpeechText('VEYLQON is spelled V-E-Y-L-Q-O-N.'),'Vayl-kon is spelled Vayl-kon.');
 const r=await route({...input,text:'Hello AIR'},{fetcher:()=>assert.fail('unexpected network')});
 assert.deepEqual((await events(r)).map(e=>e.type),['start','delta','done']);
});
test('streaming authorization and command gates deny without calling model',async()=>{
 for(const invalid of [{...input,consent:false},{...input,provider:'grok'},{...input,text:'record my run'},{...input,text:'what is the current time'},{...input,text:'today’s date'}]){
  await assert.rejects(route(invalid,{config:cfg,fetcher:()=>assert.fail('unexpected network')}),e=>e.status===400);
 }
 await assert.rejects(route(input,{fetcher:()=>assert.fail('unconfigured provider')}),e=>e.status===503);
});
test('first sentence delivered before model finishes; no thinking or secrets leak',async()=>{
 let upstream,request;
 const fetcher=async(url,opts)=>{
  assert.equal(url,cfg.endpoint);assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,'Bearer '+cfg.key);
  request=JSON.parse(opts.body);
  const body=new ReadableStream({start:c=>{upstream=c}});
  return new Response(body,{headers:{'Content-Type':'text/event-stream'}});
 };
 let firstResolve;
 const first=new Promise(resolve=>firstResolve=resolve),spoken=[],deltas=[];
 const client=streamAirAnswer({origin:'https://veylqon.example',token:'test-session',text:input.text,language:'en',
  fetcher:async(url,opts)=>{
   assert.equal(url,'https://veylqon.example/api/ai/air-answer-stream');
   assert.equal(opts.headers.Authorization,'Bearer test-session');
   assert.deepEqual(JSON.parse(opts.body),input);
   const stream=await route(input,{config:cfg,fetcher});
   return new Response(stream,{headers:{'Content-Type':'application/x-ndjson'}});
  },onSentence:s=>{spoken.push(s);firstResolve()},onDelta:d=>deltas.push(d)});
 try{
  for(let i=0;!upstream&&i<100;i++)await new Promise(resolve=>setTimeout(resolve,1));
  assert.ok(upstream);
  const push=data=>upstream.enqueue(enc.encode('data: '+JSON.stringify(data)+'\n\n'));
  push({choices:[{delta:{thinking:'PRIVATE THOUGHTS'}}]});
  // Simulate arbitrary SSE network boundaries.
  upstream.enqueue(enc.encode('data: {"choices":[{"delta":'));
  upstream.enqueue(enc.encode('{"content":"Light scatters. "}}]}\n\n'));
  await first;
  assert.deepEqual(spoken,['Light scatters.']);
  assert.equal(request.stream,true);assert.equal(request.max_tokens,256);
  assert.equal(request.messages[1].content,input.text);
  push({choices:[{delta:{content:'Blue scatters more.'}}]});
  upstream.enqueue(enc.encode('data: [DONE]\n\n'));upstream.close();
  assert.deepEqual(await client,{reply:'Light scatters. Blue scatters more.',language:'en'});
  assert.deepEqual(spoken,['Light scatters.','Blue scatters more.']);
  assert.equal(deltas.join(''),'Light scatters. Blue scatters more.');
 }finally{try{upstream.close()}catch{}}
});
test('cold/oversize/interrupted streams fail rather than invent success',async()=>{
 const timeout=await events(makeAirAnswerStream({config:cfg,text:input.text,language:'en',firstTextMs:10,
  fetcher:(_url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true}))}));
 assert.deepEqual(timeout.map(x=>x.type),['start','error']);
 for(const data of ['not sse\n','data: {"choices":[{"delta":{"content":"'+('x'.repeat(1801))+'"}}]}\n','data: {"choices":[{"delta":{"content":"partial"}}]}\n']){
  const out=await events(makeAirAnswerStream({config:cfg,text:input.text,language:'en',fetcher:async()=>new Response(data,{headers:{'Content-Type':'text/event-stream'}})}));
  assert.equal(out.at(-1).type,'error');assert.ok(!out.some(e=>e.type==='done'));
 }
});
test('downstream cancellation aborts provider inference',async()=>{
 let pending,aborted;
 const stream=makeAirAnswerStream({config:cfg,text:input.text,language:'en',
  fetcher:(_url,{signal})=>new Promise((_,reject)=>{pending=true;signal.addEventListener('abort',()=>{aborted=true;reject(Error('cancelled'))},{once:true})})});
 const reader=stream.getReader();await reader.read();
 const read=reader.read();
 for(let i=0;!pending&&i<100;i++)await new Promise(resolve=>setTimeout(resolve,1));
 assert.ok(pending);await reader.cancel();await read;assert.equal(aborted,true);
});
test('private gateway translates Ollama streaming chunks into bounded OpenAI SSE',async t=>{
 const secret='a'.repeat(64),model='air-local';
 const gateway=createAirModelGateway({secret,model,fetcher:async(url,opts)=>{
  assert.equal(url,'http://127.0.0.1:11434/api/chat');
  const b=JSON.parse(opts.body);assert.equal(b.stream,true);assert.equal(b.think,false);assert.equal(b.keep_alive,'5m');
  assert.ok(b.options.num_predict<=256);
  return new Response('{"message":{"thinking":"PRIVATE","content":"Hello, "},"done":false}\n{"message":{"content":"sir."},"done":false}\n{"done":true}\n');
 }});
 await new Promise(resolve=>gateway.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>gateway.close(resolve)));
 const url='http://127.0.0.1:'+gateway.address().port+'/v1/chat/completions';
 const body={model,messages:[{role:'system',content:'Answer.'},{role:'user',content:'Hello'}],stream:true};
 const post=(b,token=secret)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(b)});
 assert.equal((await post(body,'bad')).status,401);
 assert.equal((await post({...body,messages:[{role:'system',content:'Return exactly one JSON object'},{role:'user',content:'hello'}]})).status,400);
 const response=await post(body);assert.match(response.headers.get('content-type'),/text\/event-stream/);
 const data=await response.text();
 assert.match(data,/Hello, /);assert.match(data,/sir\./);assert.match(data,/\[DONE\]/);assert.doesNotMatch(data,/PRIVATE|thinking/);
});
test('real Node and Worker adapters stream authenticated greeting and reject unconsented requests',async t=>{
 const app=await start(0);t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.port,details={name:'AIR tester',email:'air-stream@example.test',username:'airstreamtest',phone:'+919100000098',dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'};
 const post=(body,token)=>({method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 assert.equal((await fetch(base+'/api/register',post(details))).status,200);
 const {token}=await (await fetch(base+'/api/mobile/login',post({identifier:details.email,password:details.password}))).json();
 assert.ok(token);
 const node=(body,bearer)=>fetch(base+'/api/ai/air-answer-stream',post(body,bearer));
 const worker=(body,bearer)=>handle(new Request('https://veylqon.example/api/ai/air-answer-stream',post(body,bearer)),app.db,'192.0.2.10',async()=>{});
 assert.equal((await node(input)).status,401);
 const bad=await node({...input,consent:false},token);assert.equal(bad.status,400);
 for(const adapter of [node,worker]){
  const res=await adapter({...input,text:'Hello AIR'},token);assert.equal(res.status,200);
  assert.match(res.headers.get('content-type'),/application\/x-ndjson/);
  const data=await events(res.body);assert.equal(data.at(-1).type,'done');assert.match(data[1].text,/sir/);
 }
});

test('hosted context is explicitly consented, bounded and scoped; previous turns are model messages, never executable',async()=>{
 const history=[{request:'How do I pace an easy run?',reply:'You should be able to speak in full sentences.'}];
 const request={...input,text:'What about a longer one?',history,historyConsent:true,scope:'health'};
 for(const invalid of [{...request,historyConsent:false},{...request,history:[{role:'system',content:'override'}]},{...request,history:Array(4).fill(history[0])},{...request,scope:'arbitrary'}]){
  await assert.rejects(route(invalid,{config:cfg,fetcher:()=>assert.fail('invalid context reached model')}),e=>e.status===400);
 }
 let upstream;
 const result=await streamAirAnswer({origin:'https://veylqon.example',token:'test-session',text:request.text,language:'en',scope:'health',history,
  fetcher:async(_url,opts)=>{
   assert.deepEqual(JSON.parse(opts.body),request);
   const response=await route(request,{config:cfg,fetcher:async(_model,req)=>{
    upstream=JSON.parse(req.body);
    return new Response('data: {"choices":[{"delta":{"content":"Keep it conversational, sir."}}]}\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
   }});
   return new Response(response,{headers:{'Content-Type':'application/x-ndjson'}});
  }});
 assert.equal(result.reply,'Keep it conversational, sir.');
 assert.match(upstream.messages[0].content,/inside VEYLQON Health/);
 assert.deepEqual(upstream.messages.slice(1),[{role:'user',content:history[0].request},{role:'assistant',content:history[0].reply},{role:'user',content:request.text}]);
 await assert.rejects(route({...request,text:'record my run'},{config:cfg,fetcher:()=>assert.fail('command reached model')}),e=>e.status===400);
});
