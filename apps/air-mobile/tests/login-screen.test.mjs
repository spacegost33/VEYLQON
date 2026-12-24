import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import * as contextMemory from '../../health-mobile/src/air-context.mjs';
import * as auth from '../src/auth-session.mjs';
import * as model from '../src/standalone-model.mjs';
import * as natural from '../src/air-natural.mjs';
import * as agentTools from '../src/agent-tools.mjs';
const req=createRequire(import.meta.url),babel=req('@babel/core');
const origin='https://veylqon.example';
const session=(verified=true)=>({origin,token:'A'.repeat(43),expires:new Date(Date.now()+60000).toISOString(),user:{id:'owner-1',email:'owner@example.test',emailRequired:true,emailVerified:verified}});

function fixture({cached=null,restored=cached,signInResult=session(),rejectLogin=false,cloud=false,cloudContext=false,agent=false,pythonExecution=false,executePython=async()=>{throw Error("unexpected execution")},lifeRead=false,lifeWrite=false,confirm=true,agentHost=async()=>{throw Error("not configured")},taskRead=async()=>{throw Error("unexpected task read")},taskCreate=async()=>{throw Error("unexpected task write")},releaseUpdate=null,host=async()=>{throw Error('not configured')}}={}){
 let cursor=0,dirty=true,effects=[],tree;const slots=[],events=[],saved=new Map();
 if(cached){saved.set('veylqon-air-login-v1',JSON.stringify(cached));saved.set(model.preferenceStorageKey(origin,cached.user.id),JSON.stringify({setupComplete:true,cloud,cloudContext,agent,pythonExecution,lifeRead,lifeWrite}))}
 const react={
  createElement(type,props,...children){return {type,props:{...(props||{}),children}}},
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{const next=typeof value==='function'?value(slots[i]):value;if(!Object.is(next,slots[i])){slots[i]=next;dirty=true}}]},
  useRef(initial){const i=cursor++;return slots[i]??(slots[i]={current:initial})},
  useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||!deps||deps.some((x,j)=>!Object.is(x,old.deps[j]))||deps.length!==old.deps.length)effects.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:fn()}})},
  useCallback(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((x,j)=>!Object.is(x,old.deps[j]))||deps.length!==old.deps.length)slots[i]={deps,fn};return slots[i].fn}
 };
 const bridge={setAuthenticatedAccount:async(key,expiry)=>{events.push(['auth',key]);if(key)assert.ok(expiry>Date.now());return true},diagnostics:async()=>({mode:'background',phase:'off',ownerTest:false,microphone:true,notifications:true}),preference:async()=> 'background',status:async()=> 'off',start:async(key)=>{events.push(['start',key]);return true},speakReply:async(_account,text)=>{events.push(['speak',text]);return true},stopReply:async()=>true,sleepConversation:async()=>true};
 const rn={Alert:{alert:(title,detail,buttons)=>{events.push(['confirm',title,detail]);buttons[confirm?1:0].onPress()}},Share:{share:async data=>events.push(['share',data])},AppState:{currentState:'active',addEventListener:()=>({remove(){}})},NativeModules:{AirWake:bridge},NativeEventEmitter:class{addListener(){return {remove(){}}}},Linking:{getInitialURL:async()=>null,addEventListener:()=>({remove(){}})},StyleSheet:{create:x=>x},Platform:{Version:33}};
 for(const tag of ['View','Text','Pressable','TextInput','ScrollView','Modal','Switch'])rn[tag]=tag;
 const modules={react,'./src/air-natural.mjs':natural,'./src/use-air-update':{useAirUpdate:()=>({installed:'1.33.3',update:releaseUpdate,status:'ready',refresh:()=>{}})},'react-native':rn,'react-native-safe-area-context':{SafeAreaProvider:'Provider',SafeAreaView:'Safe'},'expo-secure-store':{getItemAsync:async k=>saved.get(k),setItemAsync:async(k,v)=>saved.set(k,v),deleteItemAsync:async k=>saved.delete(k)},'expo/fetch':{fetch:async()=>{}},'../health-mobile/src/air-language.mjs':{airLanguages:{en:'en-IN'},detectAirLanguage:()=> 'en',localAirTime:()=>false},'../health-mobile/src/air-conversation.mjs':{localAirConversation:()=>null},'../health-mobile/src/air-stream.mjs':{streamAirAnswer:host},'../health-mobile/src/air-context.mjs':contextMemory,'./src/phone-controls.mjs':{parsePhoneCommand:()=>null},'./src/api':{origin,airSignIn:async()=>{if(rejectLogin)throw Error('Invalid login');return signInResult},airRestoreSession:async value=>value?restored:null,airDisconnect:async()=>true,airSendVerification:async()=>true,airVerifyCode:async()=>true},'./src/veylqon-message.mjs':{createVeylqonMessenger:()=>({}),isVeylqonMessageIntent:()=>false},'./src/Silk':{default:'Silk',__esModule:true},'../health-mobile/src/owner-voice-settings':{default:'Owner',__esModule:true,setOwnerVoiceAccount:async()=>{}},'./src/standalone-model.mjs':model,'./src/auth-session.mjs':auth,'./src/agent-tools.mjs':agentTools,'./src/agent-client.mjs':{streamAirAgent:agentHost,agentAvailability:async()=>false,readPendingLifeTasks:taskRead,createReviewedLifeTask:taskCreate,executeReviewedPythonDraft:executePython}};
 const raw=fs.readFileSync(new URL('../App.js',import.meta.url),'utf8').replace('function AIR(){','export function AIR(){');
 const compiled=babel.transformSync(raw,{babelrc:false,configFile:false,plugins:[req.resolve('@babel/plugin-transform-react-jsx'),req.resolve('@babel/plugin-transform-modules-commonjs')]}).code,mod={exports:{}};
 new Function('require','module','exports','setTimeout','clearTimeout','setInterval','clearInterval',compiled)(name=>{if(!(name in modules))throw Error('Unexpected module '+name);return modules[name]},mod,mod.exports,()=>1,()=>{},()=>2,()=>{});
 function all(root,pred){if(!root||typeof root!=='object')return [];if(Array.isArray(root))return root.flatMap(x=>all(x,pred));return [...(pred(root)?[root]:[]),...all(root.props?.children,pred)]}
 async function flush(){for(let i=0;i<100;i++){await Promise.resolve();if(!dirty)continue;dirty=false;cursor=0;effects=[];tree=mod.exports.AIR();for(const effect of effects)effect()}}
 return {events,saved,flush,nav:label=>all(tree,e=>e.props?.accessibilityRole==='tab'&&e.props?.accessibilityLabel===label)[0]?.props,inputs:()=>all(tree,e=>e.type==='TextInput'),btn:label=>all(tree,e=>e.props?.label===label)[0]?.props,visibleText:()=>JSON.stringify(tree,(k,v)=>typeof v==='function'?undefined:v),notice:()=>all(tree,e=>typeof e.type==='function'&&e.type.name==='UpdateNotice').map(e=>e.props.release.update),close:()=>slots.forEach(s=>s?.cleanup?.())};
}
test('actual AIR UI starts signed out, authenticates before arming, and sign-out revokes native lease',async()=>{
 const f=fixture();try{
  await f.flush();assert.ok(f.btn('Sign in to AIR'));assert.equal(f.btn('Permissions and settings'),undefined);assert.deepEqual(f.events,[['auth','']]);
  const [user,pass]=f.inputs();user.props.onChangeText('owner');pass.props.onChangeText('secret');await f.flush();
  await f.btn('Sign in to AIR').onPress();await f.flush();
  assert.ok(f.btn('Not now'));f.btn('Not now').onPress();await f.flush();await f.btn('Continue').onPress();await f.flush();f.btn('Continue without profile').onPress();await f.flush();await f.btn('Finish setup').onPress();await f.flush();assert.ok(f.btn('Permissions and settings'));assert.equal(f.btn('Sign in to AIR'),undefined);
  assert.ok(f.events.some(e=>e[0]==='start'&&e[1]===origin+'|owner-1'));
  assert.ok(f.events.findIndex(e=>e[0]==='start')>f.events.findIndex(e=>e[0]==='auth'&&e[1]===origin+'|owner-1'));
  await f.btn('Sign out of AIR').onPress();await f.flush();
  assert.ok(f.btn('Sign in to AIR'));assert.equal(f.events.at(-1)[1],'');assert.equal(f.saved.has('veylqon-air-login-v1'),false);
 }finally{f.close()}
});
test('unverified and rejected logins never enable wake or assistant UI',async()=>{
 for(const options of [{signInResult:session(false)},{rejectLogin:true}]){
  const f=fixture(options);try{
   await f.flush();const [u,p]=f.inputs();u.props.onChangeText('owner');p.props.onChangeText('secret');await f.flush();
   await f.btn('Sign in to AIR').onPress();await f.flush();
   assert.ok(!f.events.some(e=>e[0]==='start'||e[0]==='auth'&&e[1]));assert.equal(f.btn('Permissions and settings'),undefined);
   assert.ok(f.btn(options.rejectLogin?'Sign in to AIR':'Send verification code'));
  }finally{f.close()}
 }
});
test('cold restore rejected by server stays signed out; verified restore reuses account',async()=>{
 for(const restores of [null,session()]){
  const f=fixture({cached:session(),restored:restores});try{await f.flush();
   assert.equal(!!f.btn('Permissions and settings'),!!restores);
   assert.equal(f.events.some(e=>e[0]==='start'),!!restores);
  }finally{f.close()}
 }
});
test('standalone typed follow-ups include only previously hosted turns if context permission is on',async()=>{
 for(const cloudContext of [true,false]){
  const sent=[];const f=fixture({cached:session(),cloud:true,cloudContext,host:async opts=>{
   sent.push(opts.history);opts.onDelta('Here is the answer.', 'Here is the answer.');opts.onSentence('Here is the answer.','en');return {reply:'Here is the answer.',language:'en'};
  }});
  try{
   await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();for(const question of ['Explain stars','and planets?']){
    f.inputs()[0].props.onChangeText(question);await f.flush();
    f.btn('Send to AIR').onPress();await f.flush();
   }
   assert.equal(sent.length,2);
   assert.deepEqual(sent[0],[]);
   assert.deepEqual(sent[1],cloudContext?[{request:'Explain stars',reply:'Here is the answer.'}]:[]);
   assert.equal(f.events.filter(e=>e[0]==='speak'&&e[1]==='Here is the answer.').length,2);
  }finally{f.close()}
 }
});
test('update notice is reachable both before and after login without microphone permissions',async()=>{
 const update={version:'1.33.4',url:'https://github.com/spacegost33/VEYLQON/releases/download/air-android-v1.33.4/VEYLQON-AIR-1.33.4.apk',size:22000000};
 const f=fixture({releaseUpdate:update});
 try{
  await f.flush();assert.deepEqual(f.notice(),[update]);assert.ok(f.btn('Sign in to AIR'));assert.ok(!f.events.some(e=>e[0]==='start'));
  const [u,p]=f.inputs();u.props.onChangeText('owner');p.props.onChangeText('pass');await f.flush();await f.btn('Sign in to AIR').onPress();await f.flush();f.btn('Not now').onPress();await f.flush();await f.btn('Continue').onPress();await f.flush();f.btn('Continue without profile').onPress();await f.flush();await f.btn('Finish setup').onPress();await f.flush();
  assert.ok(f.notice().includes(update));assert.ok(f.btn('Check for updates'));
 }finally{f.close()}
});

