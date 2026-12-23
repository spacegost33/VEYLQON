import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import * as session from '../src/air-session-state.mjs';
import * as contextMemory from '../src/air-context.mjs';
import * as workoutIntents from '../src/health-air-activity.mjs';
import * as language from '../src/air-language.mjs';
import * as permissions from '../src/air-permissions.mjs';
import * as lumenState from '../src/lumen-state.mjs';

// Exercise the actual React component entry points with native Android/Expo
// boundaries mocked. Hook timing, pending TTS, recognizer events and UI
// callbacks are driven explicitly; the test does not pretend to emulate audio.
const req=createRequire(import.meta.url),babel=req('@babel/core');
function hooks(){
 let instance=null;
 const react={
  createElement(type,props,...children){return {type,props:{...(props||{}),children}}},
  useState(initial){const i=instance.cursor++,owner=instance;if(!(i in owner.slots))owner.slots[i]=typeof initial==='function'?initial():initial;return [owner.slots[i],value=>{const next=typeof value==='function'?value(owner.slots[i]):value;if(!Object.is(next,owner.slots[i])){owner.slots[i]=next;owner.dirty=true;}}]},
  useRef(initial){const i=instance.cursor++;return instance.slots[i]??(instance.slots[i]={current:initial})},
  useEffect(fn,deps){const i=instance.cursor++,owner=instance,old=owner.slots[i];if(!old||!deps||old.deps.length!==deps.length||deps.some((x,j)=>!Object.is(x,old.deps[j])))owner.effects.push(()=>{old?.cleanup?.();owner.slots[i]={deps,cleanup:fn()}})}
 };
 function render(Component,props){
  const r={slots:[],cursor:0,effects:[],props,dirty:true,tree:null,update(next){this.props={...this.props,...next};this.dirty=true;},async flush(){for(let i=0;i<40;i++){await Promise.resolve();if(!this.dirty)continue;this.dirty=false;this.cursor=0;this.effects=[];instance=this;this.tree=Component(this.props);instance=null;for(const effect of this.effects)effect();}},close(){for(const slot of this.slots)slot?.cleanup?.();}};
  return r;
 }
 return {react,render}
}
function timers(){
 let id=0,now=0;const jobs=new Map();
 const set=(fn,ms)=>{jobs.set(++id,{fn,at:now+ms});return id};
 const clear=id=>jobs.delete(id);
 function advance(ms){const end=now+ms;while(true){const next=[...jobs.entries()].filter(([,j])=>j.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;jobs.delete(next[0]);now=next[1].at;next[1].fn()}now=end}
 return {set,clear,advance};
}
function component(file,modules,time){
 const raw=fs.readFileSync(new URL('../src/'+file,import.meta.url),'utf8');
 const code=babel.transformSync(raw,{babelrc:false,configFile:false,plugins:[req.resolve('@babel/plugin-transform-react-jsx'),req.resolve('@babel/plugin-transform-modules-commonjs')]}).code;
 const mod={exports:{}};
 new Function('require','module','exports','setTimeout','clearTimeout',code)(name=>{if(!(name in modules))throw Error('Unknown mock '+name);return modules[name]},mod,mod.exports,time.set,time.clear);
 return mod.exports
}
function platform(){
 const subs=new Set();
 const app={currentState:'active',addEventListener(_type,fn){subs.add(fn);return {remove:()=>subs.delete(fn)}},change(state){this.currentState=state;for(const f of subs)f(state)}};
 const rn={AppState:app,Platform:{OS:'android',Version:33},BackHandler:{addEventListener(){return {remove(){}}}},Keyboard:{dismiss(){}},Linking:{},StyleSheet:{create:x=>x,absoluteFillObject:{}}};
 for(const tag of ['View','Text','Pressable','TextInput','ScrollView'])rn[tag]=tag;
 return rn;
}
function find(root,predicate){if(!root||typeof root!=='object')return null;if(Array.isArray(root)){for(const node of root){const hit=find(node,predicate);if(hit)return hit}return null}if(predicate(root))return root;return find(root.props?.children,predicate)}
const theme={mineralPaint:x=>x,mineralObject:f=>f};
function panelFixture({remembered=true,workout=true,otherActivity=false,modelCloud=false,model=async()=>null,host=async()=>{throw Error('not configured')},activeSport=null,allowFollowUp=true,initialTranscript=''}={}){
 const h=hooks(),time=timers(),rn=platform(),speeches=[],readiness=[],actions=[],AirMic=()=>null;
 const mods={react:h.react,'expo/fetch':{fetch:async()=>{}},'./air-offline':{interpretAirOnDevice:model},'./air-stream.mjs':{streamAirAnswer:host},'./air-context.mjs':contextMemory,'./offline-coach-model.mjs':{safetyReply:()=>null},'react-native':rn,'@expo/vector-icons':{Ionicons:'Icon'},'expo-sqlite':{openDatabaseSync:()=>({execSync(){},getFirstSync(sql){return sql.includes('FROM grants')?{settings:JSON.stringify({microphone:remembered,workout,otherActivity,modelCloud})}:null},runSync(){}})},
 './theme.mjs':theme,'./air-language.mjs':language,'./air-permissions.mjs':permissions,'./air-session-state.mjs':session,'./lumen-state.mjs':lumenState,'./lumen':{default:'Lumen',__esModule:true},
 './health-air-activity.mjs':workoutIntents,'./air-core.mjs':{airIntent:x=>x==='record my run'?'health.run.start':null},'./health-air-control.mjs':{healthAirScopes:{'health.run.start':'health.recordWorkout','health.activity.start':'health.recordOtherActivity'},invokeHealthAir:async(id,params)=>{assert.ok(params.grants.has(id.startsWith('health.activity.')?'health.recordOtherActivity':'health.recordWorkout'));actions.push(id);return 'Recording started.'}},
 './air-model.mjs':{classifyAirIntent:()=>null,localAirConversation:()=>null,permitsAirModelAction:()=>false},
 './air-wake':{AirWakeSettings:'WakeSettings',setAirWakeSpeechLanguage:async()=>true},
 './owner-voice-settings':{default:'OwnerSettings',ownerVoicePolicy:async()=>({enabled:false}),setOwnerVoiceAccount:async()=>{},ownerVoiceModule:null,__esModule:true},
 './air-wake-model.mjs':{wakeAccountKey:(origin,id)=>origin+'|'+id},
 './air-voice':{AirMic,speakAir:(text)=>new Promise(resolve=>speeches.push({text,resolve})),stopAirSpeech(){},downloadOfflineSpeech(){},getAirVoices:async()=>[],warmAirVoice(){}}
 };
 const Panel=component('air-panel.js',mods,time).default;
 const r=h.render(Panel,{account:'u',origin:'https://test.local',token:'test-token',activation:1,initialTranscript,allowFollowUp,activeSport,onWakeReady:v=>readiness.push(v),stopWake:async()=>true,handlers:{},close(){}});
 return {r,time,rn,speeches,readiness,actions,mic:()=>find(r.tree,e=>e.type===AirMic)?.props,button:label=>find(r.tree,e=>e.type==='Pressable'&&!!find(e.props.children,child=>child.type==='Text'&&child.props.children.includes(label)))?.props,async transcript(text){this.mic().onListening(true);await r.flush();this.mic().onListening(false);this.mic().onTranscript(text,{uncertain:false});await r.flush()},async reply(){assert.ok(speeches.length);speeches.at(-1).resolve(true);await r.flush()}};
}
test('actual Health panel schedules a new mic only after each finished spoken reply; silence and sleep rearm wake',async()=>{
 const p=panelFixture();try{
  await p.r.flush();assert.equal(p.mic().autoToken,1);assert.equal(p.readiness.at(-1),false);assert.ok(p.mic().wakeGreeting);
  await p.transcript('what time is it');assert.match(p.speeches.at(-1).text,/It’s/);assert.equal(p.mic().autoToken,1);assert.equal(p.mic().disabled,true);
  await p.reply();assert.equal(p.mic().autoToken,2);assert.equal(p.mic().autoListen,true);assert.equal(p.mic().wakeGreeting,null);assert.equal(p.readiness.at(-1),false);
  await p.transcript('what time is it');await p.reply();assert.equal(p.mic().autoToken,3);
  p.mic().onNoSpeech();await p.r.flush();assert.equal(p.mic().autoListen,false);assert.equal(p.readiness.at(-1),true);
  p.r.update({activation:2});await p.r.flush();assert.equal(p.mic().autoToken,1);assert.ok(p.mic().wakeGreeting);assert.equal(p.readiness.at(-1),false);
  await p.transcript('go to sleep');assert.match(p.speeches.at(-1).text,/whenever/);assert.equal(p.mic().autoListen,false);
  await p.reply();assert.equal(p.readiness.at(-1),true);assert.equal(p.actions.length,0);
 }finally{p.r.close()}
});
test('actual panel one-time permission does not silently renew after a reply',async()=>{
 const p=panelFixture({remembered:false});try{
  await p.r.flush();const gate=p.mic().beforeListen();await p.r.flush();
  assert.ok(p.button('Allow this time'));p.button('Allow this time').onPress();await p.r.flush();assert.equal((await gate).offlineOnly,true);
  await p.transcript('what time is it');await p.reply();
  assert.equal(p.mic().autoListen,false);assert.equal(p.readiness.at(-1),true);
 }finally{p.r.close()}
});
test('cross-app workout review still requires confirmation and never opens follow-up mic',async()=>{
 const p=panelFixture({allowFollowUp:false,initialTranscript:'record my run'});try{
  await p.r.flush();assert.equal(p.mic().autoListen,false);assert.equal(p.actions.length,0);
  assert.ok(p.button('Confirm'));p.button('Confirm').onPress();await p.r.flush();
  assert.deepEqual(p.actions,['health.run.start']);await p.reply();assert.equal(p.mic().autoListen,false);assert.equal(p.readiness.at(-1),true);
 }finally{p.r.close()}
});
test('actual panel backgrounding cancels follow-up even when a TTS result is pending',async()=>{
 const p=panelFixture();try{
  await p.r.flush();await p.transcript('what time is it');p.rn.AppState.change('background');await p.r.flush();await p.reply();
  p.rn.AppState.change('active');await p.r.flush();assert.equal(p.mic().autoListen,false);assert.equal(p.readiness.at(-1),true);
 }finally{p.r.close()}
});
test('actual AirMic repeats one-shot capture per new token and silence releases ownership',async()=>{
 const h=hooks(),time=timers(),rn=platform(),listeners=new Map(),starts=[],transcripts=[],idle=[];
 let state='inactive';
 const rec={supportsOnDeviceRecognition:()=>true,isRecognitionAvailable:()=>true,requestPermissionsAsync:async()=>({granted:true}),getStateAsync:async()=>state,start(opts){assert.equal(state,'inactive');state='recognizing';starts.push(opts)},abort(){state='inactive'}};
 const events={ExpoSpeechRecognitionModule:rec,useSpeechRecognitionEvent(name,fn){h.react.useEffect(()=>{listeners.set(name,fn);return()=>{if(listeners.get(name)===fn)listeners.delete(name)}},[name,fn])}};
 const Speech={getAvailableVoicesAsync:async()=>[],stop:async()=>{},speak(_text,options){options.onDone()}};
 const Mic=component('air-voice.js',{'react':h.react,'react-native':rn,'expo-speech-recognition':events,'expo-speech':Speech,'./theme.mjs':theme,'./air-language.mjs':language,'./air-session-state.mjs':session},time).AirMic;
 const r=h.render(Mic,{autoListen:true,autoToken:1,hideTrigger:true,beforeListen:async()=>({offlineOnly:true}),onTranscript:text=>transcripts.push(text),onNoSpeech:()=>idle.push(true)});
 try{
  await r.flush();time.advance(25);await r.flush();assert.equal(starts.length,1);assert.equal(starts[0].continuous,false);
  listeners.get('result')({isFinal:true,results:[{transcript:'first',confidence:.99}]});state='inactive';listeners.get('end')();await r.flush();assert.deepEqual(transcripts,['first']);
  r.update({disabled:true});await r.flush();r.update({disabled:false});await r.flush();time.advance(25);await r.flush();assert.equal(starts.length,1);
  r.update({autoToken:2});await r.flush();time.advance(25);await r.flush();assert.equal(starts.length,2);
  time.advance(session.AIR_CONVERSATION_IDLE_MS);await r.flush();assert.equal(state,'inactive');assert.equal(idle.length,1);
  r.update({captureAllowed:false});await r.flush();time.advance(25);await r.flush();assert.equal(starts.length,2);
  r.update({captureAllowed:true,autoToken:3});await r.flush();time.advance(25);await r.flush();assert.equal(starts.length,3);
  rn.AppState.change('background');await r.flush();assert.equal(state,'inactive');
 }finally{r.close()}
});

test('owner voice capture returns only verified commands; mismatch never falls back to platform ASR',async()=>{
 const h=hooks(),time=timers(),rn=platform(),starts=[],transcripts=[],failures=[],spoken=[];
 const replies=[{status:'voice_mismatch',text:'untrusted command'},{status:'verified',text:'what time is it'}];
 rn.NativeModules={AirOwnerVoice:{captureCommand:async()=>replies.shift(),cancelCapture:async()=>true}};
 const rec={supportsOnDeviceRecognition:()=>false,isRecognitionAvailable:()=>false,requestPermissionsAsync:async()=>({granted:true}),getStateAsync:async()=>'inactive',start(opts){starts.push(opts)},abort(){}};
 const events={ExpoSpeechRecognitionModule:rec,useSpeechRecognitionEvent(){}};
 const Speech={getAvailableVoicesAsync:async()=>[],stop:async()=>{},speak(text,o){spoken.push(text);o.onDone()}};
 const Mic=component('air-voice.js',{'react':h.react,'react-native':rn,'expo-speech-recognition':events,'expo-speech':Speech,'./theme.mjs':theme,'./air-language.mjs':language,'./air-session-state.mjs':session},time).AirMic;
 const r=h.render(Mic,{autoListen:true,autoToken:1,hideTrigger:true,beforeListen:async()=>({offlineOnly:true,ownerAccount:'https://test.local|u'}),onTranscript:text=>transcripts.push(text),onCaptureFailure:()=>failures.push(true)});
 try{
  await r.flush();time.advance(25);await r.flush();assert.deepEqual(transcripts,[]);assert.equal(starts.length,0);assert.equal(failures.length,1);assert.ok(spoken.some(x=>x.includes('Voice mismatch')));
  r.update({autoToken:2});await r.flush();time.advance(25);await r.flush();assert.deepEqual(transcripts,[]);time.advance(350);await r.flush();assert.deepEqual(transcripts,['what time is it']);assert.equal(starts.length,0);
 }finally{r.close()}
});

test('early Android no-match or busy does not end conversation: retries same authorized turn, waits for real ready',async()=>{
 const h=hooks(),time=timers(),rn=platform(),listeners=new Map(),starts=[],transcripts=[],idle=[],failures=[],ready=[];let state='inactive',gates=0,requests=0;
 const rec={supportsOnDeviceRecognition:()=>true,isRecognitionAvailable:()=>true,getPermissionsAsync:async()=>({granted:true}),requestPermissionsAsync:async()=>{requests++;return {granted:true}},getStateAsync:async()=>state,start(opts){assert.equal(state,'inactive');state='recognizing';starts.push(opts)},abort(){state='inactive'}};
 const events={ExpoSpeechRecognitionModule:rec,useSpeechRecognitionEvent(name,fn){h.react.useEffect(()=>{listeners.set(name,fn);return()=>{if(listeners.get(name)===fn)listeners.delete(name)}},[name,fn])}};
 const Speech={getAvailableVoicesAsync:async()=>[],stop:async()=>{},speak(_text,o){o.onDone()}};
 const Mic=component('air-voice.js',{'react':h.react,'react-native':rn,'expo-speech-recognition':events,'expo-speech':Speech,'./theme.mjs':theme,'./air-language.mjs':language,'./air-session-state.mjs':session},time).AirMic;
 const r=h.render(Mic,{autoListen:true,autoToken:1,hideTrigger:true,wakeGreeting:'Hello, sir. I am here.',beforeListen:async()=>{gates++;return {offlineOnly:true}},onTranscript:text=>transcripts.push(text),onNoSpeech:()=>idle.push(true),onCaptureFailure:e=>failures.push(e),onReady:v=>ready.push(v)});
 try{
  await r.flush();time.advance(25);await r.flush();assert.equal(starts.length,0); // settle after TTS before opening actual mic
  time.advance(300);await r.flush();assert.equal(starts.length,1);assert.equal(ready.at(-1),false);
  listeners.get('error')({error:'busy'});state='inactive';listeners.get('end')();await r.flush();assert.deepEqual(idle,[]);assert.deepEqual(failures,[]);
  time.advance(400);await r.flush();assert.equal(starts.length,2);listeners.get('start')();assert.equal(ready.at(-1),true);
  listeners.get('error')({error:'no-speech'});state='inactive';listeners.get('end')();await r.flush();assert.equal(ready.at(-1),false);assert.deepEqual(idle,[]);
  time.advance(650);await r.flush();assert.equal(starts.length,3);listeners.get('start')();listeners.get('result')({isFinal:true,results:[{transcript:'what time is it',confidence:.99}]});state='inactive';listeners.get('end')();await r.flush();
  assert.deepEqual(transcripts,['what time is it']);assert.equal(gates,1);assert.equal(requests,0);assert.ok(starts.every(o=>o.requiresOnDeviceRecognition));assert.deepEqual(failures,[]);
  r.update({autoToken:2,wakeGreeting:null});await r.flush();time.advance(25);await r.flush();time.advance(350);await r.flush();assert.equal(starts.length,4);
  listeners.get('error')({error:'language-not-supported'});state='inactive';listeners.get('end')();await r.flush();assert.match(failures.at(-1),/Speech language unavailable/);time.advance(15000);await r.flush();assert.equal(starts.length,4);
 }finally{r.close()}
});

test('early failures retain the bounded idle window, and background cancels pending retry',async()=>{
 const h=hooks(),time=timers(),rn=platform(),listeners=new Map(),starts=[],idle=[];let state='inactive';
 const rec={supportsOnDeviceRecognition:()=>true,requestPermissionsAsync:async()=>({granted:true}),getStateAsync:async()=>state,start(){state='recognizing';starts.push(1)},abort(){state='inactive'}};
 const events={ExpoSpeechRecognitionModule:rec,useSpeechRecognitionEvent(name,fn){h.react.useEffect(()=>{listeners.set(name,fn);return()=>{if(listeners.get(name)===fn)listeners.delete(name)}},[name,fn])}};
 const Mic=component('air-voice.js',{'react':h.react,'react-native':rn,'expo-speech-recognition':events,'expo-speech':{stop:async()=>{}},'./theme.mjs':theme,'./air-language.mjs':language,'./air-session-state.mjs':session},time).AirMic;
 const r=h.render(Mic,{autoListen:true,autoToken:1,hideTrigger:true,beforeListen:async()=>({offlineOnly:true}),onNoSpeech:()=>idle.push(true)});
 try{
  await r.flush();time.advance(25);await r.flush();
  for(let i=0;i<=session.AIR_RECOGNITION_RETRIES;i++){state='inactive';listeners.get('error')({error:'speech-timeout'});listeners.get('end')();await r.flush();assert.equal(idle.length,0);time.advance(Math.min(1600,400+i*250));await r.flush()}
  assert.equal(starts.length,1+session.AIR_RECOGNITION_RETRIES);time.advance(15000);await r.flush();assert.equal(idle.length,1);
  r.update({autoToken:2});await r.flush();time.advance(25);await r.flush();let before=starts.length;state='inactive';listeners.get('error')({error:'busy'});listeners.get('end')();await r.flush();rn.AppState.change('background');await r.flush();time.advance(20000);await r.flush();assert.equal(starts.length,before);assert.equal(idle.length,1);
 }finally{r.close()}
});
test('natural walking activity reaches actual Health panel and honors separate activity grant',async()=>{
 const p=panelFixture({otherActivity:true});try{
  await p.r.flush();await p.transcript('start walking activity');assert.deepEqual(p.actions,['health.activity.start']);
  await p.reply();assert.equal(p.mic().autoToken,2);
 }finally{p.r.close()}
 const q=panelFixture({otherActivity:false});try{
  await q.r.flush();await q.transcript('start walking activity');
  assert.deepEqual(q.actions,[]);assert.ok(q.button('Allow and remember'));
  q.button('Allow and remember').onPress();await q.r.flush();assert.deepEqual(q.actions,['health.activity.start']);
 }finally{q.r.close()}
});
test('known ASR error record marun prompts exact run confirmation before action',async()=>{
 const p=panelFixture();try{
  await p.r.flush();await p.transcript('record marun');assert.equal(p.actions.length,0);assert.ok(p.button('Confirm'));
  assert.match(p.speeches.at(-1).text,/Start recording your run/i);
  p.button('Confirm').onPress();await p.r.flush();assert.deepEqual(p.actions,['health.run.start']);
 }finally{p.r.close()}
});
test('ambiguous activity asks which sport and accepts walking as a follow-up',async()=>{
 const p=panelFixture({otherActivity:true});try{
  await p.r.flush();await p.transcript('start activity');assert.match(p.speeches.at(-1).text,/Which activity/i);assert.equal(p.actions.length,0);
  await p.reply();await p.transcript('walking');assert.deepEqual(p.actions,['health.activity.start']);
 }finally{p.r.close()}
});
test('repeated misunderstood requests stop after two distinct replies, no endless audio loop',async()=>{
 const p=panelFixture();try{
  await p.r.flush();await p.transcript('record a zamble');const first=p.speeches.at(-1).text;await p.reply();
  await p.transcript('record a zamble');assert.notEqual(p.speeches.at(-1).text,first);
  await p.reply();assert.equal(p.mic().autoListen,false);assert.equal(p.actions.length,0);
 }finally{p.r.close()}
});
test('AIR echo is not spoken back: silent retry once, then sleep',async()=>{
 const p=panelFixture();try{
  await p.r.flush();await p.transcript('record a zamble');const echo=p.speeches.at(-1).text;await p.reply();
  const speeches=p.speeches.length;await p.transcript(echo);assert.equal(p.speeches.length,speeches);assert.equal(p.mic().autoListen,true);
  await p.transcript(echo);assert.equal(p.speeches.length,speeches);assert.equal(p.mic().autoListen,false);assert.equal(p.actions.length,0);
 }finally{p.r.close()}
});
test('Health panel actually asks installed local model for contextual follow-ups, never calls hosted model without consent',async()=>{
 const calls=[];const p=panelFixture({model:async(q,opts)=>{calls.push({q,history:opts.history});return {action:'answer',language:'en',reply:calls.length===1?'An easy run is conversational pace.':'Keep the follow-up run easy too.'}},host:async()=>assert.fail('unconsented hosted inference')});
 try{
  await p.r.flush();await p.transcript('how do I pace a relaxed workout?');assert.match(p.speeches.at(-1).text,/conversational pace/);await p.reply();
  await p.transcript('what about the next one?');assert.match(p.speeches.at(-1).text,/follow-up run/);await p.reply();
  assert.equal(calls.length,2);assert.deepEqual(calls[1].history,[{request:'how do I pace a relaxed workout',reply:'An easy run is conversational pace.'}]);
  assert.equal(p.actions.length,0);
  p.mic().onNoSpeech();await p.r.flush();p.r.update({activation:2});await p.r.flush();
  await p.transcript('a new question');assert.deepEqual(calls.at(-1).history,[]);
 }finally{p.r.close()}
});
test('local command succeeds without loading any model',async()=>{
 const p=panelFixture({model:async()=>assert.fail('fast path consulted model'),host:async()=>assert.fail('fast path consulted hosted model')});
 try{await p.r.flush();await p.transcript('record my run');assert.deepEqual(p.actions,['health.run.start'])}finally{p.r.close()}
});
test('local model cannot execute an unsupported action or override current request',async()=>{
 const p=panelFixture({model:async()=>({action:'health.run.start',language:'en'})});
 try{await p.r.flush();await p.transcript('how do I stretch');assert.deepEqual(p.actions,[]);assert.match(p.speeches.at(-1).text,/language model/)}finally{p.r.close()}
});
test('hosted model receives only previous hosted turns, with separate permission; streamed sentences not repeated',async()=>{
 const sent=[];const p=panelFixture({modelCloud:true,host:async opts=>{
  sent.push(opts.history);opts.onDelta('Easy, sir.','Easy, sir.');opts.onSentence('Easy, sir.','en');return {reply:'Easy, sir.',language:'en'};
 }});
 try{
  await p.r.flush();await p.transcript('what is easy pacing?');assert.match(p.speeches.at(-1).text,/Let me think/);await p.reply();
  assert.equal(p.speeches.at(-1).text,'Easy, sir.');await p.reply();assert.equal(p.mic().autoToken,2);
  await p.transcript('what about again?');await p.reply();await p.reply();
  assert.deepEqual(sent[0],[]);assert.deepEqual(sent[1],[{request:'what is easy pacing',reply:'Easy, sir.'}]);
  assert.equal(p.speeches.filter(s=>s.text==='Easy, sir.').length,2);
 }finally{p.r.close()}
});
