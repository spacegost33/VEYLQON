import test from 'node:test';
import assert from 'node:assert/strict';
import {AIR_MODEL_PACK,modelReadiness,verifiedModelFile,localPrompt,localModelText,localRuntimeOptions,offlineHelp,offlineFallback,boundedCloudAnswer} from '../src/air-offline-model.mjs';
const good={supported:true,totalRam:4*1024**3,availableRam:2*1024**3,freeBytes:2*1024**3,lowMemory:false};
test('official model artifact is pinned by revision, exact size and SHA before activation',()=>{
 assert.match(AIR_MODEL_PACK.url,/\/resolve\/[0-9a-f]{40}\//);
 assert.equal(AIR_MODEL_PACK.bytes,491400032);
 assert.equal(AIR_MODEL_PACK.sha256,'74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db');
 assert.equal(verifiedModelFile({exists:true,size:AIR_MODEL_PACK.bytes},AIR_MODEL_PACK.sha256),true);
 for(const f of [{exists:true,size:1},{exists:true,size:AIR_MODEL_PACK.bytes,isDirectory:true},{exists:false,size:AIR_MODEL_PACK.bytes}])assert.equal(verifiedModelFile(f,AIR_MODEL_PACK.sha256),false);
 assert.equal(verifiedModelFile({exists:true,size:AIR_MODEL_PACK.bytes},'different'),false);
 assert.equal(modelReadiness(good,{install:true}),'');
 for(const d of [{...good,supported:false},{...good,totalRam:1},{...good,lowMemory:true},{...good,availableRam:1},{...good,freeBytes:1}])assert.ok(modelReadiness(d,{install:true}));
 assert.deepEqual(localRuntimeOptions('file:///model.gguf'),{model:'file:///model.gguf',n_ctx:1024,n_batch:64,n_threads:2,n_gpu_layers:0,use_mlock:false,use_mmap:true});
});
test('local generation only produces text, rejects action-completion claims and unsafe boundaries',()=>{
 const messages=localPrompt('What is a tree?','en');
 assert.deepEqual(messages.map(x=>x.role),['system','user']);
 assert.match(messages[0].content,/no tools, internet, account, phone controls/);
 assert.equal(localPrompt('', 'en'),null);
 assert.equal(localPrompt('hello','wrong'),null);
 assert.equal(localModelText('<think>hidden</think>Good morning.'),'Good morning.');
 for(const x of ['<think>unfinished','', 'I have sent that message.', 'Alarm was set.','<|im_start|>user'])assert.equal(localModelText(x),null,x);
});
test('bundled factual/help responses and local-only failure text do not invent current facts',()=>{
 assert.match(offlineHelp('what is pi?'),/3.1415/);
 assert.match(offlineHelp('Can you work offline?'),/phone commands/);
 assert.match(offlineFallback('What is the weather?','', 'en',{onlineFailed:true}),/cannot verify it offline/);
 assert.match(offlineFallback('set alarm','', 'en'),/AM or PM/);
 assert.notEqual(offlineFallback('nonsense',''),'I could not connect.');
 assert.notEqual(offlineFallback('nonsense',''),offlineFallback('nonsense','nonsense'));
 assert.match(offlineFallback('scroll the reels',''),/cannot control/);
});
test('first-text deadline aborts hung read-only cloud request and ignores late callbacks',async()=>{
 let opts,late=0;
 await assert.rejects(boundedCloudAnswer(o=>{opts=o;return new Promise(()=>{})},{onDelta:()=>late++},{firstTextMs:10}),/timed out/);
 assert.equal(opts.signal.aborted,true);
 opts.onDelta('late');assert.equal(late,0);
});
test('online stream that produces visible text keeps its existing total deadline',async()=>{
 const seen=[];
 const result=await boundedCloudAnswer(async o=>{o.onStart('en');o.onDelta('Hello');await new Promise(resolve=>setTimeout(resolve,25));assert.equal(o.signal.aborted,false);o.onSentence('Hello','en');return {reply:'Hello'};},{onStart:lang=>seen.push(lang),onDelta:x=>seen.push(x),onSentence:x=>seen.push(x)},{firstTextMs:5});
 assert.deepEqual(result,{reply:'Hello'});assert.deepEqual(seen,['en','Hello','Hello']);
});
test('explicit cancellation stops a provider that disregards abort, without late output',async()=>{
 const ctl=new AbortController();
 let opts,seen=0;
 const result=boundedCloudAnswer(o=>{opts=o;return new Promise(()=>{})},{signal:ctl.signal,onDelta:()=>seen++},{firstTextMs:3000});
 await Promise.resolve();ctl.abort();
 await assert.rejects(result,/Cancelled/);opts.onDelta('late');assert.equal(seen,0);
});
test('optional offline model installer ships only baseline ARM64 CPU runtime, not model weights',async()=>{
 const {readFile}=await import('node:fs/promises');
 const plugin=await readFile(new URL('../with-local-model.js',import.meta.url),'utf8');
 const inspector=await readFile(new URL('../scripts/inspect-air-apk.py',import.meta.url),'utf8');
 assert.match(plugin,/value:'rnllama,rnllama_v8'/);
 assert.match(plugin,/syncRNLlamaHtpAssets/);
 assert.match(inspector,/librnllama_jni_v8\.so/);
 assert.match(inspector,/\.gguf/);
});
