import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {evaluationCases} from './fixtures/air-accuracy-cases.mjs';
import {lockedCases} from './fixtures/air-accuracy-locked.mjs';
import {finalCases} from './fixtures/air-accuracy-final.mjs';
import {spotCases} from './fixtures/air-accuracy-spot.mjs';
import {airIntent,invokeAir} from '../apps/health-mobile/src/air-core.mjs';
import {classifyAirIntent,localAirConversation,permitsAirModelAction} from '../apps/health-mobile/src/air-model.mjs';
import {localAirTime,detectAirLanguage,actionPrompt} from '../apps/health-mobile/src/air-language.mjs';
import {validateLocalAirResult} from '../apps/health-mobile/src/air-offline-result.mjs';
import {interpretAir} from '../server/products/ai/air-intent.js';
import {builtInAirComplete} from '../server/products/ai/air-built-in.js';
const all=[...evaluationCases,...lockedCases,...finalCases,...spotCases];
const decide=text=>localAirTime(text)?'time.now':airIntent(text)||classifyAirIntent(text)?.action||null;
test('explicit+trained routing regression and untouched synthetic spot-check',()=>{
 for(const {text,expected} of all)assert.equal(decide(text),expected,text);
});
test('training examples are separate from evaluation fixtures and web guard is identical',async()=>{
 const read=path=>readFile(new URL(path,import.meta.url),'utf8');
 const corpus=JSON.parse((await read('../scripts/train-air-intent.mjs')).match(/const corpus=([\s\S]+?);\nconst rows=/)[1]);
 const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
 const trained=new Set(Object.values(corpus).flatMap(group=>Object.values(group).flat()).map(normalize));
 for(const {text} of all)assert.ok(!trained.has(normalize(text)),text);
 assert.equal(await read('../web/core/air-intent-guard.js'),await read('../apps/health-mobile/src/air-intent-guard.js'));
});
test('local and hosted LLM cannot reinterpret unrelated, future or compound commands as actions',async()=>{
 const cases=[
 ['show me the weather','health.map.open'],
 ['read my messages aloud','health.messages.open'],
 ['show my history','health.run.finish'],
 ['stop my running playlist','health.run.finish'],
 ['do not pause my run','health.run.pause'],
 ['start my run tomorrow','health.run.start'],
 ['pause my run and finish it','health.run.pause'],
 ['what is my run pace','time.now'],
 ['show me my friend\'s profile','health.profile.open']
 ];
 for(const [text,action] of cases){
  assert.equal(permitsAirModelAction(action,text),false,text);
  const reply=JSON.stringify({action,language:'en',permission:true});
  assert.equal(validateLocalAirResult(reply,text),null,text);
  const hosted=await interpretAir({body:async()=>({provider:'veylqon',text,language:'auto',consent:true})},async()=>({reply}));
  assert.equal(hosted.action,'clarify',text);
 }
 assert.equal(permitsAirModelAction('health.run.pause','pause my run'),true);
 assert.equal(permitsAirModelAction('life.capture','remind me to study tomorrow'),true);
 assert.equal(permitsAirModelAction('life.capture','delete my reminders'),false);
 let executed=0;
 await assert.rejects(invokeAir('health.run.start',{account:'a',grants:new Set(),handlers:{'health.run.start':()=>{executed++}}}),/Allow AIR/);
 assert.equal(executed,0);
});
test('Roman Kannada/Hindi preferences, all localized action prompts and deterministic conversation',async()=>{
 assert.equal(detectAirLanguage('nanna run pause maadi'),'kn');
 assert.equal(detectAirLanguage('abhi mera run start karo'),'hi');
 assert.equal(detectAirLanguage('nanna run pause maadi','en'),'en');
 for(const language of ['en','kn','hi'])for(const action of ['health.run.finish','health.map.open','health.history.open','health.feed.open','health.progress.open','health.messages.open','health.profile.open','life.plan.open'])assert.ok(actionPrompt(action,language));
 assert.equal(localAirConversation('Hey AIR who are you')?.action,'answer');
 assert.equal(localAirConversation('open AIR')?.action,'answer');
 assert.equal(localAirConversation('ಧನ್ಯವಾದಗಳು')?.language,'kn');
 assert.equal(localAirConversation('tum kaun ho')?.language,'hi');
 assert.equal(localAirConversation('what is photosynthesis'),null);
 assert.equal(localAirConversation('today’s date','en',{now:new Date('2026-12-23T12:00:00Z')})?.action,'answer');
 assert.equal(localAirConversation('today’s date','en',{includeDate:false}),null);
 const reply=await builtInAirComplete('veylqon',[{role:'user',content:'thanks'}],'', {language:'hi'});
 assert.equal(reply.model,'AIR-Intent-2');
 assert.equal(JSON.parse(reply.reply).language,'hi');
});
