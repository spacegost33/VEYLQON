import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {airIntent} from '../web/core/air-core.js';
import {stripAirWake,localAirTime,airTime,detectAirLanguage} from '../web/core/air-language.js';
import {interpretAir,validateAirResult} from '../server/products/ai/air-intent.js';
test('language code is identically shipped on both platforms',async()=>{
 const path=p=>readFile(new URL(p,import.meta.url),'utf8');
 assert.equal(await path('../web/core/air-language.js'),await path('../apps/health-mobile/src/air-language.mjs'));
 for(const phrase of ['record my run','start tracking my jog','ನನ್ನ ಓಟವನ್ನು ರೆಕಾರ್ಡ್ ಮಾಡು','मेरी दौड़ रिकॉर्ड करो','nanna run record madu','mera run start karo'])assert.equal(airIntent(phrase),'health.run.start');
 for(const phrase of ['do not start tracking my run','I wonder if I should start my run','मेरी दौड़ शुरू मत करो'])assert.equal(airIntent(phrase),null);
 assert.equal(stripAirWake('Hello AIR, start tracking my jog'),'start tracking my jog');
 assert.equal(airIntent('plan my day'),'life.plan.open');
});
test('time respects the device and detects basic localized queries',()=>{
 for(const q of ["What's the time?",'ಈಗ ಸಮಯ ಎಷ್ಟು?', 'अभी कितने बजे हैं?','time eshtu'])assert.equal(localAirTime(q),true,q);
 assert.equal(detectAirLanguage('ಈಗ ಸಮಯ ಎಷ್ಟು'),'kn');assert.equal(detectAirLanguage('कितने बजे हैं'),'hi');
 assert.equal(airTime('en',new Date(0)), 'It’s '+new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit'}).format(new Date(0))+'.');
});
test('AI produces limited typed intent; no invented permissions or extra actions survive',async()=>{
 let calls=0;
 const complete=async(provider,messages,context)=>{calls++;assert.equal(provider,'veylqon');assert.deepEqual(messages,[{role:'user',content:'Please begin my jogging session'}]);assert.match(context,/Kannada/);return {reply:'{"action":"health.run.start","language":"en","permission":true,"url":"https://bad.example","reply":"Started!"}'}};
 const input={text:' Please begin my jogging session ',language:'auto',provider:'veylqon',consent:false,userPrivate:'never send this'};
 const ctx=b=>({body:async()=>b});
 await assert.rejects(interpretAir(ctx(input),complete),e=>e.status===400);assert.equal(calls,0);
 assert.deepEqual(await interpretAir(ctx({...input,consent:true}),complete),{action:'health.run.start',language:'en'});assert.equal(calls,1);
 for(const bad of ['invalid','{}','{"action":"pay.send","language":"en"}','{"action":"answer","language":"ta","reply":"no"}'])assert.throws(()=>validateAirResult(bad),e=>e.status===502);
 assert.deepEqual(validateAirResult('{"action":"time.now","language":"kn","reply":"fake time"}'),{action:'time.now',language:'kn'});
});