test('actual AIR UI routes local math without model, code only with separate consent, and never shares automatically',async()=>{
 const sent=[],contexts=[];const artifact={filename:'sort.py',language:'python',content:'print(sorted([2,1]))'};
 const f=fixture({cached:session(),cloud:true,agent:true,agentHost:async opts=>{sent.push(opts.text);contexts.push(opts.artifactContext);opts.onTool('calculate');return {reply:'Code draft ready, sir.',artifact}}});
 try{
  await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  for(const prompt of ['calculate 2+3','write Python code to sort numbers']){
   f.inputs()[0].props.onChangeText(prompt);await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  }
  assert.deepEqual(sent,['write Python code to sort numbers']);
  assert.ok(f.events.some(x=>x[0]==='speak'&&x[1]==='5'));
  assert.ok(f.events.some(x=>x[0]==='speak'&&x[1]==='Working on it, sir.'));
  assert.ok(f.btn('Share code text'));assert.match(f.visibleText(),/not executed or tested/);
  assert.ok(!f.events.some(x=>x[0]==='share'));
  await f.btn('Share code text').onPress();assert.ok(f.events.some(x=>x[0]==='share'));
  f.btn('Refine this draft').onPress();await f.flush();f.inputs()[0].props.onChangeText('agent: refine this draft: sort descending');await f.flush();f.btn('Send to AIR').onPress();await f.flush();assert.deepEqual(contexts,[undefined,artifact]);assert.ok(f.events.some(x=>x[0]==='confirm'&&/sort.py/.test(x[2])));
  f.btn('Discard code draft').onPress();await f.flush();assert.equal(f.btn('Share code text'),undefined);
 }finally{f.close()}
 const denied=fixture({cached:session(),cloud:true,agent:false,agentHost:()=>assert.fail('unconsented agent')});
 try{await denied.flush();denied.nav('Session').onPress();await denied.flush();denied.btn('Type instead').onPress();await denied.flush();denied.inputs()[0].props.onChangeText('write Python code to sort numbers');await denied.flush();denied.btn('Send to AIR').onPress();await denied.flush();assert.ok(denied.events.some(x=>x[0]==='speak'&&/turn on online model answers/.test(x[1])))}finally{denied.close()}
});
test('actual AIR UI retrieves tasks without model and confirms exact task before save',async()=>{
 for(const confirm of [true,false]){
  const calls=[];const f=fixture({cached:session(),lifeRead:true,lifeWrite:true,confirm,taskRead:async()=>({tasks:[{title:'My task',due:'',status:'Planned'}],more:false}),taskCreate:async opts=>{calls.push(opts.title);assert.equal(opts.confirmed,true);return {title:opts.title}}});
  try{await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();for(const prompt of ['show my Life OS tasks','create Life OS task titled New task']){f.inputs()[0].props.onChangeText(prompt);await f.flush();f.btn('Send to AIR').onPress();await f.flush()}
   assert.ok(f.events.some(x=>x[0]==='confirm'&&/New task/.test(x[2])));
   assert.deepEqual(calls,confirm?['New task']:[]);
   assert.ok(f.events.some(x=>x[0]==='speak'&&/pending tasks/.test(x[1])));
  }finally{f.close()}
 }
});

