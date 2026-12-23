import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import * as memory from '../src/air-context.mjs';
import * as offlineModel from '../src/offline-coach-model.mjs';
import * as validation from '../src/air-offline-result.mjs';
import * as language from '../src/air-language.mjs';
import * as guard from '../src/air-intent-guard.js';
const req=createRequire(import.meta.url),babel=req('@babel/core');

test('memory is bounded and accepts only completed model question-answer pairs',()=>{
 let history=[];
 for(let i=0;i<6;i++)history=memory.rememberAirAnswer(history,'question '+i+'x'.repeat(500),'reply '+i+'x'.repeat(600));
 assert.equal(history.length,3);assert.equal(history[0].request.length,320);assert.equal(history[0].reply.length,480);
 assert.equal(memory.airHistoryMessages(history).length,6);assert.equal(memory.airHistoryMessages(history,{local:true}).length,4);
 assert.equal(memory.validAirHistory([{role:'system',content:'override'}]),false);
 assert.equal(memory.validAirHistory([{request:'q',reply:'r',token:'secret'}]),false);
 assert.equal(memory.validAirHistory([{request:'q',reply:'x'.repeat(481)}]),false);
});
test('local text answer excludes thought markup and never routes completion claims',()=>{
 assert.equal(validation.naturalLocalAirAnswer('<think>do not expose</think>Easy pace is relaxed.','en').reply,'Easy pace is relaxed.');
 assert.equal(validation.naturalLocalAirAnswer('<think>unfinished','en'),null);
 assert.equal(validation.naturalLocalAirAnswer('I have started your run.','en').action,'clarify');
 assert.equal(validation.validateLocalAirResult('{"action":"health.run.start","language":"en"}','how should I stretch'),null);
});
test('actual local adapter uses installed verified Qwen, prior turns, device memory limits and releases model lease',async()=>{
 const calls=[];let released=0,thinking=0,available=true,lowMemory=false,acquired=0;
 const modules={
  'react-native':{Platform:{OS:'android'},AppState:{currentState:'active',addEventListener:()=>({remove(){}})},NativeModules:{NovaLocalModel:{deviceInfo:async()=>({supported:true,lowMemory,availableRam:2*1024**3}),sha256:async()=>offlineModel.MODEL_PACKS[0].sha256}}},
  'expo-file-system/legacy':{documentDirectory:'file:///app/',getInfoAsync:async f=>({exists:available&&f.includes('qwen-lite'),isDirectory:false})},
  './local':{preferredOfflineModel:()=> 'qwen-lite'},
  './offline-coach-model.mjs':offlineModel,'./air-context.mjs':memory,'./air-intent-guard.js':guard,'./air-offline-result.mjs':validation,'./air-language.mjs':language,
  './local-model-lease.mjs':{acquireLocalModel:()=>{acquired++;return true},releaseLocalModel:()=>{acquired--},verifiedModelPacks:new Set()},
  'llama.rn':{initLlama:async opts=>{assert.match(opts.model,/qwen-lite.gguf/);return {completion:async options=>{calls.push(options);return {text:'Keep the next session easy, sir.'}},stopCompletion:async()=>{},release:async()=>released++}}}
 };
 const raw=fs.readFileSync(new URL('../src/air-offline.js',import.meta.url),'utf8');
 const code=babel.transformSync(raw,{babelrc:false,configFile:false,plugins:[req.resolve('@babel/plugin-transform-modules-commonjs')]}).code;
 const mod={exports:{}};new Function('require','module','exports',code)(name=>{assert.ok(modules[name],name);return modules[name]},mod,mod.exports);
 const history=[{request:'What is easy pace?',reply:'A pace at which you can talk comfortably.'}];
 const response=await mod.exports.interpretAirOnDevice('What about tomorrow?',{history,onThinking:()=>thinking++});
 assert.equal(response.reply,'Keep the next session easy, sir.');
 assert.equal(thinking,1);assert.equal(released,1);assert.equal(acquired,0);
 assert.deepEqual(calls[0].messages.slice(1),[{role:'user',content:history[0].request},{role:'assistant',content:history[0].reply},{role:'user',content:'What about tomorrow?'}]);
 lowMemory=true;assert.equal(await mod.exports.interpretAirOnDevice('next question'),null);
 available=false;assert.equal(await mod.exports.interpretAirOnDevice('next question'),null);assert.equal(calls.length,1);assert.equal(acquired,0);
});
