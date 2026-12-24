import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import * as routing from '../src/air-auto-routing.mjs';
import * as localPlan from '../src/air-local-plan.mjs';
import * as pack from '../src/air-offline-model.mjs';
import * as context from '../../health-mobile/src/air-context.mjs';
const req=createRequire(import.meta.url),babel=req('@babel/core');
const source=fs.readFileSync(new URL('../src/air-offline-runtime.js',import.meta.url),'utf8');
const compiled=babel.transformSync(source,{babelrc:false,configFile:false,plugins:[req.resolve('@babel/plugin-transform-modules-commonjs')]}).code;
function fixture({digest=pack.AIR_MODEL_PACK.sha256,downloadSize=pack.AIR_MODEL_PACK.bytes,response='A local answer.',status=200,inferenceError=false,installed=false,wifi=false}={}){
 const events=[],files=new Map(),dir='file:///app/files/air-models/',part=dir+'qwen-lite.gguf.part',final=dir+'qwen-lite.gguf';
 if(installed)files.set(final,pack.AIR_MODEL_PACK.bytes);
 const f={
  documentDirectory:'file:///app/files/',
  makeDirectoryAsync:async()=>{},
  getInfoAsync:async path=>({exists:files.has(path),size:files.get(path),isDirectory:false}),
  deleteAsync:async path=>{files.delete(path);events.push(['delete',path])},
  moveAsync:async ({from,to})=>{files.set(to,files.get(from));files.delete(from);events.push(['move',from,to])},
  createDownloadResumable:(url,path,options,progress)=>({downloadAsync:async()=>{events.push(['download',url,path,options]);files.set(path,downloadSize);progress({totalBytesWritten:downloadSize});return {status};},pauseAsync:async()=>{events.push(['pause'])}})
 };
 const modules={
  'react-native':{Platform:{OS:'android'},AppState:{currentState:'active',addEventListener:()=>({remove(){}})},NativeModules:{AirLocalModel:{networkStatus:async()=>({internet:wifi,wifi,unmetered:wifi}),downloadWifiModel:async confirmed=>{events.push(['wifi-download',confirmed]);files.set(part,pack.AIR_MODEL_PACK.bytes);return true},wifiDownloadProgress:async()=>pack.AIR_MODEL_PACK.bytes,cancelWifiDownload:async()=>events.push(['wifi-cancel']),deviceInfo:async()=>({supported:true,totalRam:4*1024**3,availableRam:2*1024**3,freeBytes:2*1024**3,lowMemory:false}),sha256:async path=>{events.push(['hash',path]);return digest}}}},
  'expo-file-system/legacy':f,'./air-offline-model.mjs':pack,'./air-local-plan.mjs':localPlan,'./air-auto-routing.mjs':routing,'../../health-mobile/src/air-context.mjs':context,
  'llama.rn':{initLlama:async opts=>{events.push(['init',opts.model]);return {completion:async x=>{events.push(['completion',x]);if(inferenceError)throw Error('Native failure');return {text:response}},release:async()=>events.push(['release']),stopCompletion:async()=>events.push(['stop'])}}}
 };
 const mod={exports:{}};
 new Function('require','module','exports',compiled)(key=>{if(!(key in modules))throw Error(key);return modules[key]},mod,mod.exports);
 return {...mod.exports,events,files,part,final};
}
test('model setup needs explicit user consent, downloads only pinned artifact, verifies hash and executes startup before install',async()=>{
 const f=fixture();
 await assert.rejects(f.downloadOfflineModel(),/Confirm/);
 assert.deepEqual(f.events,[]);
 assert.equal(await f.downloadOfflineModel({confirmed:true}),true);
 assert.ok(f.files.has(f.final));assert.ok(!f.files.has(f.part));
 const types=f.events.map(x=>x[0]);assert.ok(types.indexOf('hash')<types.indexOf('init'));assert.ok(types.indexOf('completion')<types.indexOf('move'));
 assert.equal(f.events.find(e=>e[0]==='download')[1],pack.AIR_MODEL_PACK.url);
 assert.deepEqual(f.events.find(e=>e[0]==='download')[3],{});
});
test('bad bytes, digest, HTTP or actual startup refuse install and discard partial data',async()=>{
 for(const options of [{digest:'bad'},{downloadSize:123},{status:404},{inferenceError:true}]){
  const f=fixture(options);await assert.rejects(f.downloadOfflineModel({confirmed:true}));
  assert.equal(f.files.has(f.final),false);assert.equal(f.files.has(f.part),false);
 }
});
test('offline runtime does not fetch during generation; uses only validated local history and never runs generated actions',async()=>{
 const f=fixture({installed:true});
 assert.equal(await f.optionalLocalAnswer('Explain a tree',{history:[{request:'What is a leaf?',reply:'A plant organ.'}]}),'A local answer.');
 assert.ok(!f.events.some(x=>x[0]==='download'));assert.ok(f.events.some(x=>x[0]==='hash'&&x[1]===f.final));
 const completion=f.events.find(x=>x[0]==='completion')[1];
 assert.deepEqual(completion.messages.slice(1).map(x=>x.content),['What is a leaf?','A plant organ.','Explain a tree']);
 assert.ok(f.events.some(x=>x[0]==='release'));
 assert.equal(await fixture({installed:true,response:'I have sent the message.'}).optionalLocalAnswer('Send a message'),null);
 assert.equal(await fixture({installed:true,digest:'bad'}).optionalLocalAnswer('Explain'),null);
});

test('on-device workflow uses the same verified model without any fetch and validates results',async()=>{
 const f=fixture({installed:true,response:'{"kind":"draft","steps":[{"kind":"volume","percent":25}]}'});
 assert.deepEqual(await f.optionalLocalWorkflow('Set volume to 25 percent'),{kind:'draft',steps:[{kind:'volume',percent:25}]});
 assert.ok(!f.events.some(x=>x[0]==='download'));
 assert.deepEqual(f.events.find(x=>x[0]==='completion')[1].messages.map(x=>x.role),['system','user']);
 const bad=fixture({installed:true,response:'{"kind":"draft","steps":[{"kind":"shell","command":"anything"}]}'});
 assert.equal(await bad.optionalLocalWorkflow('Set volume to 25 percent'),null);
});

test('automatic preparation calls only network-bound native Wi-Fi downloader, never regular download',async()=>{
 const off=fixture({wifi:false});await assert.rejects(off.downloadOfflineModel({confirmed:true,wifiOnly:true}),/Wi-Fi/);assert.ok(!off.events.some(e=>e[0]==='download'||e[0]==='wifi-download'));
 const on=fixture({wifi:true});assert.equal(await on.downloadOfflineModel({confirmed:true,wifiOnly:true}),true);assert.ok(on.events.some(e=>e[0]==='wifi-download'&&e[1]));assert.ok(!on.events.some(e=>e[0]==='download'));assert.ok(on.files.has(on.final));
});