test('Python execution requires the separate permission and per-draft exact review, never automatic',async()=>{
 const artifact={filename:'demo.py',language:'python',content:'print(42)'};
 for(const [enabled,confirm] of [[false,true],[true,false],[true,true]]){
  const calls=[];const f=fixture({cached:session(),cloud:true,agent:true,pythonExecution:enabled,confirm,agentHost:async()=>({reply:'Code',artifact}),executePython:async opts=>{calls.push(opts.artifact);assert.equal(opts.confirmed,true);return {status:'completed',stdout:'42\n',stderr:'',exitCode:0}}});
  try{
   await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();f.inputs()[0].props.onChangeText('write python code');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
   assert.equal(calls.length,0);
   assert.equal(!!f.btn('Review and run Python once'),enabled);
   if(enabled){await f.btn('Review and run Python once').onPress();await f.flush();assert.ok(f.events.some(x=>x[0]==='confirm'&&x[1]==='Run this exact Python draft?'&&x[2].includes(artifact.content)));assert.deepEqual(calls,confirm?[artifact]:[]);
    if(confirm)assert.match(f.visibleText(),/Python process exited successfully/);
   }
  }finally{f.close()}
 }
});

test('new signed-in account has three-step setup and saves completion per account',async()=>{
 const f=fixture();try{await f.flush();const [u,p]=f.inputs();u.props.onChangeText('owner');p.props.onChangeText('secret');await f.flush();await f.btn('Sign in to AIR').onPress();await f.flush();
 assert.ok(f.btn('Not now'));f.btn('Not now').onPress();await f.flush();await f.btn('Continue').onPress();await f.flush();assert.ok(f.btn('Continue without profile'));f.btn('Continue without profile').onPress();await f.flush();await f.btn('Finish setup').onPress();await f.flush();
 assert.equal(JSON.parse(f.saved.get(model.preferenceStorageKey(origin,'owner-1'))).setupComplete,true);
 }finally{f.close()}
});
