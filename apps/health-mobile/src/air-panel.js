import {mineralPaint,mineralObject} from './theme.mjs';
import {Linking, AppState, BackHandler, Keyboard, ScrollView, Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import React,{useEffect,useRef,useState} from 'react';
import * as SQLite from 'expo-sqlite';
import {localAirTime,airTime,detectAirLanguage,actionPrompt,normalizeVoiceCommand} from './air-language.mjs';
import {airIntent,invokeAir,airScopes} from './air-core.mjs';
import {classifyAirIntent,localAirConversation,permitsAirModelAction} from './air-model.mjs';
import {airPermissionKey,airPermissionRecord,updateAirPermission} from './air-permissions.mjs';
import {AirMic,speakAir,stopAirSpeech,downloadOfflineSpeech,getAirVoices,warmAirVoice} from './air-voice';
import {AirWakeSettings,setAirWakeSpeechLanguage} from './air-wake';
import Lumen from './lumen';
import OwnerVoiceSettings,{ownerVoicePolicy,setOwnerVoiceAccount,ownerVoiceModule} from './owner-voice-settings';
import {wakeAccountKey} from './air-wake-model.mjs';
import {lumenPhase,lumenGreeting} from './lumen-state.mjs';
import {wakeReady,automaticMic,startVoiceConversation,nextVoiceConversation,airSleepCommand} from './air-session-state.mjs';
const db=SQLite.openDatabaseSync('veylqon-air-permissions.db');
db.execSync('CREATE TABLE IF NOT EXISTS grants(owner TEXT PRIMARY KEY, settings TEXT NOT NULL); CREATE TABLE IF NOT EXISTS speech_language(owner TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS speech_voice(owner TEXT PRIMARY KEY, value TEXT NOT NULL)');
const descriptions={
 microphone:{name:'Microphone',details:'Listen after a wake phrase or opening Silk, then for up to 15 seconds after each reply. A conversation ends after silence, a sleep request, or a bounded session. Audio is not saved by AIR.'},
 networkSpeech:{name:'Android online speech',details:'Allow Android speech recognition to process audio using its recognition service. Leave off for offline-only voice recognition.'},
 workout:{name:'Workout control',details:'Start, pause, resume or finish recording your run when you clearly ask. GPS permission remains separate. Finishing opens a review; AIR does not save, share or delete workouts.'}
};
function readGrants(key){try{return airPermissionRecord(JSON.parse(db.getFirstSync('SELECT settings FROM grants WHERE owner=?',key)?.settings||'{}'))}catch{return airPermissionRecord(null)}}
export default function AirPanel({account,origin,handlers,close,request,openModels,activation=0,initialTranscript="",allowFollowUp=false,expandSignal=0,onWakeReady,stopWake}) {
 const key=airPermissionKey(origin,account);
 const ownerAccount=wakeAccountKey(origin,account);
 useEffect(()=>{setOwnerVoiceAccount(ownerAccount).catch(()=>{});return()=>{ownerVoiceModule?.cancelCapture(ownerAccount).catch(()=>{});setOwnerVoiceAccount('').catch(()=>{});}},[ownerAccount]);
 const [grants,setGrants]=useState(()=>readGrants(key)),grantRef=useRef(grants);
 const temporary=useRef(new Set());
 const [minimized,setMinimized]=useState(false),[greeting,setGreeting]=useState(false),[speaking,setSpeaking]=useState(false),[appActive,setAppActive]=useState(AppState.currentState==='active');
 const [text,setText]=useState(''),[message,setMessage]=useState(''),[turns,setTurns]=useState([]),[busy,setBusy]=useState(false),[listening,setListening]=useState(false),[micReady,setMicReady]=useState(false);
 const [language,setLanguage]=useState(()=>{try{const v=db.getFirstSync('SELECT value FROM speech_language WHERE owner=?',key)?.value;return ['en','kn','hi'].includes(v)?v:'en'}catch{return 'en'}}),[available,setAvailable]=useState(false),[chatAvailable,setChatAvailable]=useState(false),[settings,setSettings]=useState(false);
 const epoch=useRef(0),heardTurn=useRef(null),replySerial=useRef(0);
 const [voiceEpoch,setVoiceEpoch]=useState(0),[voiceChoices,setVoiceChoices]=useState([]);
 const [conversation,setConversationState]=useState(()=>allowFollowUp?startVoiceConversation(activation,initialTranscript):null);
 const conversationRef=useRef(conversation),activationRef=useRef(activation),sessionActivation=useRef(activation);
 activationRef.current=activation;
 function setConversation(next){conversationRef.current=next;setConversationState(next)}
 function finishVoiceSession(minimize=true,expected=null){
   if(expected&&conversationRef.current!==expected)return;
   setConversation(null);
   if(pending.current&&dialogRef.current?.kind==='permission'&&dialogRef.current?.scope==='microphone')resolveDialog(false);
   setVoiceEpoch(activationRef.current);
   if(minimize)setMinimized(true);
 }
 useEffect(()=>{
   if(sessionActivation.current===activation)return;
   sessionActivation.current=activation;
   setConversation(allowFollowUp?startVoiceConversation(activation,initialTranscript):null);
 },[activation,allowFollowUp,initialTranscript]);
 // A hard cap prevents indefinite capture after accidental spoken replies;
 // each individual recognizer turn also times out on silence.
 useEffect(()=>{
   if(!conversation)return;
   const expectedActivation=conversation.activation,deadline=conversation.deadline;
   const timer=setTimeout(()=>{
     if(conversationRef.current?.activation===expectedActivation&&conversationRef.current?.deadline===deadline)finishVoiceSession(true)
   },Math.max(0,deadline-Date.now()));
   return()=>clearTimeout(timer)
 },[conversation?.activation,conversation?.deadline]);

 const [voice,setVoice]=useState(()=>{try{return db.getFirstSync('SELECT value FROM speech_voice WHERE owner=?',key)?.value||''}catch{return ''}});
 const setVoicePref=value=>{try{db.runSync('INSERT INTO speech_voice(owner,value) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET value=excluded.value',key,value);setVoice(value)}catch{setSetupStatus('Could not save installed voice.')}};
 useEffect(()=>{warmAirVoice(language);let active=true;getAirVoices(language).then(v=>{if(active)setVoiceChoices(v)});return()=>{active=false}},[language]);

 const [dialog,setDialog]=useState(null),[dialogVoiceReady,setDialogVoiceReady]=useState(false),[dialogHint,setDialogHint]=useState(''),[setupStatus,setSetupStatus]=useState(''),[setupBusy,setSetupBusy]=useState(false),pending=useRef(null),live=useRef(true),inFlight=useRef(false),inference=useRef(null);
 const dialogRef=useRef(dialog);dialogRef.current=dialog;
 const resolveDialog=(value)=>{let resolve=pending.current;pending.current=null;setDialog(null);setDialogVoiceReady(false);setDialogHint('');resolve?.(value)};
 const prompt=(kind,title,details,scope)=>new Promise(resolve=>{
   if(!live.current||pending.current){resolve(false);return}
   setMinimized(false);pending.current=resolve;setDialogVoiceReady(false);setDialogHint('');setDialog({kind,title,details,scope});
 });
 const save=(scope,value)=>{
   if(!key)throw Error('Sign in to save AIR permissions.');
   const next=updateAirPermission(grantRef.current,scope,value);
   db.runSync('INSERT INTO grants(owner,settings) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET settings=excluded.settings',key,JSON.stringify(next));
   grantRef.current=next;setGrants(next);
   if(!value)temporary.current.delete(scope);
 };
 const allowed=scope=>grantRef.current[scope]||temporary.current.has(scope);
 async function ensure(scope){
   if(allowed(scope))return true;
   const info=descriptions[scope];const choice=await prompt('permission',info.name,info.details,scope);
   if(!live.current||AppState.currentState!=='active')return false;
   if(choice==='always'){save(scope,true);return true}
   if(choice==='once'){temporary.current.add(scope);return true}
   return false;
 }
 useEffect(()=>{
   live.current=true;
    const sub=AppState.addEventListener('change',state=>{
     setAppActive(state==='active');
     if(state!=='active') {finishVoiceSession(true);epoch.current++;replySerial.current++;setSpeaking(false);setGreeting(false);stopAirSpeech();inference.current?.abort();temporary.current.clear();if(pending.current)resolveDialog(false)}
   });
   return()=>{live.current=false;epoch.current++;inference.current?.abort();sub.remove();pending.current?.(false);pending.current=null;temporary.current.clear();stopAirSpeech()};
 },[]);
 useEffect(()=>{
   if(dialog?.kind!=='action'||activation<=0||!grantRef.current.microphone)return;
   let active=true;
   speakAir(dialog.details,language,12000,voice).then(ok=>{if(active&&ok&&live.current&&AppState.currentState==='active')setDialogVoiceReady(true)});
   return()=>{active=false};
 },[dialog,activation,language,voice]);
 function confirmVoice(raw,metadata){
   if(metadata?.uncertain){setDialogHint('I did not hear that clearly. Use the confirmation buttons or cancel.');return;}
   const phrase=normalizeVoiceCommand(raw).trim().toLowerCase();
   if(airSleepCommand(phrase)){finishVoiceSession(false);resolveDialog(false)}
   else if(/^(?:yes|confirm|yes please|go ahead|ಹೌದು|ಸರಿ|ಮಾಡು|हाँ|हां|ठीक है|करो)$/u.test(phrase))resolveDialog(true);
   else if(/^(?:no|cancel|stop|ಬೇಡ|ಇಲ್ಲ|नहीं|रद्द करो)$/u.test(phrase))resolveDialog(false);
   else setDialogHint('Say confirm or cancel, or use the buttons.');
 }
 useEffect(()=>{setAirWakeSpeechLanguage(account,language).catch(()=>{})},[account,language]);
 useEffect(()=>{setMinimized(false)},[expandSignal,activation]);
 const waitingForTurn=activation>0&&(initialTranscript?heardTurn.current!==activation:voiceEpoch!==activation);
 useEffect(()=>{onWakeReady?.(wakeReady({minimized,busy,listening,speaking:speaking||greeting,settings,dialog,pending:waitingForTurn,conversation:!!conversation}));},[minimized,busy,listening,speaking,greeting,settings,dialog,waitingForTurn,conversation]);
 useEffect(()=>{const back=BackHandler.addEventListener('hardwareBackPress',()=>{if(dialog){resolveDialog(false);return true}if(settings){if(!setupBusy){setSettings(false);finishVoiceSession(true)}return true}if(!minimized){finishVoiceSession(true);return true}return false});return()=>back.remove()},[dialog,settings,minimized,setupBusy]);
 useEffect(()=>{if(appActive&&initialTranscript&&activation>0&&heardTurn.current!==activation&&!inFlight.current){heardTurn.current=activation;run(initialTranscript,true,allowFollowUp)}},[activation,initialTranscript,appActive,busy]);
 async function run(raw,fromBackground=false,voiceTurn=false){
   if(inFlight.current||!live.current||AppState.currentState!=='active')return;
   // Typed commands and cross-app review links don't renew microphone capture.
   const sessionAtRequest=voiceTurn?conversationRef.current:null;
   const requestActivation=activationRef.current;
   if(!voiceTurn&&conversationRef.current)finishVoiceSession(false);
   inFlight.current=true;
   const generation=++epoch.current,stillCurrent=()=>live.current&&epoch.current===generation&&AppState.currentState==='active';
   raw=normalizeVoiceCommand(raw).slice(0,1200);setText(raw);setBusy(true);try{await stopWake?.()}catch{inFlight.current=false;if(live.current){setBusy(false);finishVoiceSession(false);setMessage('Could not pause the wake microphone. Try again.')}return}if(!stillCurrent()){inFlight.current=false;if(live.current)setBusy(false);return;}
   let id=airIntent(raw),replyLanguage=detectAirLanguage(raw,raw?'auto':language),inferred=fromBackground;
   const report=(reply,lang=replyLanguage,complete=false)=>{
     if(!stillCurrent())return;
     setMessage(reply);setTurns(old=>[...old,{request:raw,reply}].slice(-6));
     const serial=++replySerial.current;setSpeaking(true);
     speakAir(reply,lang,45000,voice).then(spoken=>{
       if(!live.current||serial!==replySerial.current)return;
       setSpeaking(false);
       if(!complete||!stillCurrent()||activationRef.current!==requestActivation)return;
       if(sessionAtRequest&&conversationRef.current===sessionAtRequest){
         const next=nextVoiceConversation(sessionAtRequest,{rememberedMicrophone:grantRef.current.microphone,active:AppState.currentState==='active',spoken});
         if(next){setConversation(next);setMinimized(false);return}
         finishVoiceSession(spoken,sessionAtRequest);
       }else if(!conversationRef.current&&requestActivation>0)setMinimized(true);
     }).catch(()=>{
       if(live.current&&serial===replySerial.current){setSpeaking(false);if(activationRef.current===requestActivation&&!conversationRef.current)setMinimized(true);else if(conversationRef.current===sessionAtRequest)finishVoiceSession(true,sessionAtRequest)}
     })
   };
   if(airSleepCommand(raw)){
     inFlight.current=false;setBusy(false);finishVoiceSession(false);
     report(({kn:'ಮತ್ತೆ ಕರೆದಾಗ ನಾನು ಇಲ್ಲಿರುತ್ತೇನೆ.',hi:'फिर बुलाइए, मैं यहीं हूँ।',en:"Of course, sir. I'm here whenever you need me."})[replyLanguage],replyLanguage,true);return
   }
   if(!raw){inFlight.current=false;setBusy(false);report(lumenGreeting(replyLanguage),replyLanguage,true);return}
   if(localAirTime(raw)){inFlight.current=false;setBusy(false);report(airTime(replyLanguage),replyLanguage,true);return}
   const localReply=localAirConversation(raw,language==='en'?'auto':language);
   if(localReply){inFlight.current=false;setBusy(false);report(localReply.reply,localReply.language,true);return}
   inFlight.current=true;setBusy(true);setMessage('');
   try{
     if(!id){
       const candidate=classifyAirIntent(raw);
       if(candidate){id=candidate.action;inferred=true}
     }
     if(!id){report("I can help with recording workouts, your progress, map and Health coach, sir. For other questions, use the standalone VEYLQON AIR app.",replyLanguage,true);return}
     if(!id.startsWith('health.')&&id!=='time.now'){report("This is your Health assistant, sir. Please use the standalone VEYLQON AIR app for that request.",replyLanguage,true);return}
     if(id==='time.now'){report(airTime(replyLanguage),replyLanguage,true);return}
     if(!Object.hasOwn(airScopes,id))throw Error('AIR could not verify the requested action.');
     if(id.startsWith('health.run.')){
       if(!await ensure('workout')){report('Workout control was not granted.',replyLanguage,true);return}
       // A model's prediction is not an authorization. Exact unambiguous commands
       // can run hands-free after explicit persistent permission.
       if(inferred&&!await prompt('action','Confirm action',actionPrompt(id,replyLanguage)||(id==='health.run.finish'?'Stop your run and open the review screen?':'Continue with this workout action?'))){report('No action taken.',replyLanguage,true);return}
     } else if(inferred&&id!=='life.capture'&&!await prompt('action','Confirm action',({'life.plan.open':'Open Life OS to plan your day?','health.coach.open':'Open your Health coach?','health.map.open':'Open your map?','health.history.open':'Open your activity history?','health.feed.open':'Open your feed?','health.progress.open':'Open your progress?','health.messages.open':'Open your messages?','health.profile.open':'Open your profile?'})[id]||'Open this screen?')){report('No action taken.',replyLanguage,true);return}
     if(!stillCurrent())return;
     const result=await invokeAir(id,{account,grants:new Set(allowed('workout')?['health.recordWorkout']:[]),handlers});
     if(result)report(result,replyLanguage,true);else if(sessionAtRequest)finishVoiceSession(true,sessionAtRequest);
   }catch(e){if(stillCurrent())report(e.message||'AIR couldn’t complete that action.',replyLanguage,true)}
   finally{inFlight.current=false;inference.current=null;temporary.current.delete('workout');temporary.current.delete('cloud');if(live.current)setBusy(false)}
 }
 async function beforeListen(){
   epoch.current++;
   await stopWake?.();
   if(conversationRef.current?.turns>0&&!grantRef.current.microphone)return false;
   if(!await ensure('microphone'))return false;
   temporary.current.delete('microphone');
   const offlineOnly=!allowed('networkSpeech');temporary.current.delete('networkSpeech');
   const owner=await ownerVoicePolicy(ownerAccount);
   return {offlineOnly,...(owner.enabled?{ownerAccount}: {})};
 }
 useEffect(()=>{if(minimized)Keyboard.dismiss()},[minimized]);
 const autoCapture=conversation?.activation===activation&&conversation.capture>0&&!minimized&&appActive;
 const firstCapture=!!autoCapture&&conversation.turns===0&&automaticMic(activation,initialTranscript);
 const S=styles(),status=greeting?'I’m here…':listening?(micReady?'Listening…':'Preparing microphone…'):busy?'Thinking…':speaking?'Speaking…':minimized?'AIR resting':'Ready to help';
 const character=lumenPhase({minimized,listening,busy,speaking,greeting,dialog:!!dialog});
 const btn=(label,fn,primary=false,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={fn} style={[S.button,primary&&S.primary,disabled&&{opacity:.5}]}><Text style={primary?S.primaryText:S.text}>{label}</Text></Pressable>;
 return <View pointerEvents="box-none" style={S.overlay}>
  <View pointerEvents={minimized?'none':'auto'} importantForAccessibility={minimized?'no-hide-descendants':'auto'} style={[S.window,minimized&&S.hidden]}>
   <View style={[S.row,S.header]}><View style={S.row}>{!minimized&&<Lumen phase={character} size={68} wakeKey={activation}/>}<View><Text style={S.title}>AIR</Text><Text accessibilityLiveRegion="polite" style={S.eyebrow}>{status}</Text></View></View><View style={S.row}><Pressable accessibilityRole="button" accessibilityLabel="Minimize AIR" onPress={()=>finishVoiceSession(true)} style={S.button}><Ionicons name="remove" size={22} color={mineralPaint('#E7EFF0','color')}/></Pressable><Pressable accessibilityRole="button" accessibilityLabel="End AIR conversation" accessibilityState={{disabled:busy}} disabled={busy} onPress={close} style={[S.button,busy&&{opacity:.55}]}><Ionicons name="close" size={22} color={mineralPaint('#E7EFF0','color')}/></Pressable></View></View>
  <ScrollView style={{maxHeight:275,width:'100%'}} contentContainerStyle={S.sheet} keyboardShouldPersistTaps="handled">
   <View style={S.row}><Text style={[S.badge,{flex:1}]}>Health-only · Fast local AIR</Text>{btn('Permissions',()=>{finishVoiceSession(false);setSettings(true)},false,busy||listening||speaking)}</View>
   {turns.length>1&&turns.slice(0,-1).slice(-2).map((turn,i)=><View key={i} style={S.earlier}><Text style={S.badge}>YOU · {turn.request}</Text><Text style={S.muted}>{turn.reply}</Text></View>)}
   {!!message&&<View style={S.reply}><Text style={S.eyebrow}>AIR RESPONSE</Text><Text accessibilityLiveRegion="polite" style={S.replyText}>{message}</Text></View>}
   <AirMic key={activation} hideTrigger voice={voice} autoListen={!!autoCapture} autoToken={conversation?.capture||0} captureAllowed={!!autoCapture} wakeGreeting={firstCapture?lumenGreeting(language):null} onGreeting={setGreeting} onReady={setMicReady} language={language} disabled={busy||speaking||!!dialog||settings||!appActive} beforeListen={beforeListen} onListening={value=>{setVoiceEpoch(activation);setListening(value)}} onNoSpeech={()=>{if(activation>0&&!inFlight.current&&live.current)finishVoiceSession(true)}} onCaptureFailure={reason=>{if(live.current&&conversationRef.current){finishVoiceSession(false);if(reason)setMessage(reason)}}} onTranscript={(transcript,metadata)=>run(transcript,metadata?.uncertain===true,true)}/>
   <View style={S.row}><TextInput accessibilityLabel="Type an AIR command" style={S.input} placeholder="Ask AIR anything" placeholderTextColor={mineralPaint('#ADC2D4','color')} value={text} onChangeText={setText} maxLength={1200} editable={!busy&&!listening&&!speaking} onSubmitEditing={()=>{if(!listening&&!speaking)run(text)}}/>{btn('Send',()=>run(text),true,busy||listening||speaking||!text.trim())}</View>
   <View style={S.row}>{btn('Record my run',()=>run('record my run'),false,busy||listening||speaking)}{btn('Open coach',()=>run('open coach'),false,busy||listening||speaking)}</View>
  </ScrollView></View>
  {minimized&&!(settings||dialog)&&<Pressable accessibilityRole="button" accessibilityLabel={'Expand AIR, '+status} onPress={()=>{onWakeReady?.(false);setMinimized(false)}} style={S.bubble}><Lumen phase={character} size={68}/><View><Text style={S.bubbleTitle}>AIR</Text><Text style={S.badge}>{status}</Text></View></Pressable>}
  {(settings||dialog)&&<View style={S.shade} accessibilityViewIsModal><ScrollView style={{maxHeight:'85%',width:'100%'}} contentContainerStyle={S.permission}>
   {dialog?<><Text style={S.eyebrow}>{dialog.kind==='permission'?'AIR PERMISSION':'AIR ACTION'}</Text><Text style={S.heading}>{dialog.title}</Text><Text style={S.text}>{dialog.details}</Text>
    {dialog.kind==='permission'?<>{btn('Allow and remember',()=>resolveDialog('always'),true)}{btn('Allow this time',()=>resolveDialog('once'))}{btn('Not now',()=>resolveDialog(false))}</>:<>{dialogVoiceReady&&<AirMic label="Say confirm or cancel" autoListen captureAllowed={!allowFollowUp||!!conversation} language={language} beforeListen={async()=>{const owner=await ownerVoicePolicy(ownerAccount);return {offlineOnly:!grantRef.current.networkSpeech,...(owner.enabled?{ownerAccount}: {})}}} onTranscript={confirmVoice}/>} {!!dialogHint&&<Text style={S.muted}>{dialogHint}</Text>}{btn('Confirm',()=>resolveDialog(true),true)}{btn('Cancel',()=>resolveDialog(false))}</>}
   </>:<><View style={S.row}><Text style={S.heading}>AIR permissions</Text>{btn('Done',()=>{setSettings(false);finishVoiceSession(true)},false,setupBusy)}</View><Text style={S.muted}>Saved for this account and device. Change any permission here.</Text>
    <AirWakeSettings account={account}/><Text style={S.muted}>After a reply, AIR listens again until silence or “go to sleep.” Wake words re-arm afterwards.</Text>
    <OwnerVoiceSettings account={ownerAccount} disabled={busy||listening||speaking} stopWake={async()=>{await stopWake?.();stopAirSpeech()}} colors={{text:mineralPaint('#E7EFF0','color'),muted:mineralPaint('#B8C8C7','color'),button:mineralPaint('#346B68','background')}}/>
    {Object.entries(descriptions).map(([scope,info])=><View key={scope} style={S.permissionRow}><Text style={S.headingSmall}>{info.name}</Text><Text style={S.muted}>{info.details}</Text>{btn(grants[scope]?'Revoke':'Grant',async()=>{try{if(grants[scope])save(scope,false);else{const answer=await prompt('permission',info.name,info.details,scope);if(answer==='always')save(scope,true);else if(answer==='once')temporary.current.add(scope)}}catch(e){setMessage(e.message)}},grants[scope])}</View>)}
    <Text style={S.headingSmall}>Spoken language</Text><View style={S.row}>{Object.entries({en:'English / mixed',kn:'ಕನ್ನಡ',hi:'हिन्दी'}).map(([id,name])=><Pressable key={id} accessibilityRole="button" accessibilityState={{selected:language===id}} style={[S.button,language===id&&S.primary]} onPress={()=>{try{db.runSync('INSERT INTO speech_language(owner,value) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET value=excluded.value',key,id);setLanguage(id)}catch(e){setSetupStatus('Could not save language.')}}}><Text style={language===id?S.primaryText:S.text}>{name}</Text></Pressable>)}</View>
    <Text style={S.headingSmall}>AIR voice</Text>
    <Text style={S.muted}>AIR prefers an explicitly named male voice if installed. Android voices aren't always labelled by gender; select and preview an installed voice.</Text>
    {btn('Automatic voice',()=>setVoicePref(''),voice==='')}
    {voiceChoices.slice(0,12).map(v=><Pressable key={v.identifier} accessibilityRole="radio" accessibilityState={{selected:v.identifier===voice}} style={[S.button,v.identifier===voice&&S.primary]} onPress={()=>setVoicePref(v.identifier)}><Text style={S.text}>{v.name||v.identifier}</Text></Pressable>)}
    {btn('Preview AIR voice',()=>speakAir(lumenGreeting(language)+' I am AIR, your VEYLQON Health assistant.',language,8000,voice))}
    <Text style={S.muted}>Offline speech needs an installed Android language model. On supported Android 14+ devices, mixed-language switching uses installed languages automatically.</Text>
    {btn(setupBusy?'Opening Android…':'Download selected speech language',async()=>{setSetupBusy(true);setSetupStatus('');try{const result=await downloadOfflineSpeech(language);if(live.current)setSetupStatus(result.status==='download_success'?'Speech language downloaded.':result.status==='opened_dialog'?'Complete the Android download prompt.':'Download canceled.')}catch(e){if(live.current)setSetupStatus(e.message)}finally{if(live.current)setSetupBusy(false)}},false,setupBusy)}
    {!!setupStatus&&<Text style={S.muted}>{setupStatus}</Text>}
    {!!openModels&&<>{btn('Manage offline AI model packs',openModels,false,setupBusy)}<Text style={S.muted}>The small command model is included. Install an optional local language model for more flexible questions (download requires Wi-Fi and storage).</Text></>}
   </>}
  </ScrollView></View>}
 </View>;
}
const styles=mineralObject(()=>(StyleSheet.create({
 overlay:{...StyleSheet.absoluteFillObject,zIndex:100,elevation:100,justifyContent:'flex-start',paddingHorizontal:12,paddingTop:84,paddingBottom:12},
 window:{alignSelf:'stretch',borderRadius:22,elevation:12,shadowOpacity:.2,shadowRadius:12,backgroundColor:mineralPaint('#101B30','background'),borderWidth:1,borderColor:mineralPaint('#6F9C98','border'),overflow:'hidden'},
 header:{paddingHorizontal:14,paddingVertical:10,borderBottomWidth:1,borderBottomColor:mineralPaint('#407287','border')},
 hidden:{position:'absolute',opacity:0,width:1,height:1,overflow:'hidden',bottom:0,right:0},
 bubble:{alignSelf:'center',flexDirection:'row',gap:10,alignItems:'center',paddingHorizontal:10,paddingVertical:2,minHeight:70,borderRadius:28,backgroundColor:mineralPaint('#346B68','background'),borderWidth:1,borderColor:mineralPaint('#6F9C98','border'),elevation:8},
 bubbleTitle:{fontSize:15,fontWeight:'900',color:mineralPaint('#E7EFF0','color')},
 sheet:{padding:14,gap:10},
 row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
 title:{fontSize:23,fontWeight:'900',color:mineralPaint('#E7EFF0','color')},
 eyebrow:{fontSize:11,fontWeight:'800',letterSpacing:1.6,color:mineralPaint('#ADC2D4','color')},
 heading:{fontSize:20,fontWeight:'800',color:mineralPaint('#E7EFF0','color')},
 headingSmall:{fontSize:16,fontWeight:'800',color:mineralPaint('#E7EFF0','color')},
 text:{color:mineralPaint('#F5F7FF','color'),lineHeight:21},
 muted:{color:mineralPaint('#ADC2D4','color'),lineHeight:20},
 hero:{alignItems:'center',gap:10,paddingVertical:18},
 orb:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',borderWidth:2,borderColor:mineralPaint('#6F9C98','border'),backgroundColor:mineralPaint('#346B68','background')},
 orbActive:{borderWidth:5},badge:{fontSize:11,color:mineralPaint('#ADC2D4','color')},
 earlier:{padding:10,borderRadius:12,backgroundColor:mineralPaint('#263257','background'),gap:4},
 reply:{padding:15,borderRadius:18,gap:7,backgroundColor:mineralPaint('#263257','background')},replyText:{fontSize:16,lineHeight:24,color:mineralPaint('#F5F7FF','color')},
 button:{minHeight:44,justifyContent:'center',alignItems:'center',paddingHorizontal:13,borderRadius:14,backgroundColor:mineralPaint('#263257','background')},
 primary:{backgroundColor:mineralPaint('#346B68','background')},primaryText:{fontWeight:'800',color:mineralPaint('#F5F7FF','color')},
 input:{flex:1,color:mineralPaint('#F5F7FF','color'),borderRadius:14,borderWidth:1,borderColor:mineralPaint('#407287','border'),padding:12,minHeight:44},
 shade:{...StyleSheet.absoluteFillObject,justifyContent:'center',padding:12,backgroundColor:'rgba(0,0,0,0.62)'},
 permission:{backgroundColor:mineralPaint('#101B30','background'),padding:18,borderRadius:22,gap:14,borderWidth:1,borderColor:mineralPaint('#6F9C98','border')},
 permissionRow:{borderBottomWidth:1,borderBottomColor:mineralPaint('#407287','border'),paddingBottom:12,gap:7}
})));
