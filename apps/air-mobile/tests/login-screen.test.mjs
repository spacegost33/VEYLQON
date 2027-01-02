import * as commandMode from '../src/command-mode.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import * as contextMemory from '../../health-mobile/src/air-context.mjs';
import * as auth from '../src/auth-session.mjs';
import * as model from '../src/standalone-model.mjs';
import * as natural from '../src/air-natural.mjs';
import * as offlineModel from '../src/air-offline-model.mjs';
import * as agentTools from '../src/agent-tools.mjs';
import * as actionPlan from '../src/air-action-plan.mjs';
import * as planSchema from '../src/air-plan-schema.mjs';
import * as phoneControls from '../src/phone-controls.mjs';
import * as routing from '../src/air-auto-routing.mjs';
import * as privateMemory from '../src/air-memory.mjs';
import * as localContext from '../src/air-local-context.mjs';
import {researchRequest} from '../src/air-research.mjs';
import {notificationIntent} from '../src/air-notification-intent.mjs';
const req=createRequire(import.meta.url),babel=req('@babel/core');
const origin='https://veylqon.example';
const session=(verified=true)=>({origin,token:'A'.repeat(43),expires:new Date(Date.now()+60000).toISOString(),user:{id:'owner-1',email:'owner@example.test',emailRequired:true,emailVerified:verified}});

