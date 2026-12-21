import test from 'node:test';
import assert from 'node:assert/strict';
import {MODEL_PACKS,modelById,canInstall,trainingSummary,coachMessages,safetyReply,safeResult} from '../src/offline-coach-model.mjs';
test('pinned public models have distinct 64-character SHA-256 values and approved source URLs',()=>{
 assert.equal(MODEL_PACKS.length,2);
 assert.equal(new Set(MODEL_PACKS.map(p=>p.sha256)).size,2);
 for(const p of MODEL_PACKS){assert.match(p.sha256,/^[a-f0-9]{64}$/);assert.match(p.url,/^https:\/\/huggingface\.co\/Qwen\//);assert.equal(modelById(p.id),p)}
 assert.equal(modelById('fake'),undefined);
});
test('device suitability rejects unsupported, memory-limited and storage-limited devices',()=>{
 const p=MODEL_PACKS[0],healthy={supported:true,totalRam:4*1024**3,freeBytes:2*1024**3};
 assert.equal(canInstall(p,healthy),'');
 assert.match(canInstall(p,{...healthy,supported:false}),/64-bit/);
 assert.match(canInstall(p,{...healthy,totalRam:1}),/RAM/);
 assert.match(canInstall(p,{...healthy,freeBytes:1}),/storage/);
});
test('optional summary contains only recent totals, not location, route or identity',()=>{
 const s=trainingSummary([{date:'2026-12-20',distance:5,minutes:31,route:['SECRET'],name:'SECRET'},{date:'2026-12-12',distance:96,minutes:500},{date:'2026-12-22',distance:15,minutes:90}],'2026-12-21');
 assert.match(s,/1 recorded activities; 5.0 km; 31 minutes/);
 assert.doesNotMatch(s,/SECRET/);
});
test('history and prompt context are bounded and training totals opt in',()=>{
 const history=Array.from({length:20},()=>({question:'x'.repeat(5000),reply:'y'.repeat(5000)}));
 const m=coachMessages('z'.repeat(5000),history);
 assert.equal(m.length,10);
 assert.equal(m.at(-1).content.length,800);
 assert.ok(m.every(v=>v.content.length<=800));
 assert.doesNotMatch(m[0].content,/Optional local training information/);
 assert.match(coachMessages('Hello',[],'5 km')[0].content,/5 km/);
});
test('safety screen intercepts urgent, medical and weight loss requests; regular training remains available',()=>{
 assert.match(safetyReply('I have chest pain'),/urgent/);
 assert.match(safetyReply('How can I lose weight?'),/qualified professional/);
 assert.equal(safetyReply('How to organize an easy run?'),null);
 assert.match(safeResult('Run through pain'),/qualified professional/);
 assert.match(safeResult(''),/did not produce/);
});

test('installed preferred model is selected automatically; missing model falls back to an installed pack',async()=>{
 const {preferredInstalledModel}=await import('../src/offline-coach-model.mjs');
 assert.equal(preferredInstalledModel({'qwen-lite':true,'qwen-standard':true},'qwen-standard'),'qwen-standard');
 assert.equal(preferredInstalledModel({'qwen-lite':true},'qwen-standard'),'qwen-lite');
 assert.equal(preferredInstalledModel({'qwen-standard':true},null),'qwen-standard');
 assert.equal(preferredInstalledModel({},'qwen-lite'),null);
 assert.equal(preferredInstalledModel({'unknown':true},'unknown'),null);
});
test('partial transfers require range support and never accept an appended full file',async()=>{
 const {transferStatus,runtimeOptions}=await import('../src/offline-coach-model.mjs');
 assert.equal(transferStatus(0,200),'verify');
 assert.equal(transferStatus(50,206),'verify');
 for(const code of [416,200])assert.equal(transferStatus(50,code),'restart');
 assert.equal(transferStatus(0,403),'error');
 assert.equal(runtimeOptions('test').n_gpu_layers,0);
});
