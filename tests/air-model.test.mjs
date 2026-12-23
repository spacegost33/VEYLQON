import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyAirIntent,AIR_MODEL_VERSION} from '../apps/health-mobile/src/air-model.mjs';
import {validateLocalAirResult} from '../apps/health-mobile/src/air-offline-result.mjs';
import {acquireLocalModel,releaseLocalModel,localModelBusy} from '../apps/health-mobile/src/local-model-lease.mjs';
import {veylqonModelConfig} from '../server/products/ai/veylqon-provider.js';
import airRoutes,{configuration,completeChat} from '../server/products/ai/routes.js';
import {createAirModelGateway} from '../services/air-model/server.mjs';
test('trained local multilingual model handles unseen wording and six navigation targets',()=>{
 assert.equal(AIR_MODEL_VERSION,'AIR-Intent-2');
 const cases={
  'begin recording my jogging session':'health.run.start',
  'could you turn on the running tracker':'health.run.start',
  'please pause my running activity':'health.run.pause',
  'resume logging my running workout':'health.run.resume',
  'finish this run recording':'health.run.finish',
  'ನನ್ನ ರನ್ನಿಂಗ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಶುರು ಮಾಡು':'health.run.start',
  'ಓಟದ ಟೈಮರ್ ಅನ್ನು ವಿರಾಮಗೊಳಿಸು':'health.run.pause',
  'ನನ್ನ ಓಟದ ರೆಕಾರ್ಡಿಂಗ್ ಮತ್ತೆ ಚಾಲನೆ ಮಾಡು':'health.run.resume',
  'ನನ್ನ ಹೆಲ್ತ್ ಕೋಚ್ ತೋರಿಸು':'health.coach.open',
  'मेरी रनिंग ट्रैकिंग चालू कर दो':'health.run.start',
  'मेरे रन का टाइमर पॉज करो':'health.run.pause',
  'मेरा हेल्थ कोच खोलो':'health.coach.open',
  'मेरा रन खत्म करो':'health.run.finish',
  'nanna running tracker start madi':'health.run.start',
  'nanna run timer pause madi':'health.run.pause',
  'nanna run tracking resume madi':'health.run.resume',
  'mera running coach kholo':'health.coach.open',
  'please open my route map':'health.map.open',
  'show me my workout history':'health.history.open',
  'please open my social feed':'health.feed.open',
  'open my progress page':'health.progress.open',
  'can you open my inbox':'health.messages.open',
  'go to my profile page':'health.profile.open',
  'organize my day schedule':'life.plan.open',
  'abhi local time batao':'time.now'
 };
 for(const [phrase,action] of Object.entries(cases)){const result=classifyAirIntent(phrase);assert.equal(result?.action,action,phrase);assert.ok(result.source==='semantic'?result.confidence===null&&result.margin===null:result.confidence>=.36&&result.margin>=.045);}
});
test('unknown, negated, future, compound or non-workout inputs abstain',()=>{
 for(const q of ['pause my music','read my messages aloud','record my run tomorrow','do not finish my run','open the door','send a message to John','I am running','cancel the run','start my meditation timer','run pause aur resume kar do','I might start my run','record cycling','run record maadbeda','मेरी दौड़ रिकॉर्ड मत करो','delete my profile','open my feed and send a message','show Sarah private data'])assert.equal(classifyAirIntent(q),null,q);
});
test('local LLM replies are allowlisted and cannot authorize a workout action',()=>{
 const output=JSON.stringify({action:'health.run.start',language:'en',permission:true,other:'private'});
 assert.deepEqual(validateLocalAirResult(output,'begin recording my jogging session'),{action:'health.run.start',language:'en'});
 for(const q of ['pause my music','do not record my run','run tomorrow','send a message'])assert.equal(validateLocalAirResult(output,q),null);
 assert.equal(validateLocalAirResult('{"action":"health.messages.send","language":"en"}','send a message'),null);
 assert.equal(validateLocalAirResult('invalid','some input'),null);
 assert.deepEqual(validateLocalAirResult('{"action":"health.map.open","language":"en"}','open map'),{action:'health.map.open',language:'en'});
});
test('model download or inference shares one exclusive lease',()=>{
 const a={},b={};assert.equal(acquireLocalModel(a),true);assert.equal(acquireLocalModel(b),false);
 releaseLocalModel(b);assert.equal(localModelBusy(),true);releaseLocalModel(a);assert.equal(localModelBusy(),false);
 assert.equal(acquireLocalModel(b),true);releaseLocalModel(b);
});
test('first-party provider remains available for commands without a Gemini key',async()=>{
 const p=configuration().find(p=>p.id==='veylqon');assert.equal(p.available,true);assert.equal(p.chatAvailable,false);
 const route=async body=>airRoutes({path:'/api/ai/air-intent',method:'POST',body:async()=>body,send:r=>r});
 const input={provider:'veylqon',text:'begin recording my jogging session',language:'auto',consent:true};
 assert.deepEqual(await route(input),{action:'health.run.start',language:'en'});
 assert.equal((await route({...input,text:'what is photosynthesis'})).action,'clarify');
 await assert.rejects(route({...input,consent:false}),e=>e.status===400);
 await assert.rejects(route({...input,provider:'gemini'}),e=>e.status===400);
 await assert.rejects(completeChat('veylqon',[{role:'user',content:'hello'}],'hello'),e=>e.status===503);
});
test('hosted model configuration fails closed; no non-HTTPS, raw IP, paths or cloud model names',()=>{
 const env={VEYLQON_AIR_MODEL_ORIGIN:'https://air.example.com',VEYLQON_AIR_API_KEY:'a'.repeat(64),VEYLQON_AIR_MODEL:'qwen2.5:1.5b'};
 assert.equal(veylqonModelConfig(env).endpoint,'https://air.example.com/v1/chat/completions');
 for(const origin of ['http://air.example.com','https://127.0.0.1','https://[::1]','https://air.example.com/foo','https://internal.local','https://user:pw@air.example.com','https://air.example.com?key=oops'])assert.equal(veylqonModelConfig({...env,VEYLQON_AIR_MODEL_ORIGIN:origin}),null,origin);
 assert.equal(veylqonModelConfig({...env,VEYLQON_AIR_MODEL:'test:cloud'}),null);
});
test('gateway authenticates and restricts model, route and upstream destination',async()=>{
 const secret='a'.repeat(64),model='qwen2.5:1.5b';
 let calls=0;
 const gateway=createAirModelGateway({secret,model,fetcher:async(url,opts)=>{
   calls++;assert.equal(url,'http://127.0.0.1:11434/api/chat');assert.equal(opts.redirect,'error');
   const body=JSON.parse(opts.body);assert.equal(body.model,model);assert.equal(body.stream,false);assert.equal(body.think,false);
   return Response.json({message:{content:'Hi'}});
 }});
 await new Promise(resolve=>gateway.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+gateway.address().port;
 const body={model,messages:[{role:'system',content:'Answer.'},{role:'user',content:'Hello'}]};
 const post=(data,token=secret,path='/v1/chat/completions')=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data)});
 try{
  assert.equal((await post(body,'bad')).status,401);
  assert.equal((await post({...body,model:'cloud:model'})).status,400);
  assert.equal((await post(body,secret,'/api/pull')).status,404);
  assert.equal(calls,0);
  const ok=await post(body);assert.equal(ok.status,200);assert.equal((await ok.json()).choices[0].message.content,'Hi');assert.equal(calls,1);
 }finally{await new Promise(resolve=>gateway.close(resolve));}
});