function fixture({cached=null,restored=cached,restoreError=null,offlineModelEnabled=false,offlineText=false,deviceOffline=false,autoPrepare=false,network=()=>null,modelStatus=async()=>({installed:true}),autoDownload=async()=>true,localAnswer=async()=>null,localWorkflow=async()=>null,signInResult=session(),rejectLogin=false,cloud=false,cloudContext=false,agent=false,pythonExecution=false,executePython=async()=>{throw Error("unexpected execution")},lifeRead=false,lifeWrite=false,health=false,confirm=true,agentHost=async()=>{throw Error("not configured")},modelDraft=async()=>{throw Error('not configured')},taskRead=async()=>{throw Error("unexpected task read")},taskCreate=async()=>{throw Error("unexpected task write")},phonePermissions={},phoneExecute=async()=>{throw Error('unexpected phone action')},phoneStatus=async()=>{throw Error('unexpected phone status')},researchLookup=async()=>{throw Error('unexpected public lookup')},releaseUpdate=null,ownerTest=false,ownerMode=null,host=async()=>{throw Error('not configured')}}={}){
 let cursor=0,dirty=true,effects=[],tree,appChange;const slots=[],events=[],saved=new Map(),nativeListeners=new Map();let handoff=null;
 if(cached){saved.set('veylqon-air-login-v1',JSON.stringify(cached));saved.set(model.preferenceStorageKey(origin,cached.user.id),JSON.stringify({setupComplete:true,cloud,cloudContext,agent,offlineModel:offlineModelEnabled,offlineText,deviceOffline,autoPrepare,pythonExecution,lifeRead,lifeWrite,health}))}
 const react={
  createElement(type,props,...children){return {type,props:{...(props||{}),children}}},
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{const next=typeof value==='function'?value(slots[i]):value;if(!Object.is(next,slots[i])){slots[i]=next;dirty=true}}]},
  useRef(initial){const i=cursor++;return slots[i]??(slots[i]={current:initial})},
  useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||!deps||deps.some((x,j)=>!Object.is(x,old.deps[j]))||deps.length!==old.deps.length)effects.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:fn()}})},
  useCallback(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((x,j)=>!Object.is(x,old.deps[j]))||deps.length!==old.deps.length)slots[i]={deps,fn};return slots[i].fn}
 };
 const bridge={setAuthenticatedAccount:async(key,expiry)=>{events.push(['auth',key]);if(key)assert.ok(expiry>Date.now());return true},diagnostics:async()=>({mode:'background',phase:'off',ownerTest,microphone:true,notifications:true}),preference:async()=> 'background',status:async()=> 'off',start:async(key)=>{events.push(['start',key]);return true},speakReply:async(_account,text)=>{events.push(['speak',text]);return true},stopReply:async()=>true,sleepConversation:async()=>true,holdVoiceTurn:async()=>true,completeVoiceTurn:async()=>true,consumeHandoff:async()=>{const value=handoff;handoff=null;return value},openHealthReviewForAccount:async(key,review)=>{events.push(['health',key,review]);return true}};
 const rn={Alert:{alert:(title,detail,buttons)=>{events.push(['confirm',title,detail]);buttons[(typeof confirm==='function'?confirm(title,detail):confirm)?1:0].onPress()}},Share:{share:async data=>events.push(['share',data])},AppState:{currentState:'active',addEventListener:(_event,fn)=>{appChange=fn;return {remove(){}}}},NativeModules:{AirWake:bridge,AirLocalModel:{networkStatus:async()=>network()},AirPhoneControls:{getPermissions:async()=>phonePermissions,execute:phoneExecute,getDeviceStatus:phoneStatus}},NativeEventEmitter:class{addListener(name,callback){nativeListeners.set(name,callback);return {remove(){if(nativeListeners.get(name)===callback)nativeListeners.delete(name)}}}},Linking:{getInitialURL:async()=>null,addEventListener:()=>({remove(){}})},StyleSheet:{create:x=>x},Platform:{Version:33}};
 for(const tag of ['View','Text','Pressable','TextInput','ScrollView','Modal','Switch'])rn[tag]=tag;
 const modules={react,'./src/password-input':{default:'TextInput',__esModule:true},'./src/command-mode.mjs':commandMode,'./src/air-auto-routing.mjs':routing,'./src/air-memory.mjs':privateMemory,'./src/air-notification-intent.mjs':{notificationIntent},'./src/air-notifications':{default:'AirNotifications',__esModule:true},'./src/air-offline-model.mjs':offlineModel,'./src/air-offline-runtime':{optionalLocalAnswer:localAnswer,optionalLocalWorkflow:localWorkflow,offlineModelStatus:modelStatus,downloadOfflineModel:autoDownload},'./src/air-offline-ui':{OfflineModelPanel:'OfflineModelPanel',OfflineTextPanel:'OfflineTextPanel'},'./src/air-local-context.mjs':localContext,'./src/air-research.mjs':{researchRequest,lookupPublicReference:researchLookup},'./src/air-natural.mjs':natural,'./src/air-action-plan.mjs':actionPlan,'./src/air-plan-schema.mjs':planSchema,'./src/air-plan-client.mjs':{requestWorkflowDraft:modelDraft},'./src/use-air-update':{useAirUpdate:()=>({installed:'1.33.3',update:releaseUpdate,status:'ready',refresh:()=>{}})},'react-native':rn,'react-native-safe-area-context':{SafeAreaProvider:'Provider',SafeAreaView:'Safe'},'expo-secure-store':{getItemAsync:async k=>saved.get(k),setItemAsync:async(k,v)=>saved.set(k,v),deleteItemAsync:async k=>saved.delete(k)},'expo/fetch':{fetch:async()=>{}},'../health-mobile/src/air-language.mjs':{airLanguages:{en:'en-IN'},detectAirLanguage:()=> 'en',localAirTime:()=>false,airTime:()=> 'Time from phone'},'../health-mobile/src/air-conversation.mjs':{localAirConversation:()=>null},'../health-mobile/src/air-stream.mjs':{streamAirAnswer:host},'../health-mobile/src/air-context.mjs':contextMemory,'./src/phone-controls.mjs':phoneControls,'./src/api':{origin,airSignIn:async()=>{if(rejectLogin)throw Error('Invalid login');return signInResult},airRestoreSession:async value=>{if(restoreError)throw restoreError;return value?restored:null},airDisconnect:async()=>true,airSendVerification:async()=>true,airVerifyCode:async()=>true},'./src/veylqon-message.mjs':{createVeylqonMessenger:()=>({}),isVeylqonMessageIntent:()=>false},'./src/Silk':{default:'Silk',__esModule:true},'./src/air-document-workspace':{default:'AirDocumentWorkspace',__esModule:true},'../health-mobile/src/owner-voice-settings':{default:'Owner',__esModule:true,setOwnerVoiceAccount:async()=>{},ownerVoiceModule:{cancelCapture:async()=>true,status:async account=>({account,available:ownerTest,enabled:ownerTest,commandMode:false,...(ownerMode||{})}),setCommandMode:async()=>({status:'saved'})}},'./src/standalone-model.mjs':model,'./src/auth-session.mjs':auth,'./src/agent-tools.mjs':agentTools,'./src/agent-client.mjs':{streamAirAgent:agentHost,agentAvailability:async()=>false,readPendingLifeTasks:taskRead,createReviewedLifeTask:taskCreate,executeReviewedPythonDraft:executePython}};
 const raw=fs.readFileSync(new URL('../App.js',import.meta.url),'utf8').replace('function AIR(){','export function AIR(){');
 const compiled=babel.transformSync(raw,{babelrc:false,configFile:false,plugins:[req.resolve('@babel/plugin-transform-react-jsx'),req.resolve('@babel/plugin-transform-modules-commonjs')]}).code,mod={exports:{}};
 new Function('require','module','exports','setTimeout','clearTimeout','setInterval','clearInterval',compiled)(name=>{if(!(name in modules))throw Error('Unexpected module '+name);return modules[name]},mod,mod.exports,()=>1,()=>{},()=>2,()=>{});
 function all(root,pred){if(!root||typeof root!=='object')return [];if(Array.isArray(root))return root.flatMap(x=>all(x,pred));return [...(pred(root)?[root]:[]),...all(root.props?.children,pred)]}
 async function flush(){for(let i=0;i<100;i++){await Promise.resolve();if(!dirty)continue;dirty=false;cursor=0;effects=[];tree=mod.exports.AIR();for(const effect of effects)effect()}}
 return {events,saved,flush,voiceCommand:(text,verifiedOwner,nonce='d1b32836-2b4f-8506-cfb0-2d5ce5e698ab')=>{handoff={transcript:text,verifiedOwner};nativeListeners.get('AirWakeCommandReady')?.(JSON.stringify({account:origin+'|owner-1',nonce}))},changeAppState:state=>{rn.AppState.currentState=state;appChange?.(state)},nav:label=>all(tree,e=>e.props?.accessibilityRole==='tab'&&e.props?.accessibilityLabel===label)[0]?.props,inputs:()=>all(tree,e=>e.type==='TextInput'),btn:label=>all(tree,e=>e.props?.label===label)[0]?.props,visibleText:()=>JSON.stringify(tree,(k,v)=>typeof v==='function'?undefined:v),notice:()=>all(tree,e=>typeof e.type==='function'&&e.type.name==='UpdateNotice').map(e=>e.props.release.update),close:()=>slots.forEach(s=>s?.cleanup?.())};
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
  assert.ok(f.events.some(x=>x[0]==='speak'&&x[1]==='Copy, sir. Stand by.'));
  assert.ok(f.btn('Share code text'));assert.match(f.visibleText(),/not executed or tested/);
  assert.ok(!f.events.some(x=>x[0]==='share'));
  await f.btn('Share code text').onPress();assert.ok(f.events.some(x=>x[0]==='share'));
  f.btn('Refine this draft').onPress();await f.flush();f.inputs()[0].props.onChangeText('agent: refine this draft: sort descending');await f.flush();f.btn('Send to AIR').onPress();await f.flush();assert.deepEqual(contexts,[undefined,artifact]);assert.ok(f.events.some(x=>x[0]==='confirm'&&/sort.py/.test(x[2])));
  f.btn('Discard code draft').onPress();await f.flush();assert.equal(f.btn('Share code text'),undefined);
 }finally{f.close()}
 const denied=fixture({cached:session(),cloud:true,agent:false,agentHost:()=>assert.fail('unconsented agent')});
 try{await denied.flush();denied.nav('Session').onPress();await denied.flush();denied.btn('Type instead').onPress();await denied.flush();denied.inputs()[0].props.onChangeText('write Python code to sort numbers');await denied.flush();denied.btn('Send to AIR').onPress();await denied.flush();assert.ok(denied.events.some(x=>x[0]==='speak'&&/turn on online model answers/i.test(x[1])))}finally{denied.close()}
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

