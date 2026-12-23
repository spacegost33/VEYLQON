import React,{useCallback,useEffect,useRef,useState} from 'react';
import {AppState,Alert,Linking,Modal,NativeModules,NativeEventEmitter,PermissionsAndroid,Platform,Pressable,ScrollView,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import {fetch as streamingFetch} from 'expo/fetch';
import {detectAirLanguage,localAirTime,airTime,airLanguages} from '../health-mobile/src/air-language.mjs';
import {localAirConversation} from '../health-mobile/src/air-conversation.mjs';
import {streamAirAnswer} from '../health-mobile/src/air-stream.mjs';
import {rememberAirAnswer} from '../health-mobile/src/air-context.mjs';
import {parsePhoneCommand,phoneCommandPreview,executePhoneCommand} from './src/phone-controls.mjs';
import {airSignIn,airDisconnect,airRestoreSession,airSendVerification,airVerifyCode,origin} from './src/api';
import {activeAccount,validSession} from './src/auth-session.mjs';
import {useAirUpdate} from './src/use-air-update';
import {createVeylqonMessenger,isVeylqonMessageIntent,parseVeylqonMessage} from './src/veylqon-message.mjs';
import Silk from './src/Silk';
import OwnerVoiceSettings,{setOwnerVoiceAccount,ownerVoiceModule} from '../health-mobile/src/owner-voice-settings';
import {preferenceStorageKey,nonceFromUrl,validNonce,healthReview,spokenText} from './src/standalone-model.mjs';

const bridge=NativeModules.AirWake;
const phone=NativeModules.AirPhoneControls;
const assistantRole=NativeModules.AirAssistantRole;
const defaultLocal=()=>({language:'en',health:false,cloud:false,cloudContext:false,veylqonMessageUser:false});
const inboxMessenger=createVeylqonMessenger({origin,fetcher:streamingFetch});
const KEY='veylqon-air-local-v1';
const LOGIN='veylqon-air-login-v1';
const scopes=[['alarm','Alarms and timers','Create alarms and timers on your phone.'],['launch','Open named apps','Open explicitly requested supported apps.'],['media','Music controls','Play, pause or skip media.'],['message','Message drafts','Review exact recipient and text; AIR only opens a composer. You send it.']];
const styles=StyleSheet.create({root:{flex:1,backgroundColor:'#202922'},body:{padding:18,gap:14},title:{color:'#eef1e8',fontSize:24,fontWeight:'700'},muted:{color:'#c2cfc0',fontSize:13,lineHeight:19},text:{color:'#e6ece2',fontSize:16,lineHeight:22},panel:{backgroundColor:'#303b33',padding:15,borderRadius:22,gap:10,borderColor:'#617565',borderWidth:1},button:{borderRadius:14,padding:13,minHeight:44,justifyContent:'center',backgroundColor:'#526a58'},buttonLabel:{color:'#fff',fontSize:15,fontWeight:'700',textAlign:'center'},row:{flexDirection:'row',gap:12,alignItems:'center',justifyContent:'space-between'},input:{minHeight:44,backgroundColor:'#263129',padding:12,borderRadius:14,borderWidth:1,borderColor:'#718477',color:'#fff',fontSize:16},warning:{color:'#f5d9b5',fontSize:14,lineHeight:20}});
const Button=({label,onPress,disabled=false})=><Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button,disabled&&{opacity:.55}]}><Text style={styles.buttonLabel}>{label}</Text></Pressable>;
function UpdateNotice({release,fail,disabled=false}){
 if(!release.update)return null;
 return <View style={styles.panel}>
  <Text style={styles.text}>AIR update available · {release.update.version}</Text>
  <Text style={styles.muted}>Installed {release.installed} · {(release.update.size/1048576).toFixed(1)} MB. Install the signed public APK over your existing app; do not uninstall it.</Text>
  <Button label="Download AIR update" disabled={disabled} onPress={()=>Linking.openURL(release.update.url).catch(fail)}/>
 </View>;
}
const ask=(title,text)=>new Promise(resolve=>Alert.alert(title,text,[{text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:'Continue',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));
const confirmInboxMessage=draft=>new Promise(resolve=>Alert.alert('Send VEYLQON message?',
 'To: '+draft.recipient.name+' (@'+draft.recipient.username+')\n\nMessage:\n'+draft.body+'\n\nThis sends one direct message through the VEYLQON Health inbox.',
 [{text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:'Send message',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));
const loadSecure=async(key,fallback)=>{try{const raw=await SecureStore.getItemAsync(key);return raw?JSON.parse(raw):fallback}catch{return fallback}};
const saveSecure=(key,value)=>SecureStore.setItemAsync(key,JSON.stringify(value));

function AIR(){
 const release=useAirUpdate();
 const [diag,setDiag]=useState({}),[prefs,setPrefs]=useState({}),[mode,setMode]=useState('off'),[settings,setSettings]=useState(false);
 const [local,setLocal]=useState(defaultLocal),[login,setLogin]=useState(null),[loaded,setLoaded]=useState(false),[error,setError]=useState('');
 const account=loaded?activeAccount(origin,login):'', ownerAccount=account;
 const localKey=account?preferenceStorageKey(origin,login.user.id):'';
 const [busy,setBusy]=useState(false),[speaking,setSpeaking]=useState(false),[draft,setDraft]=useState(''),[answer,setAnswer]=useState(''),[heard,setHeard]=useState('');
 const [assistantStatus,setAssistantStatus]=useState({});
 const [voices,setVoices]=useState([]),[username,setUsername]=useState(''),[password,setPassword]=useState('');
 const [authBusy,setAuthBusy]=useState(false),[code,setCode]=useState(''),[authNotice,setAuthNotice]=useState('');
 const authLock=useRef(false),cachedSession=useRef(null);
 const modelHistory=useRef([]),modelVoiceConversation=useRef(false),lastPhase=useRef('off');
 const mounted=useRef(true),busyRef=useRef(false),context=useRef(null),seen=useRef(new Set()),abort=useRef(null);
 context.current={local,login,loaded,account,localKey};
 useEffect(()=>{if(loaded)setOwnerVoiceAccount(ownerAccount).catch(()=>{});return()=>{if(ownerAccount)ownerVoiceModule?.cancelCapture(ownerAccount).catch(()=>{});}},[ownerAccount,loaded]);
 const fail=e=>{if(mounted.current)setError(e?.message||String(e||'AIR could not complete the request'))};
 const refresh=useCallback(async()=>{
  if(!mounted.current||!bridge||!account||context.current.account!==account)return;
  try{const d=await bridge.diagnostics(account);if(mounted.current&&context.current.account===account){setDiag(d);setMode(d.mode||'off');if(modelVoiceConversation.current&&lastPhase.current!==d.phase&&(d.phase==='wake'||d.phase==='off'))modelHistory.current=[];lastPhase.current=d.phase||'off'}}catch(e){fail(e)}
  try{const p=await phone?.getPermissions();if(mounted.current&&p)setPrefs(p)}catch{}
  try{if(assistantRole){const v=await assistantRole.getStatus();if(mounted.current)setAssistantStatus(v)}}catch{}
 },[account]);
 const arm=useCallback(async()=>{
  if(!bridge||!account||AppState.currentState!=='active'||!context.current?.loaded||context.current.account!==account||busyRef.current)return;
  try{const m=await bridge.preference(account);const d=await bridge.diagnostics(account);if(m==='off')return;
   if(!d.microphone||!d.notifications){await refresh();return}
   const state=await bridge.status();
   if(context.current.account!==account||!context.current.loaded)return;
   if(state==='off'){await bridge.start(account,m);return}
   // A suspended phase can contain an issued nonce. Resume only after consuming it.
  }catch(e){if(e?.code!=='BUSY')fail(e)}
 },[refresh,account]);
 async function setLocalField(k,v){
  const next={...context.current.local,[k]:v};
  if((k==='cloud'||k==='cloudContext')&&!v){modelHistory.current=[];abort.current?.abort();bridge?.stopReply().catch(()=>{});bridge?.sleepConversation(account).catch(()=>{})}
  // Revocation takes effect before storage. Failed enable stays disabled.
  if(v===false){context.current.local=next;if(mounted.current)setLocal(next)}
  const key=context.current.localKey;if(!key)throw Error('Invalid account preferences');await saveSecure(key,next);if(context.current.localKey===key){context.current.local=next;if(mounted.current)setLocal(next);}
 }
 async function wakeMode(next){
  setError('');
  if(!bridge){fail('Native AIR wake engine missing');return}
  try{
   if(next!=='off'){
    if(!await ask('Enable AIR microphone?',next==='background'?'AIR continuously checks for your selected wake phrase locally while active in the background. The microphone service shows an ongoing notification. Once awakened, AIR listens for follow-up questions for up to 90 seconds or six turns. Say “go to sleep” or remain silent to end the conversation. Your conversations are not stored.':'AIR checks for wake phrases only when AIR is visible. After wake it listens for up to six questions or 90 seconds; say “go to sleep” or remain silent to end the conversation.'))return;
    if(await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)!==PermissionsAndroid.RESULTS.GRANTED)throw Error('Microphone permission was not granted.');
    if(Platform.Version>=33&&await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)!==PermissionsAndroid.RESULTS.GRANTED)throw Error('Allow notifications for the visible microphone service.');
   }
   await bridge.setPreference(account,next);
   if(next==='off'){modelHistory.current=[];abort.current?.abort();await bridge.stopReply();await bridge.stop()}
   await refresh();
   if(next!=='off')await arm();
  }catch(e){fail(e)}
 }
 async function overlay(){
  try{
   if(diag.overlay){await bridge.setOverlayPreference(account,false)}
   else if(!diag.overlayGranted){await bridge.openOverlaySettings();setError('Enable Display over other apps for VEYLQON AIR, then return and tap Enable Floating AIR.')}
   else await bridge.setOverlayPreference(account,true);
   await refresh();
  }catch(e){fail(e)}
 }
 async function policy(k,v){
  if(k==='onlineSpeech'&&v&&!await ask('Android speech service','Your speech will be handled by the Android recognizer, which may send audio to its provider. Offline recognition remains the first choice. Enable this fallback?'))return;
  if(k==='bareWake'&&v&&!await ask('Enable “AIR” and “wake up” alone?','These short phrases can trigger in ordinary conversation or words sounding like AIR. They only wake listening, never execute a command. Wait for AIR to acknowledge before speaking. You can disable them here.'))return;
  try{await bridge.setRecognitionPolicy(account,k==='onlineSpeech'?v:!!diag.onlineSpeech,k==='bareWake'?v:!!diag.bareWake,k==='voice'?v:diag.voice||'');await refresh()}catch(e){fail(e)}
 }
 async function sensitivity(v){
  if(v&&!await ask('Enhanced wake sensitivity','This may help short wake phrases but may also wake from ordinary speech. It does not verify the speaker. Enable experimentally?'))return;
  try{if(!await bridge.setSensitiveWake(account,v))throw Error('Wake sensitivity could not be changed.');await refresh()}catch(e){fail(e)}
 }
 async function chooseLanguage(language){
  try{await bridge.setSpeechLanguage(account,language);await setLocalField('language',language);setVoices(await bridge.offlineVoices(airLanguages[language]||'en-IN'))}catch(e){fail(e)}
 }
 async function speech(text,language='en'){
  if(!text||AppState.currentState!=='active'||!bridge)return false;
  setSpeaking(true);
  try{return await bridge.speakReply(account,spokenText(text),airLanguages[language]||'en-IN')}finally{if(mounted.current)setSpeaking(false)}
 }
 async function run(raw,voiceTurn=false){
  if(!raw||!account||context.current.account!==account||!context.current.loaded||busyRef.current||!mounted.current||AppState.currentState!=='active')return;
  if(!voiceTurn){
   const build=await bridge?.diagnostics(account).catch(()=>null);
   if(!build||build.ownerTest!==false){setError("OwnerTest accepts only verified spoken commands. Enroll your voice in settings.");return}
  }
  modelVoiceConversation.current=voiceTurn;
  const fullRaw=raw.trim();
  const inboxIntent=isVeylqonMessageIntent(fullRaw);
  raw=fullRaw.slice(0,1200);
  busyRef.current=true;setBusy(true);setHeard(inboxIntent?'VEYLQON inbox message (private draft)':raw);setAnswer('');setError('');
  const controller=new AbortController();abort.current=controller;
  let didSuspend=false;
  let keepListening=voiceTurn;
  const live=()=>mounted.current&&context.current.account===account&&context.current.loaded&&!controller.signal.aborted&&AppState.currentState==='active';
  let replyLanguage=detectAirLanguage(raw,context.current.local.language==='en'?'auto':context.current.local.language);
  async function reply(text){if(live()){setAnswer(text);await speech(text,replyLanguage)}}
  try{
   if(await bridge?.status()!=='off'){
    didSuspend=voiceTurn?await bridge.holdVoiceTurn(account):await bridge.suspendWake(account);if(!didSuspend)throw Error('Wake microphone could not pause safely. Try again.');
   }
   if(!live())return;
   // Own-account inbox messaging is a separate explicit command, never a model
   // fallback. Do not retain the draft in conversation history or share it with AI.
   if(inboxIntent){
    keepListening=false;modelHistory.current=[];
    const command=parseVeylqonMessage(fullRaw);
    if(!command){await reply('Sir, say “send VEYLQON message to @username saying” followed by the exact message.');return}
    const currentSession=context.current.login;
    const allowed=!!currentSession?.user?.id&&context.current.local.veylqonMessageUser===currentSession.user.id;
    if(!currentSession?.token||!allowed){await reply('Sir, connect your VEYLQON account and enable the separate inbox messaging permission in settings.');return}
    try{
     const prepared=await inboxMessenger.prepare({command,session:currentSession,allowed,signal:controller.signal});
     if(!live())return;
     if(prepared.status!=='ready'){
      // Display candidates only, not a guessed recipient. Ask the user to name
      // the exact unique @username in a fresh command.
      const choices=prepared.options.map(p=>p.name+' (@'+p.username+')').join('\n');
      setAnswer('Recipient not uniquely verified. Use their exact @username and say the message again.'+(choices?'\n\nPossible matches:\n'+choices:''));
      await speech('Sir, I could not uniquely verify the recipient. Please use their exact username.',replyLanguage);
      return;
     }
     if(!await confirmInboxMessage(prepared.draft)||!live()){if(live())await reply('Cancelled, sir.');return}
     const latest=context.current.login;
     const latestAllowed=!!latest?.user?.id&&context.current.local.veylqonMessageUser===latest.user.id;
     setAnswer('Sending this message once…');
     const result=await inboxMessenger.send({draft:prepared.draft,session:latest,allowed:latestAllowed,confirmed:true,signal:controller.signal});
     if(mounted.current)setAnswer('VEYLQON message sent to @'+result.recipient+'.');
     if(live())await speech('Message sent, sir.',replyLanguage);
    }catch(e){
     // The server can commit a message even if the phone times out. Never retry;
     // surface the uncertainty even if the user stopped the current voice turn.
     if(mounted.current)setAnswer(e.deliveryUncertain?e.message:'No message sent. '+(e?.message||'Check your VEYLQON Health inbox permissions.'));
     if(live())await speech(e.deliveryUncertain?e.message:'I could not send that message, sir. Check the status on screen.',replyLanguage);
    }
    return;
   }
   const namedHealth=healthReview(raw);
   if(namedHealth){
    keepListening=false;
    if(!context.current.local.health){await reply('Sir, allow the Health connection in permissions first.');return}
    if(namedHealth.review&&!await ask('Health review',namedHealth.label+'? Health will still ask you to review the requested action.')){await reply('Cancelled, sir.');return}
    if(live()&&context.current.local.health){await bridge.openHealthReview(namedHealth.review);if(live())setAnswer('Opening VEYLQON Health for review.')}
    return;
   }
   const command=parsePhoneCommand(raw);
   if(command){
    let action=command;
    // Phone controls module validates all permissions, inputs and destination.
    // Message actions never send directly; confirmation precedes composer launch.
    if(command.type==='message'){
      keepListening=false;
      if(!command.number){
        if(!(await phone.getPermissions()).message)throw Error('Enable message draft permission first.');
        const selected=await phone.pickRecipient();
        if(!selected?.number){await reply('No recipient selected, sir.');return}
        action={...command,recipient:selected.name||command.recipient,number:selected.number};
      }
      const preview=phoneCommandPreview(action);
      if(!await ask(preview.title,preview.detail)) {await reply('Cancelled, sir.');return}
      if(!live())return;
      await reply(String(await executePhoneCommand(phone,action,{confirmed:true})));
    }else await reply(String(await executePhoneCommand(phone,action,{confirmed:false})));
    return;
   }
   if(localAirTime(raw)){await reply(airTime(replyLanguage));return}
   const localAnswer=localAirConversation(raw,replyLanguage);
   if(localAnswer?.reply){
    if(/^(?:(?:hello|hi|hey|wake up)(?: air)?|air(?: wake up)?)[.!]?$/i.test(raw)&&replyLanguage==='en')await reply("Hello, sir. How can I help?");
    else await reply(localAnswer.reply);
    return;
   }
   const session=context.current.login;
   // Model output is answer text only, never parsed back into a phone command.
   if(!context.current.local.cloud||!session?.token){await reply('Sir, I can help with local commands. Connect your VEYLQON account and enable text-only model answers for general questions.');return}
   let output='',spoken=false,queue=Promise.resolve();
   setAnswer('Thinking, sir…');
   const cue=({en:'Let me think, sir.',kn:'ಒಂದು ಕ್ಷಣ, ಸರ್.',hi:'एक क्षण, सर।'})[replyLanguage]||'Let me think, sir.';
   queue=live()?speech(cue,replyLanguage).catch(()=>false):Promise.resolve(false);
   const streaming=streamAirAnswer({fetcher:streamingFetch,origin,token:session.token,text:raw,language:replyLanguage,history:context.current.local.cloudContext?modelHistory.current:[],signal:controller.signal,
    onStart:lang=>{if(airLanguages[lang])replyLanguage=lang},
    onDelta:chunk=>{if(live()){output+=chunk;setAnswer(output)}},
    onSentence:(sentence,lang)=>{spoken=true;queue=queue.then(()=>live()?speech(sentence,lang||replyLanguage):false).catch(()=>false)}
   });
   let result;try{result=await streaming}catch(e){await queue;if(live()){await reply('The VEYLQON model could not finish that reply, sir. Try again.')}return}
   await queue;
   if(output&&!spoken&&live())await speech(output,replyLanguage);
   if(live()&&context.current.local.cloud&&context.current.local.cloudContext)modelHistory.current=rememberAirAnswer(modelHistory.current,raw,result.reply);
  }catch(e){if(live()){fail(e);await reply('I could not complete that request, sir. Please check the status below.')}}finally{
   busyRef.current=false;if(mounted.current)setBusy(false);abort.current=null;
   if(didSuspend&&AppState.currentState==='active'){
    if(voiceTurn)await bridge?.completeVoiceTurn(account,keepListening&&live()).catch(()=>false);
    else await bridge?.resumeWake(account).catch(()=>false);
   }
   if(mounted.current){await refresh();await arm()}
  }
 }
 const runRef=useRef(run);runRef.current=run;
 async function consume(nonce){
  if(!bridge||!account||context.current.account!==account||!validNonce(nonce)||seen.current.has(nonce))return;
  if(AppState.currentState!=='active'){pending.current=nonce;return}
  if(!context.current?.loaded){pending.current=nonce;return}
  // Deduplicate the native event and the deep link. Native consumes once.
  seen.current.add(nonce);if(seen.current.size>40)seen.current.delete(seen.current.values().next().value);
  try{const data=await bridge.consumeHandoff(account,nonce);if(typeof data?.transcript==='string'&&data.transcript.trim())await runRef.current(data.transcript,true);else if(data){setSettings(true);await bridge.resumeWake(account);await refresh()}}catch(e){fail(e)}
 }
 const pending=useRef(null),consumeRef=useRef(consume);consumeRef.current=consume;
 async function activateSession(session){
  if(!validSession(origin,session))throw Error('Session expired. Sign in again.');
  const key=activeAccount(origin,session);
  const prefs=key?await loadSecure(preferenceStorageKey(origin,session.user.id),defaultLocal()):defaultLocal();
  await saveSecure(LOGIN,session);
  if(!mounted.current)return;
  if(!bridge?.setAuthenticatedAccount)throw Error('Install the updated AIR APK.');
  await bridge.setAuthenticatedAccount(key, key?Date.parse(session.expires):0);
  if(!mounted.current)return;
  cachedSession.current=session;
  setLocal({...defaultLocal(),...prefs});setLogin(session);setLoaded(true);
 }
 async function restoreSession(){
  if(authLock.current)return;
  authLock.current=true;setAuthBusy(true);setError('');
  try{
   await bridge?.setAuthenticatedAccount('',0);
   const cached=await loadSecure(LOGIN,null);
   cachedSession.current=cached;
   const session=await airRestoreSession(cached);
   if(session){await activateSession(session)}
   else {await SecureStore.deleteItemAsync(LOGIN);cachedSession.current=null;setLogin(null);setLoaded(true)}
  }catch(e){setLogin(null);setLoaded(true);fail(e)}
  finally{authLock.current=false;if(mounted.current)setAuthBusy(false)}
 }
 useEffect(()=>{
  mounted.current=true;restoreSession();
  return()=>{mounted.current=false;abort.current?.abort();bridge?.stopReply().catch(()=>{})};
 },[]);
 useEffect(()=>{
  if(!login?.expires)return;
  const ms=Math.max(0,Date.parse(login.expires)-Date.now());
  const timer=setTimeout(()=>{signOut().catch(fail)},ms);
  return()=>clearTimeout(timer);
 },[login?.expires]);
 useEffect(()=>{
  if(!account)return;
  const ev=bridge?new NativeEventEmitter(bridge):null;
  const subscriptions=[
   ev?.addListener('AirWakeDiagnostic',refresh),
   ev?.addListener('AirWakeState',()=>{refresh();arm()}),
   ev?.addListener('AirWakePreferenceChanged',()=>{refresh();arm()}),
   ev?.addListener('AirWakeOverlayChanged',refresh),
   ev?.addListener('AirWakeError',fail),
   ev?.addListener('AirWakeCommandReady',raw=>{try{const data=JSON.parse(raw);if(data.account===account)consumeRef.current(data.nonce)}catch{}}),
   Linking.addEventListener('url',({url})=>{const n=nonceFromUrl(url);if(n)consumeRef.current(n)}),
   AppState.addEventListener('change',state=>{if(state==='active'){refresh();arm();if(pending.current){const n=pending.current;pending.current=null;consumeRef.current(n)}}else{modelHistory.current=[];abort.current?.abort();bridge?.stopReply().catch(()=>{})}})
  ];
  Linking.getInitialURL().then(url=>{const n=nonceFromUrl(url);if(n)consumeRef.current(n)}).catch(()=>{});
  const timer=setInterval(()=>{if(AppState.currentState==='active'){refresh();arm()}},2500);
  return()=>{subscriptions.forEach(x=>x?.remove());clearInterval(timer)};
 },[arm,refresh,account]);
 useEffect(()=>{if(loaded&&account){refresh();arm();if(pending.current){const n=pending.current;pending.current=null;consumeRef.current(n)}}},[loaded,arm,refresh]);
 async function stopForAccountSwitch(){
  // Fail closed before clearing UI or starting an authentication network request.
  const previous=context.current.account;
  context.current.loaded=false;context.current.account='';setLoaded(false);abort.current?.abort();
  await bridge?.setAuthenticatedAccount('',0);
  await setOwnerVoiceAccount('');
  if(previous)await bridge?.sleepConversation(previous);
  pending.current=null;seen.current.clear();modelHistory.current=[];modelVoiceConversation.current=false;lastPhase.current='off';setSettings(false);setDiag({});setMode('off');setHeard('');setAnswer('');setDraft('');setPassword('');setCode('');setAuthNotice('');
 }
 async function closeSettings(){
  if(ownerAccount)await ownerVoiceModule?.cancelCapture(ownerAccount).catch(()=>{});
  setSettings(false);
  await bridge?.resumeWake(account).catch(()=>false);await refresh();await arm();
 }
 async function signIn(){
  if(authLock.current)return;
  authLock.current=true;setAuthBusy(true);setError('');setAuthNotice('');
  try{
   await stopForAccountSwitch();
   await SecureStore.deleteItemAsync(LOGIN);cachedSession.current=null;setLogin(null);
   const session=await airSignIn(username.trim(),password);
   await activateSession(session);
  }catch(e){setLogin(null);setLoaded(true);fail(e)}
  finally{authLock.current=false;setAuthBusy(false)}
 }
 async function verifyEmail(sendOnly){
  if(authLock.current||!validSession(origin,login))return;
  authLock.current=true;setAuthBusy(true);setError('');setAuthNotice('');
  try{
   if(sendOnly){await airSendVerification(login.token);setAuthNotice('Verification code requested. Check your email.')}
   else{
    await airVerifyCode(login.token,code.trim());
    const verified=await airRestoreSession(login);
    if(!verified||!activeAccount(origin,verified))throw Error('Email verification not yet confirmed. Try again.');
    await activateSession(verified);setCode('');
   }
  }catch(e){fail(e)}finally{authLock.current=false;setAuthBusy(false)}
 }
 async function signOut(){
  if(authLock.current)return;
  authLock.current=true;setAuthBusy(true);setError('');
  const token=context.current.login?.token||cachedSession.current?.token;
  try{
   await stopForAccountSwitch();
   await SecureStore.deleteItemAsync(LOGIN);cachedSession.current=null;
   context.current.login=null;setLogin(null);setLocal(defaultLocal());setLoaded(true);
   if(!await airDisconnect(token)&&mounted.current)setError('Signed out locally. Server logout could not be confirmed.');
  }catch(e){context.current.login=null;setLogin(null);setLoaded(true);fail(e)}
  finally{authLock.current=false;setAuthBusy(false)}
 }
 if(!loaded||!account)return <SafeAreaView style={styles.root}>
  <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body,{flexGrow:1,justifyContent:'center'}]}>
   <View style={{alignItems:'center',gap:8}}><Silk phase="rest"/><Text style={styles.title}>VEYLQON AIR</Text><Text style={[styles.muted,{textAlign:'center'}]}>Your personal AI assistant. One VEYLQON account.</Text></View>
   <UpdateNotice release={release} fail={fail} disabled={authBusy}/>
   <View style={styles.panel}>
   {!loaded?<Text style={styles.text}>Checking your account…</Text>:login?.token&&login.user?.emailRequired&&!login.user?.emailVerified?<><Text style={styles.title}>Verify your email</Text><Text style={styles.muted}>Check {login.user.email} for your verification code. AIR stays off until verification is complete.</Text><Button label="Send verification code" disabled={authBusy} onPress={()=>verifyEmail(true)}/><TextInput style={styles.input} placeholder="6-digit code" placeholderTextColor="#9cab9e" keyboardType="number-pad" maxLength={6} value={code} onChangeText={setCode}/><Button label="Verify and continue" disabled={authBusy||!/^\d{6}$/.test(code)} onPress={()=>verifyEmail(false)}/><Button label="Use another account" disabled={authBusy} onPress={signOut}/></>:<>
    <Text style={styles.title}>Sign in</Text><Text style={styles.muted}>Sign in to your existing VEYLQON account to enable AIR. No microphone or floating assistant is active while signed out.</Text>
    <TextInput accessibilityLabel="Email or username" style={styles.input} autoCapitalize="none" autoCorrect={false} placeholder="Email or username" placeholderTextColor="#9cab9e" autoComplete="username" value={username} onChangeText={setUsername} editable={!authBusy}/>
    <TextInput accessibilityLabel="Password" style={styles.input} secureTextEntry placeholder="Password" placeholderTextColor="#9cab9e" autoComplete="current-password" value={password} onChangeText={setPassword} editable={!authBusy} onSubmitEditing={()=>{if(username.trim()&&password)signIn()}}/>
    <Button label={authBusy?'Signing in…':'Sign in to AIR'} disabled={authBusy||!username.trim()||!password} onPress={signIn}/>
    {!!cachedSession.current&&<Button label="Retry saved session" disabled={authBusy} onPress={restoreSession}/>}
    <Pressable accessibilityRole="link" onPress={()=>Linking.openURL('https://veylqon.pages.dev/').catch(fail)}><Text style={[styles.muted,{textAlign:'center',textDecorationLine:'underline'}]}>Create an account or recover your password on VEYLQON</Text></Pressable>
   </>}
   {!!authNotice&&<Text accessibilityLiveRegion="polite" style={styles.muted}>{authNotice}</Text>}
   {!!error&&<Text accessibilityLiveRegion="polite" style={styles.warning}>{error}</Text>}
   </View>
   <Text style={[styles.muted,{textAlign:'center'}]}>Your account opens AIR. Voice, background wake and phone actions still require your own permission.</Text>
  </ScrollView>
 </SafeAreaView>;
 const phase=speaking?'speaking':busy?'thinking':diag.phase==='command'||diag.phase==='release'||diag.phase==='followup'?'listening':diag.phase==='greeting'||diag.phase==='reply'?'speaking':'rest';
 return <SafeAreaView style={styles.root}>
 <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
  <View style={{alignItems:'center',gap:8}}>
   <Pressable accessibilityRole="button" accessibilityLabel="Silk, open AIR or manage wake" disabled={busy} onPress={async()=>{if(mode==='off')setSettings(true);else if(!await bridge?.requestTurn(account)){setSettings(true);setError('Wake microphone is not ready. Check diagnostics.')}}}><Silk phase={phase}/></Pressable>
   <Text style={styles.title}>VEYLQON AIR</Text><Text style={styles.muted}>{mode==='off'?'Wake disabled – configure in settings':diag.phase==='wake'?'Listening for your wake phrase – locally':diag.phase==='followup'?'Ready for your next question':diag.phase==='command'?'Listening – speak now':busy?'Processing your request':diag.phase==='greeting'?'Hello, sir…':'Wake engine: '+(diag.phase||'off')}</Text>
   <Button label="Permissions and settings" onPress={()=>{bridge?.sleepConversation(account).catch(()=>{});setSettings(true)}}/>
   {mode!=='off'&&diag.phase!=='wake'&&<Button label="Go to sleep" onPress={()=>{modelHistory.current=[];abort.current?.abort();bridge?.stopReply().catch(()=>{});bridge?.sleepConversation(account).catch(()=>{})}}/>}
  </View>
  <UpdateNotice release={release} fail={fail} disabled={busy||speaking}/>
  <View style={styles.panel}><Text style={styles.text}>Hello, sir. How can I help?</Text><Text style={styles.muted}>Say “Hey AIR”, “Hi AIR”, “Hello AIR” “Wake up AIR” or “AIR wake up” after enabling voice. Wait for Silk to open and acknowledge. After a response, ask again without the wake word. Say “Go to sleep” or stop speaking to return to wake-only listening. Sessions are limited to 6 questions or 90 seconds.</Text></View>
  {!!heard&&<View style={styles.panel}><Text style={styles.muted}>Your latest command</Text><Text style={styles.text}>{heard}</Text></View>}
  {!!answer&&<View style={styles.panel}><Text style={styles.muted}>AIR · {speaking?'Speaking':'Response'}</Text><Text style={styles.text}>{answer}</Text></View>}
  {!!error&&<Text accessibilityLiveRegion="polite" style={styles.warning}>{error}</Text>}
  <View style={styles.panel}>
   {diag.ownerTest?<Text style={styles.muted}>OwnerTest: commands require your enrolled voice. Typed commands are disabled.</Text>:<>
   <TextInput style={styles.input} placeholder="Type a command" placeholderTextColor="#9cab9e" value={draft} onChangeText={setDraft} maxLength={1200} editable={!busy}/>
   <Button disabled={busy||!draft.trim()} label="Send to AIR" onPress={()=>{const raw=draft;setDraft('');run(raw)}}/></>}
   {busy&&<Button label="Stop answer" onPress={()=>{abort.current?.abort();bridge?.stopReply().catch(()=>{})}}/>}
  </View>
  <Text style={styles.muted}>Local commands by default. Optional model conversation context is held only during the session and not saved on this device. Stop AIR from its notification or settings.</Text>
 </ScrollView>
 <Modal visible={settings} animationType="slide" onRequestClose={closeSettings}>
  <SafeAreaView style={styles.root}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
    <View style={styles.row}><Text style={styles.title}>AIR settings</Text><Button label="Done" onPress={closeSettings}/></View>
    <View style={styles.panel}><Text style={styles.text}>App updates</Text><Text style={styles.muted}>Installed version {release.installed} · {release.status==='checking'?'Checking for updates…':release.status==='offline'?'Release service unavailable':release.update?'Update available':'Up to date'}</Text><Button label="Check for updates" disabled={release.status==='checking'} onPress={()=>release.refresh(true)}/><UpdateNotice release={release} fail={fail} disabled={busy||speaking}/></View>
    <View style={styles.panel}>
      <Text style={styles.text}>Wake and floating assistant</Text><Text style={styles.muted}>Voice is off by default. Background wake requires a visible microphone notification. AIR never restarts a new microphone service from the background or at reboot.</Text>
      {[['off','Off'],['in_app','Inside AIR only'],['background','Background wake']].map(([k,l])=><Button key={k} label={(mode===k?'✓ ':'')+l} disabled={busy} onPress={()=>wakeMode(k)}/>)}
      <Button disabled={mode!=='background'||busy} label={diag.overlay?'Disable floating AIR':diag.overlayGranted?'Enable floating AIR':'Open display-over-apps permission'} onPress={overlay}/>
      <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Optional “AIR” / “wake up” (may false-trigger)</Text><Switch value={!!diag.bareWake} onValueChange={v=>policy('bareWake',v)}/></View>
      <View style={styles.panel}><OwnerVoiceSettings mandatory={diag.ownerTest===true} account={loaded?ownerAccount:''} disabled={busy||speaking} colors={{text:'#eef1e8',muted:'#c2cfc0',button:'#526a58'}} stopWake={async()=>{
       abort.current?.abort();await bridge?.stopReply();await bridge?.sleepConversation(account);
       if(await bridge?.status()!=='off'&&!await bridge?.suspendWake(account))throw Error('Wake microphone could not pause safely.');
      }} resumeWake={async()=>{await bridge?.resumeWake(account).catch(()=>false);await refresh();await arm()}}/></View>
      {assistantRole&&<View style={styles.panel}><Text style={styles.text}>Android digital assistant</Text>
       <Text style={styles.muted}>{assistantStatus.selected?'AIR is selected as your default Android assistant.':'Optional: select AIR for supported Android assistant gestures/buttons.'} This does not grant microphone or phone-control permissions.</Text>
       {assistantStatus.available&&!assistantStatus.selected&&<Button label="Set AIR as Android assistant" disabled={busy||speaking} onPress={async()=>{try{if(await ask('Default assistant','Replace your current Android digital assistant with AIR? This opens AIR on supported Android assist gestures; voice permissions remain separate.')) {await assistantRole.requestRole();await refresh()}}catch(e){fail(e)}}}/>}
       <Button label="Manage Android default assistant" disabled={busy||speaking} onPress={()=>assistantRole.openDefaultApps().catch(fail)}/></View>}

      <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Enhanced wake sensitivity (experimental; may false-trigger)</Text><Switch disabled={busy||speaking} value={!!diag.sensitiveWake} onValueChange={sensitivity}/></View>
      <Text style={styles.muted}>State: {diag.phase||'off'} · Model: {diag.assets?'ready':'not available'} · Microphone: {diag.microphone?'allowed':'not allowed'} · Notification: {diag.notifications?'allowed':'not allowed'} · Overlay: {diag.overlayGranted?'allowed':'not allowed'}</Text>
      <Text style={styles.muted}>Offline speech: {diag.offlineSpeech?'available':'unavailable'} · Android speech: {diag.platformSpeech?'available':'unavailable'} · Battery exempt: {diag.batteryExempt?'yes':'no'}</Text>
      {!!diag.lastWakeMs&&<Text style={styles.muted}>Last wake: {new Date(diag.lastWakeMs).toLocaleTimeString()}</Text>}
      {!!diag.issue&&<Text style={styles.warning}>{diag.issue}</Text>}
      <Button label="Refresh diagnostics" onPress={refresh}/>
    </View>
    <View style={styles.panel}>
      <Text style={styles.text}>Speech and voice</Text>
      <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Allow Android speech provider fallback (audio may leave device)</Text><Switch value={!!diag.onlineSpeech} onValueChange={v=>policy('onlineSpeech',v)}/></View>
      <View style={styles.row}>{[['en','English'],['kn','Kannada'],['hi','Hindi']].map(([k,l])=><Button key={k} label={(local.language===k?'✓ ':'')+l} onPress={()=>chooseLanguage(k)}/>)}</View>
      <Text style={styles.muted}>Install Android offline recognition and text-to-speech language packs in system settings. Choose an installed offline voice. Male voice is preferred when Android names one, but voice availability depends on your device.</Text>
      <Button label="List installed offline voices" onPress={async()=>{try{setVoices(await bridge.offlineVoices(airLanguages[local.language]||'en-IN'))}catch(e){fail(e)}}}/>
      <Button label={(diag.voice?'':'✓ ')+'Automatic (prefer named male voice)'} onPress={()=>policy('voice','')}/>
      {voices.map(v=><Button key={v} label={(diag.voice===v?'✓ ':'')+v} onPress={()=>policy('voice',v)}/>)}
      <Button disabled={busy} label="Preview selected voice" onPress={async()=>{try{let paused=false;if(await bridge.status()!=='off')paused=await bridge.suspendWake(account);await speech('Hello, sir. I am VEYLQON AIR.',local.language);if(paused)await bridge.resumeWake(account)}catch(e){fail(e)}}}/>
    </View>
    <View style={styles.panel}><Text style={styles.text}>Android actions</Text><Text style={styles.muted}>All scopes default off. Only explicit locally recognized commands can act; model replies never control the phone. Scrolling other apps is not available in this version.</Text>
      {scopes.map(([k,l,d])=><View key={k} style={{gap:4}}><View style={styles.row}><Text style={[styles.text,{flex:1}]}>{l}</Text><Switch value={!!prefs[k]} onValueChange={async v=>{try{if(v&&!await ask(l,d+' Enable this separately?'))return;await phone.setPermission(k,v);await refresh()}catch(e){fail(e)}}}/></View><Text style={styles.muted}>{d}</Text></View>)}
      <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Connect Health (open a signed-in Health review, not automatic workout changes)</Text><Switch value={local.health} onValueChange={async v=>{if(!v||await ask('Health connection','Allow AIR to open the separate Health app for review?'))setLocalField('health',v).catch(fail)}}/></View>
    </View>
    <View style={styles.panel}><Text style={styles.text}>VEYLQON account, inbox and model answers</Text>
      <Text style={styles.muted}>Your account is required to use AIR. Owner voice, inbox and online answers remain separate permissions. Each permission is separate. Only unanswered questions are sent to the VEYLQON model when allowed. Recent model turns are included only with the separate conversation-context permission. Private inbox drafts never go to the model.</Text>
      <><Text style={styles.muted}>Account connected: {login.user?.email||login.user?.username||'VEYLQON account'}</Text><Button label="Sign out of AIR" disabled={authBusy||busy||speaking} onPress={signOut}/><View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Allow VEYLQON inbox messages (exact recipient and final Send confirmation)</Text><Switch value={!!login.user?.id&&local.veylqonMessageUser===login.user.id} disabled={busy} onValueChange={async v=>{try{if(!v){await setLocalField('veylqonMessageUser',false);return}if(!login.user?.id||login.user.emailRequired&&!login.user.emailVerified)throw Error('Connect your verified VEYLQON account first.');if(await ask('VEYLQON inbox messaging','AIR may look up visible VEYLQON accounts and send one direct message only after you review the exact recipient and text and press Send message. No draft history or automatic retries. Enable?'))await setLocalField('veylqonMessageUser',login.user.id)}catch(e){fail(e)}}}/></View><View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Allow cloud model text</Text><Switch value={local.cloud} onValueChange={async v=>{if(!v||await ask('Text-only model answers','Allow your unhandled questions to be sent as text to the VEYLQON model?'))setLocalField('cloud',v).catch(fail)}}/></View><View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Remember up to three hosted model turns during the conversation</Text><Switch disabled={!local.cloud||busy} value={local.cloud&&local.cloudContext} onValueChange={async v=>{if(!v||await ask('Conversation context','Send up to three recent model questions and replies from this session to the VEYLQON model so it can understand follow-up questions? No voice recordings or executed commands are included.'))setLocalField('cloudContext',v).catch(fail)}}/></View></>
    </View>
    {!!error&&<Text style={styles.warning}>{error}</Text>}
    <Button label="Turn off microphone and floating AIR" onPress={()=>wakeMode('off')}/>
    <Button label="Clear latest command and response" onPress={()=>{modelHistory.current=[];abort.current?.abort();bridge?.stopReply();setHeard('');setAnswer('');setDraft('')}}/>
  </ScrollView></SafeAreaView>
 </Modal>
 </SafeAreaView>
}
export default function App(){return <SafeAreaProvider><AIR/></SafeAreaProvider>}