test('actual AIR UI previews all workflow steps, checks scopes, executes exact reviewed sequence or zero on cancellation',async()=>{
 for(const [confirm,allowed] of [[true,true],[false,true],[true,false]]){
  const calls=[];
  const f=fixture({cached:session(),lifeWrite:true,confirm,phonePermissions:{launch:allowed},
   taskCreate:async opts=>{calls.push(['create',opts.title]);assert.equal(opts.confirmed,true);return {title:opts.title}},
   phoneExecute:async cmd=>{calls.push(['phone',cmd]);return 'Requested to open Bookvyn.'}});
  try{
   await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
   f.inputs()[0].props.onChangeText('Workflow: calculate 2+3 then create Life OS task titled "Study and revise" then open Shop');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
   assert.deepEqual(calls,confirm&&allowed?[['create','Study and revise'],['phone',{type:'launch',app:'veylqon shop',expectedAccount:origin+'|owner-1'}]]:[]);
   const preview=f.events.find(e=>e[0]==='confirm'&&e[1]==='Review 3 steps');
   if(allowed)assert.match(preview[2],/Study and revise[\s\S]+Bookvyn/);
   else assert.equal(preview,undefined);
   assert.match(f.visibleText(),confirm&&allowed?/handed-off/:allowed?/cancelled/:/blocked/);
  }finally{f.close()}
 }
});
test('actual AIR UI stops running workflow without executing a later step, even if pending operation returns',async()=>{
 let done;const pending=new Promise(resolve=>{done=resolve});
 const calls=[],f=fixture({cached:session(),lifeRead:true,lifeWrite:true,taskRead:()=>pending,taskCreate:async opts=>{calls.push(opts.title);return {title:opts.title}}});
 try{
  await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  f.inputs()[0].props.onChangeText('show my Life OS tasks then create Life OS task titled "Study"');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  assert.ok(f.btn('Stop workflow'));f.btn('Stop workflow').onPress();done({tasks:[],more:false});await f.flush();
  assert.deepEqual(calls,[]);assert.match(f.visibleText(),/stopped/);assert.match(f.visibleText(),/skipped/);
 }finally{f.close()}
});
test('actual AIR UI binds final Health handoff to the original account and review, not a raw workout action',async()=>{
 const f=fixture({cached:session(),health:true});
 try{
  await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  f.inputs()[0].props.onChangeText('calculate 2+3 then start tracking my walk');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  assert.deepEqual(f.events.filter(e=>e[0]==='health'),[['health',origin+'|owner-1','walk.start']]);
  assert.match(f.visibleText(),/Confirm any workout change in Health/);
 }finally{f.close()}
});
test('actual AIR UI clears a workflow on background transition and cannot execute remaining account writes',async()=>{
 let done;const pending=new Promise(resolve=>{done=resolve}),writes=[];
 const f=fixture({cached:session(),lifeRead:true,lifeWrite:true,taskRead:()=>pending,taskCreate:async opts=>{writes.push(opts.title);return {title:opts.title}}});
 try{
  await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  f.inputs()[0].props.onChangeText('show my Life OS tasks then create Life OS task titled "Private task"');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  assert.ok(f.btn('Stop workflow'));
  f.changeAppState('background');await f.flush();
  done({tasks:[],more:false});await f.flush();
  f.changeAppState('active');await f.flush();
  assert.deepEqual(writes,[]);assert.equal(f.btn('Stop workflow'),undefined);
  assert.match(f.visibleText(),/No further steps will run/);
  assert.doesNotMatch(f.visibleText(),/Private task/);
 }finally{f.close()}
});

test('actual AIR UI asks separate model-draft consent then exact model suggestion review; no actions without both',async()=>{
 for(const [draftApproval,executeApproval,enabled,allowed] of [[false,true,true,true],[true,false,true,true],[true,true,false,true],[true,true,true,false],[true,true,true,true]]){
  const drafts=[],actions=[],f=fixture({cached:session(),cloud:enabled,agent:enabled,lifeWrite:allowed,phonePermissions:{launch:true},
   confirm:title=>title==='Draft a workflow online?'?draftApproval:executeApproval,
   modelDraft:async opts=>{drafts.push(opts);assert.equal(opts.confirmed,true);assert.equal(opts.text,'Plan a workflow to revise');assert.equal(opts.history,undefined);return {kind:'draft',steps:[{kind:'task-create',title:'Revision'},{kind:'launch',app:'veylqon learn'}]}},
   taskCreate:async opts=>{actions.push(opts.title);return {title:opts.title}},
   phoneExecute:async cmd=>{actions.push(cmd.app);return 'Requested to open MentorSlate.'}});
  try{
   await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
   f.inputs()[0].props.onChangeText('Plan a workflow to revise');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
   assert.equal(drafts.length,enabled&&draftApproval?1:0);
   assert.deepEqual(actions,enabled&&draftApproval&&executeApproval&&allowed?['Revision','veylqon learn']:[]);
   const previews=f.events.filter(e=>e[0]==='confirm');
   if(enabled)assert.equal(previews[0][1],'Draft a workflow online?');
   if(enabled&&draftApproval&&allowed){assert.equal(previews[1][1],'Review model suggestion · 2 steps');assert.match(previews[1][2],/Revision[\s\S]+MentorSlate/)}
   else assert.equal(previews.some(p=>p[1].includes('Review model suggestion')),false);
  }finally{f.close()}
 }
});
test('actual AIR UI revalidates malicious draft data and clarification cannot become an action',async()=>{
 for(const suggestion of [{kind:'draft',steps:[{kind:'shell',command:'ls'}]},{kind:'draft',steps:[{kind:'launch',app:'veylqon shop'},{kind:'timer',seconds:10}]},{kind:'clarify',question:'What timer duration would you like?'}]){
  const f=fixture({cached:session(),cloud:true,agent:true,phonePermissions:{launch:true,alarm:true},modelDraft:async()=>suggestion,phoneExecute:async()=>assert.fail('unexpected action')});
  try{
   await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
   f.inputs()[0].props.onChangeText('Plan a workflow to focus');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
   assert.equal(f.events.filter(e=>e[0]==='confirm').length,1);
   assert.match(f.visibleText(),suggestion.kind==='clarify'?/Workflow needs clarification/:/not a safe supported workflow/);
  }finally{f.close()}
 }
});
test('actual AIR UI stops pending model suggestions and will not display a late plan or execute it',async()=>{
 let finish;const pending=new Promise(resolve=>{finish=resolve});
 const f=fixture({cached:session(),cloud:true,agent:true,phonePermissions:{launch:true},modelDraft:()=>pending,phoneExecute:async()=>assert.fail('unexpected action')});
 try{
  await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  f.inputs()[0].props.onChangeText('Plan a workflow to focus');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  assert.ok(f.btn('Stop answer'));f.btn('Stop answer').onPress();
  finish({kind:'draft',steps:[{kind:'launch',app:'veylqon learn'}]});await f.flush();
  assert.equal(f.events.filter(e=>e[0]==='confirm').length,1);
  assert.doesNotMatch(f.visibleText(),/Review model suggestion/);
  assert.match(f.visibleText(),/Workflow draft cancelled/);
 }finally{f.close()}
});

test('actual AIR UI follows up on a local numeric result without sending private device state to a model',async()=>{
 const statusCalls=[];
 const f=fixture({cached:session(),cloud:true,phonePermissions:{deviceStatus:true},phoneStatus:async(a,k)=>{statusCalls.push([a,k]);return {percent:72,status:'charging'}},host:()=>assert.fail('local request was sent to model')});
 try{
  await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  for(const input of ['calculate 12*7','double that','check my battery','multiply that by two']){
   f.inputs()[0].props.onChangeText(input);await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  }
  assert.deepEqual(statusCalls,[[origin+'|owner-1','battery']]);
  const spoken=f.events.filter(e=>e[0]==='speak').map(e=>e[1]);
  assert.ok(spoken.includes('84'));assert.ok(spoken.includes('168'));
  assert.ok(spoken.includes('Battery is at 72 percent, charging.'));
  assert.match(spoken.at(-1),/calculation first/);
 }finally{f.close()}
});
test('actual AIR UI public source query is separately approved; results shown with no model or action invocation',async()=>{
 for(const confirm of [true,false]){
  const calls=[];
  const f=fixture({cached:session(),cloud:false,confirm,researchLookup:async opts=>{
   calls.push(opts);return {source:'Wikipedia',limited:true,results:[{title:'Water cycle',summary:'A public excerpt.',url:'https://en.wikipedia.org/wiki/Water_cycle'}]};
  },host:()=>assert.fail('unexpected model')});
  try{
   await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
   f.inputs()[0].props.onChangeText('research Water cycle');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
   assert.ok(f.events.some(e=>e[0]==='confirm'&&e[1]==='Look up this public topic?'&&e[2].includes('Water cycle')));
   assert.equal(calls.length,confirm?1:0);
   if(confirm){assert.equal(calls[0].query,'Water cycle');assert.equal(calls[0].confirmed,true);assert.match(f.visibleText(),/Wikipedia excerpts/);assert.match(f.visibleText(),/A public excerpt./);f.btn('Clear public references').onPress();await f.flush();assert.doesNotMatch(f.visibleText(),/A public excerpt./)}
   else assert.doesNotMatch(f.visibleText(),/A public excerpt./);
  }finally{f.close()}
 }
});
test('actual AIR UI dispatches named-song search without asking the online model',async()=>{
 const calls=[],f=fixture({cached:session(),cloud:true,agent:true,phonePermissions:{media:true},phoneExecute:async cmd=>{calls.push(cmd);return 'Requested music search.'},modelDraft:()=>assert.fail('unexpected model draft'),host:()=>assert.fail('unexpected model answer')});
 try{
  await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  f.inputs()[0].props.onChangeText('open Spotify and play song Example Title');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  assert.deepEqual(calls,[{type:'musicSearch',query:'Example Title',player:'spotify',expectedAccount:origin+'|owner-1'}]);
 }finally{f.close()}
});
test('actual AIR UI resolves AM/PM follow-up once and drops it on intervening turn',async()=>{
 const calls=[],f=fixture({cached:session(),phonePermissions:{alarm:true},phoneExecute:async cmd=>{calls.push(cmd);return 'Requested a Clock alarm.'}});
 try{
  await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  for(const input of ['set alarm for 6','PM','PM','alarm for 8','hello','AM']){
   f.inputs()[0].props.onChangeText(input);await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  }
  assert.deepEqual(calls,[{type:'alarm',hour:18,minute:0,expectedAccount:origin+'|owner-1'}]);
 }finally{f.close()}
});
test('actual AIR UI offers reviewed model actions for unhandled natural request; no action without both approvals',async()=>{
 for(const [draftApproval,actionApproval] of [[false,true],[true,false],[true,true]]){
  const drafts=[],calls=[],f=fixture({cached:session(),cloud:true,agent:true,phonePermissions:{alarm:true},
   confirm:title=>title==='Draft a workflow online?'?draftApproval:actionApproval,
   modelDraft:async opts=>{drafts.push(opts.text);return {kind:'draft',steps:[{kind:'alarm',hour:6,minute:30}]}},phoneExecute:async cmd=>{calls.push(cmd);return 'Requested a Clock alarm.'}});
  try{
   await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
   f.inputs()[0].props.onChangeText('Could you set up an alarm for half past six in the morning');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
   assert.deepEqual(drafts,draftApproval?['plan a workflow to Could you set up an alarm for half past six in the morning']:[]);
   assert.equal(calls.length,draftApproval&&actionApproval?1:0);
  }finally{f.close()}
 }
});

test('standard AIR routes notification reply intent locally and never uploads the draft',async()=>{
 const f=fixture({cached:session(),cloud:true,agent:true,agentHost:()=>assert.fail('private reply reached agent'),host:()=>assert.fail('private reply reached model'),modelDraft:()=>assert.fail('private reply reached planner')});
 try{
  await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  f.inputs()[0].props.onChangeText('reply to WhatsApp saying A private draft');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  assert.ok(f.events.some(e=>e[0]==='speak'&&/not included in this standard AIR build/.test(e[1])));
  assert.doesNotMatch(f.visibleText(),/A private draft/);
 }finally{f.close()}
});

test('actual AIR UI falls back locally on cloud failure and keeps local model history separate',async()=>{
 const calls=[],local=[],f=fixture({cached:session(),cloud:true,offlineModelEnabled:true,host:async opts=>{calls.push(opts.text);throw Error('AIR service unavailable');},localAnswer:async (q,opts)=>{local.push([q,opts.history]);return q==='What is a tree?'?'A woody plant.':'Trees have leaves.';}});
 try{await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  for(const q of ['What is a tree?','And its leaves?']){f.inputs()[0].props.onChangeText(q);await f.flush();f.btn('Send to AIR').onPress();await f.flush();}
  assert.deepEqual(calls,['What is a tree?']);assert.deepEqual(local,[['What is a tree?',[]],['And its leaves?',[{request:'What is a tree?',reply:'A woody plant.'}]]]);assert.match(f.visibleText(),/On-device answer/);
 }finally{f.close()}
});
test('actual AIR UI does not call hosted model for direct offline phone controls',async()=>{
 const calls=[],f=fixture({cached:session(),cloud:true,offlineModelEnabled:true,phonePermissions:{alarm:true},phoneExecute:async cmd=>{calls.push(cmd);return 'Requested timer.';},host:()=>assert.fail('unexpected online model'),localAnswer:()=>assert.fail('unexpected local model')});
 try{await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();f.inputs()[0].props.onChangeText('set timer for five minutes');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  assert.equal(calls.length,1);assert.equal(calls[0].seconds,300);
 }finally{f.close()}
});
test('cold offline text mode needs prior opt-in and never arms an account or voice gate',async()=>{
 for(const [enabled,transport,shown] of [[true,true,true],[true,false,false],[false,true,false]]){
  const f=fixture({cached:session(),offlineText:enabled,restoreError:Object.assign(Error('Network unavailable'),{transportUnavailable:transport})});
  try{await f.flush();assert.equal(f.visibleText().includes('OfflineTextPanel'),shown);assert.deepEqual(f.events,[['auth','']]);assert.ok(!f.events.some(e=>e[0]==='start'));}
  finally{f.close()}
 }
});

test('actual AIR UI saves, recalls and deletes private notes only after exact review',async()=>{
 const f=fixture({cached:session(),cloud:true,host:()=>assert.fail('private note reached model')});
 try{
  await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  for(const text of ['remember trip as bring my ticket','recall trip','show my saved notes','forget trip','recall trip']){
   f.inputs()[0].props.onChangeText(text);await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  }
  const events=f.events.filter(e=>e[0]==='speak').map(e=>e[1]);
  assert.ok(events.includes('Saved that note locally, sir.'));
  assert.ok(events.includes('bring my ticket'));
  assert.ok(events.some(x=>x.includes('Saved notes: trip')));
  assert.ok(events.includes('Deleted that note, sir.'));
  assert.equal(events.at(-1),'No note saved with that name.');
  assert.equal(f.events.filter(e=>e[0]==='confirm'&&/local note/.test(e[1])).length,2);
  const key=privateMemory.noteStorageKey(model.preferenceStorageKey(origin,'owner-1'));
  assert.deepEqual(JSON.parse(f.saved.get(key)),[]);
 }finally{f.close()}
});
test('actual AIR UI requires media-volume consent and does not send local device actions to model',async()=>{
 for(const enabled of [true,false]){
  const calls=[];
  const f=fixture({cached:session(),cloud:true,phonePermissions:{volume:enabled},phoneExecute:async c=>{calls.push(c);return 'Media volume confirmed at 40 percent.'},host:()=>assert.fail('device command sent to model')});
  try{
   await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
   f.inputs()[0].props.onChangeText('set media volume to forty percent');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
   assert.equal(calls.length,enabled?1:0);
   if(enabled){assert.deepEqual(calls[0],{type:'volume',percent:40,expectedAccount:origin+'|owner-1'});assert.match(f.visibleText(),/Media volume confirmed at 40 percent/)}
   else assert.match(f.visibleText(),/Enable volume permission/);
  }finally{f.close()}
 }
});

test('actual AIR UI drafts a local workflow offline, then verifies a separate execution approval',async()=>{
 for(const executeApproved of [false,true]){
  const localCalls=[],deviceCalls=[];
  const f=fixture({cached:session(),cloud:false,offlineModelEnabled:true,phonePermissions:{volume:true},confirm:(title)=>!title.startsWith('Review model suggestion')||executeApproved,
   localWorkflow:async(goal,opts)=>{localCalls.push([goal,opts.language]);return {kind:'draft',steps:[{kind:'volume',percent:30}]};},
   phoneExecute:async c=>{deviceCalls.push(c);return 'Media volume confirmed at 30 percent.'},
   host:()=>assert.fail('local workflow reached online model'),modelDraft:()=>assert.fail('local workflow called online draft')});
  try{
   await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
   f.inputs()[0].props.onChangeText('plan a workflow to adjust media volume to 30 percent');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
   assert.deepEqual(localCalls,[['adjust media volume to 30 percent','en']]);
   assert.ok(f.events.some(e=>e[0]==='confirm'&&e[1]==='Draft a workflow on this device?'));
   assert.ok(f.events.some(e=>e[0]==='confirm'&&e[1].startsWith('Review model suggestion')));
   assert.equal(deviceCalls.length,executeApproved?1:0);
   if(executeApproved)assert.deepEqual(deviceCalls[0],{type:'volume',percent:30,expectedAccount:origin+'|owner-1'});
  }finally{f.close()}
 }
});

test('cold offline recently verified device-only lease supports permitted local commands with no cloud bearer',async()=>{
 // Previously verified active account, separately opted into a bounded device-only lease.
 const calls=[],f=fixture({cached:{...session(),verifiedAt:Date.now()-1000},deviceOffline:true,offlineText:true,offlineModelEnabled:true,cloud:true,agent:true,network:()=>({internet:false,wifi:false,unmetered:false}),phonePermissions:{alarm:true},phoneExecute:async c=>{calls.push(c);return 'Requested a Clock timer for 60 seconds.'},localAnswer:async()=> 'A local answer.',host:()=>assert.fail('offline cloud request')});
 try{
  await f.flush();assert.match(f.visibleText(),/Device-only AIR/);
  assert.ok(f.events.some(e=>e[0]==='auth'&&e[1]===origin+'|owner-1'));
  f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  f.inputs()[0].props.onChangeText('set a timer for one minute');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  assert.equal(calls.length,1);assert.equal(calls[0].seconds,60);
  f.inputs()[0].props.onChangeText('explain what a tree is');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  assert.match(f.visibleText(),/A local answer/);
 }finally{f.close()}
});
test('verified app switches from cloud to local immediately after connection is lost',async()=>{
 let internet=true;const cloudCalls=[],localCalls=[];
 const f=fixture({cached:session(),cloud:true,offlineModelEnabled:true,network:()=>({internet,wifi:internet,unmetered:internet}),host:async o=>{cloudCalls.push(o.text);o.onDelta('Cloud answer.','Cloud answer.');return {reply:'Cloud answer.',language:'en'}},localAnswer:async q=>{localCalls.push(q);return 'Local answer.';}});
 try{
  await f.flush();f.nav('Session').onPress();await f.flush();f.btn('Type instead').onPress();await f.flush();
  f.inputs()[0].props.onChangeText('explain stars');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  internet=false;
  f.inputs()[0].props.onChangeText('explain rain');await f.flush();f.btn('Send to AIR').onPress();await f.flush();
  assert.deepEqual(cloudCalls,['explain stars']);assert.deepEqual(localCalls,['explain rain']);
 }finally{f.close()}
});
test('automatic model setup runs only with stored opt-in and unmetered Wi-Fi',async()=>{
 for(const wifi of [true,false]){
  const calls=[],f=fixture({cached:session(),autoPrepare:true,offlineModelEnabled:true,network:()=>({internet:true,wifi,unmetered:wifi}),modelStatus:async()=>({installed:false,busy:false}),autoDownload:async opts=>{calls.push(opts);return true}});
  try{await f.flush();assert.equal(calls.length,wifi?1:0);if(wifi){assert.equal(calls[0].confirmed,true);assert.equal(calls[0].wifiOnly,true)}}finally{f.close()}
 }
});


test('actual signed-in AIR dispatches spoken Android actions only for a native-matched turn in active Command Mode',async()=>{
 for(const [ownerTest,profile,verified,allowed] of [
  [false,null,false,false],
  [true,{available:true,enabled:true,packReady:true,status:'enrolled',commandMode:false},true,false],
  [true,{available:true,enabled:true,packReady:true,status:'enrolled',commandMode:true},false,false],
  [true,{available:true,enabled:true,packReady:true,status:'enrolled',commandMode:true},true,true]
 ]){
  const calls=[];
  const f=fixture({cached:session(),ownerTest,ownerMode:profile,phonePermissions:{alarm:true},phoneExecute:async c=>{calls.push(c);return 'Requested a Clock timer for 60 seconds.'}});
  try{
   await f.flush();
   f.voiceCommand('set a timer for one minute',verified);
   await f.flush();
   assert.equal(calls.length,allowed?1:0,JSON.stringify({ownerTest,profile,verified,allowed}));
   if(allowed)assert.equal(calls[0].seconds,60);
  }finally{f.close()}
 }
});
