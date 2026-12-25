import React,{useCallback,useEffect,useRef,useState} from 'react';
import {AppState,Alert,Linking,Modal,NativeModules,NativeEventEmitter,PermissionsAndroid,Platform,Pressable,ScrollView,Share,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import {fetch as streamingFetch} from 'expo/fetch';
import {detectAirLanguage,localAirTime,airTime,airLanguages} from '../health-mobile/src/air-language.mjs';
import {localAirConversation} from '../health-mobile/src/air-conversation.mjs';
import {streamAirAnswer} from '../health-mobile/src/air-stream.mjs';
import {rememberAirAnswer} from '../health-mobile/src/air-context.mjs';
import {parsePhoneCommand,phoneCommandPreview,executePhoneCommand,pendingAlarm,resolveAlarmFollowUp} from './src/phone-controls.mjs';
import {buildActionPlan,buildSuggestedActionPlan,actionPlanPreview,checkActionPlan,executeActionPlan,PLAN_EXAMPLE} from './src/air-action-plan.mjs';
import {modelPlanRequest,naturalModelAction} from './src/air-plan-schema.mjs';
import {requestWorkflowDraft} from './src/air-plan-client.mjs';
import {airSignIn,airDisconnect,airRestoreSession,airSendVerification,airVerifyCode,origin} from './src/api';
import {activeAccount,validSession,deviceOnlySession} from './src/auth-session.mjs';
import {useAirUpdate} from './src/use-air-update';
import {createVeylqonMessenger,isVeylqonMessageIntent,parseVeylqonMessage} from './src/veylqon-message.mjs';
import Silk from './src/Silk';
import AirDocumentWorkspace from './src/air-document-workspace';
import AirNotifications from './src/air-notifications';
import {notificationIntent} from './src/air-notification-intent.mjs';
import OwnerVoiceSettings,{setOwnerVoiceAccount,ownerVoiceModule} from '../health-mobile/src/owner-voice-settings';
import {COMMAND_MODE_LABEL,COMMAND_MODE_DISCLOSURE,commandModeState,commandActionGate} from './src/command-mode.mjs';
import {preferenceStorageKey,nonceFromUrl,serviceFromUrl,validNonce,healthReview,spokenText,tacticalActionReply} from './src/standalone-model.mjs';
import {naturalRequest} from './src/air-natural.mjs';
import {boundedCloudAnswer,offlineFallback,offlineHelp} from './src/air-offline-model.mjs';
import {optionalLocalAnswer,optionalLocalWorkflow,offlineModelStatus,downloadOfflineModel} from './src/air-offline-runtime';
import {OfflineModelPanel,OfflineTextPanel} from './src/air-offline-ui';
import {localAgentTool,wantsAgent,lifeTaskCommand} from './src/agent-tools.mjs';
import {localFollowUp,localUtility,rememberLocalNumber,deviceStatusRequest,readDeviceStatus} from './src/air-local-context.mjs';
import {getNetwork,cloudAvailable,canAutoPrepare} from './src/air-auto-routing.mjs';
import {memoryCommand,validateNotes,changeNotes,noteStorageKey} from './src/air-memory.mjs';
import {researchRequest,lookupPublicReference} from './src/air-research.mjs';
import {streamAirAgent,agentAvailability,readPendingLifeTasks,createReviewedLifeTask,executeReviewedPythonDraft} from './src/agent-client.mjs';

const bridge=NativeModules.AirWake;
const phone=NativeModules.AirPhoneControls;
const modelBridge=NativeModules.AirLocalModel;
const assistantRole=NativeModules.AirAssistantRole;
const defaultLocal=()=>({language:'en',setupComplete:false,health:false,cloud:false,cloudContext:false,agent:false,offlineModel:false,offlineText:false,deviceOffline:false,autoPrepare:false,lastAutoModelAttempt:0,pythonExecution:false,lifeRead:false,lifeWrite:false,veylqonMessageUser:false});
const inboxMessenger=createVeylqonMessenger({origin,fetcher:streamingFetch});
const KEY='veylqon-air-local-v1';
const LOGIN='veylqon-air-login-v1';
const scopes=[['browser','Web and Maps handoffs','Open an explicitly requested HTTPS website, search words in your browser, or a Maps search. AIR does not read pages, tabs or your location.'],['volume','Media volume','Set your media volume only when you explicitly request a percentage.'],['alarm','Alarms and timers','Create alarms and timers on your phone.'],['launch','Open named apps','Open explicitly requested supported apps and Android settings screens; AIR does not modify settings.'],['media','Music controls','Search by song name in a compatible installed music app, or request play, pause or skip. AIR does not access the music library itself.'],['message','Message drafts','Review exact recipient and text; AIR only opens a composer. You send it.'],['deviceStatus','Read phone status','Read battery charge, media volume, available RAM and internal storage when you ask. No model upload.']];
// Parent VEYLQON neutral surfaces; crimson is reserved for primary actions and live status.
const AIR_THEME=Object.freeze({bg:'#151B20',card:'#1E272D',line:'#35434B',text:'#F5F7FF',muted:'#A8B5BB',accent:'#FF8992',primary:'#BA2C3D',selected:'#33262B',icon:'#41282E',warning:'#F3C5A2'});
const styles=StyleSheet.create({
 root:{flex:1,backgroundColor:AIR_THEME.bg},
 body:{padding:18,gap:14,paddingBottom:36},
 header:{paddingHorizontal:18,paddingVertical:12,borderBottomWidth:1,borderColor:AIR_THEME.line,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
 brand:{flexDirection:'row',alignItems:'center',gap:10,flexShrink:1},
 brandMark:{width:42,height:42,borderRadius:13,borderWidth:1,borderColor:AIR_THEME.line,backgroundColor:AIR_THEME.card,alignItems:'center',justifyContent:'center'},
 brandName:{fontSize:24,letterSpacing:1,fontWeight:'800',color:AIR_THEME.text},
 brandByline:{fontSize:10,letterSpacing:1.4,fontWeight:'700',color:AIR_THEME.muted},
 status:{flexShrink:1,borderWidth:1,borderColor:AIR_THEME.line,borderRadius:14,paddingHorizontal:10,paddingVertical:8,flexDirection:'row',alignItems:'center',gap:7},
 statusDot:{width:8,height:8,borderRadius:4,backgroundColor:AIR_THEME.accent},
 statusText:{fontSize:10,fontWeight:'800',letterSpacing:.2,color:AIR_THEME.muted,flexShrink:1},
 title:{color:AIR_THEME.text,fontSize:24,fontWeight:'800',letterSpacing:-.3},
 heroTitle:{fontSize:30,fontWeight:'800',letterSpacing:-.65,color:AIR_THEME.text},
 eyebrow:{color:AIR_THEME.accent,fontSize:11,fontWeight:'800',letterSpacing:1.55},
 muted:{color:AIR_THEME.muted,fontSize:13,lineHeight:19},
 text:{color:'#E9EDF1',fontSize:16,lineHeight:22},
 panel:{backgroundColor:AIR_THEME.card,padding:16,borderRadius:20,gap:10,borderColor:AIR_THEME.line,borderWidth:1},
 hero:{backgroundColor:AIR_THEME.card,borderColor:AIR_THEME.line,borderWidth:1,borderRadius:24,padding:17,alignItems:'center',gap:10},
 button:{borderRadius:12,paddingVertical:13,paddingHorizontal:15,minHeight:46,justifyContent:'center',backgroundColor:AIR_THEME.primary},
 buttonLabel:{color:'#FFFFFF',fontSize:15,fontWeight:'700',textAlign:'center'},
 row:{flexDirection:'row',gap:12,alignItems:'center',justifyContent:'space-between'},
 input:{minHeight:48,backgroundColor:AIR_THEME.bg,padding:12,borderRadius:12,borderWidth:1,borderColor:'#52616A',color:AIR_THEME.text,fontSize:16},
 warning:{color:AIR_THEME.warning,fontSize:14,lineHeight:20},
 nav:{flexDirection:'row',borderTopWidth:1,borderColor:AIR_THEME.line,backgroundColor:AIR_THEME.card,paddingVertical:8,paddingHorizontal:5},
 navItem:{flex:1,alignItems:'center',minHeight:50,justifyContent:'center',gap:3,padding:4},
 modeCard:{flexDirection:'row',alignItems:'center',padding:12,borderRadius:15,gap:11,borderWidth:1,borderColor:AIR_THEME.line,backgroundColor:AIR_THEME.bg,minHeight:72},
 chip:{minHeight:42,paddingHorizontal:12,paddingVertical:10,borderRadius:12,borderWidth:1,borderColor:AIR_THEME.line,justifyContent:'center'}
});
const Glyph=({symbol,size=19})=><Text accessible={false} style={{color:AIR_THEME.accent,fontSize:size,fontWeight:'700'}}>{symbol}</Text>;
const Card=({label,detail,status,icon,onPress,selected=false})=><Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected}} onPress={onPress} style={[styles.panel,{flexDirection:'row',alignItems:'center',padding:14,borderColor:selected?AIR_THEME.accent:AIR_THEME.line,backgroundColor:selected?AIR_THEME.selected:AIR_THEME.card}]}>
 <View style={{width:42,height:42,borderRadius:13,backgroundColor:AIR_THEME.icon,alignItems:'center',justifyContent:'center'}}><Glyph symbol={icon}/></View><View style={{flex:1,gap:5}}><Text style={[styles.text,{fontWeight:'700'}]}>{label}</Text><Text style={styles.muted}>{detail}</Text>{!!status&&<Text style={{color:AIR_THEME.accent,fontSize:10,fontWeight:'800',letterSpacing:.35}}>{status}</Text>}</View><Glyph symbol={selected?'✓':'›'}/></Pressable>;
const Button=({label,onPress,disabled=false,secondary=false})=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[styles.button,secondary&&{backgroundColor:AIR_THEME.bg,borderWidth:1,borderColor:AIR_THEME.line},disabled&&{opacity:.55}]}><Text style={[styles.buttonLabel,secondary&&{color:AIR_THEME.text}]}>{label}</Text></Pressable>;
// No platform permissions are granted by this component. The parent owns each mode transition.
function AirOperatingModes({selected,commandModeInfo,busy,onStandby,onCompanion,onCommand}){
 const commandActive=commandModeInfo?.active===true;
 const commandReady=commandModeInfo?.canActivate===true;
 const commandBadge=commandActive?'ACTIVE':commandReady?'READY':'SETUP REQUIRED';
 const options=[
  ['standby','○','Standby','Microphone off; use typed questions if available.',onStandby],
  ['companion','◉','Companion','Talk with AIR and choose foreground or background wake.',onCompanion],
  ['command','⌘','Command Mode',commandActive?'Active. Tap to exit Command Mode.':commandReady?'Tap to activate the separately allowed Android actions after the required reviews.':commandModeInfo?.reason||'Set up your owner voice and choose individual Android permissions.',onCommand]
 ];
 return <View style={styles.panel}><Text style={styles.eyebrow}>OPERATING MODES</Text>
  {options.map(([key,icon,label,detail,action])=><Pressable key={key} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:selected===key,disabled:busy}} disabled={busy} onPress={action} style={[styles.modeCard,selected===key&&{backgroundColor:AIR_THEME.selected,borderColor:AIR_THEME.accent},busy&&{opacity:.65}]}>
    <View style={{height:38,width:38,borderRadius:11,backgroundColor:AIR_THEME.icon,alignItems:'center',justifyContent:'center'}}><Glyph symbol={icon}/></View>
    <View style={{flex:1,gap:3}}><View style={{flexDirection:'row',alignItems:'center',gap:6,flexWrap:'wrap'}}><Text style={[styles.text,{fontWeight:'700'}]}>{label}</Text>{key==='command'&&<Text style={{color:AIR_THEME.accent,fontSize:10,fontWeight:'800'}}>{commandBadge}</Text>}</View><Text style={styles.muted}>{detail}</Text></View>
    <Glyph symbol={selected===key?'✓':'›'}/>
  </Pressable>)}
  <Text style={styles.muted}>AIR acts only through controls you explicitly allow. Command Mode is not unrestricted screen control.</Text>
 </View>;
}
function AirHeader({status,active=false}){
 return <View style={styles.header}><View style={styles.brand}><View style={styles.brandMark}><Glyph symbol="◉" size={25}/></View><View><Text style={styles.brandName}>AIR</Text><Text style={styles.brandByline}>VEYLQON</Text></View></View>
 <View style={styles.status} accessibilityLiveRegion="polite"><View style={[styles.statusDot,!active&&{backgroundColor:AIR_THEME.muted}]}/><Text style={styles.statusText}>{status}</Text></View></View>;
}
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
 const [sourceService,setSourceService]=useState(null);
 const [typed,setTyped]=useState(false),[setupMode,setSetupMode]=useState('in_app');
 const [tab,setTab]=useState('AIR'),[setupStep,setSetupStep]=useState(1),[settingsSection,setSettingsSection]=useState('Permissions'),[sessionTurns,setSessionTurns]=useState([]);
 const lastUnclear=useRef(''),localNumber=useRef(null),alarmContext=useRef(null);
 const [publicReferences,setPublicReferences]=useState(null);
 const [notificationDraft,setNotificationDraft]=useState(null);
 const [diag,setDiag]=useState({}),[prefs,setPrefs]=useState({}),[mode,setMode]=useState('off'),[settings,setSettings]=useState(false);
 const [local,setLocal]=useState(defaultLocal),[login,setLogin]=useState(null),[loaded,setLoaded]=useState(false),[error,setError]=useState('');
 const account=loaded?activeAccount(origin,login):'', ownerAccount=account;
 const [ownerStatus,setOwnerStatus]=useState(null),[modeChanging,setModeChanging]=useState(false);
 const modeChangeLock=useRef(false);
 const commandModeInfo=commandModeState(account,ownerStatus);
 const localKey=account?preferenceStorageKey(origin,login.user.id):'';
 const [busy,setBusy]=useState(false),[speaking,setSpeaking]=useState(false),[draft,setDraft]=useState(''),[answer,setAnswer]=useState(''),[heard,setHeard]=useState('');
 const [planProgress,setPlanProgress]=useState(null),planVisible=useRef(false);
 const [artifact,setArtifact]=useState(null),[agentState,setAgentState]=useState('not-checked'),[executionResult,setExecutionResult]=useState(null);
 const [assistantStatus,setAssistantStatus]=useState({});
 const [ownerPracticeToken,setOwnerPracticeToken]=useState(null),[username,setUsername]=useState(''),[password,setPassword]=useState('');
 const [voicePreviewNotice,setVoicePreviewNotice]=useState('');
 const [authBusy,setAuthBusy]=useState(false),[code,setCode]=useState(''),[authNotice,setAuthNotice]=useState('');
 const authLock=useRef(false),cachedSession=useRef(null);
 const autoInstall=useRef(null),recheckAt=useRef(0),[modelPreparation,setModelPreparation]=useState('');
 const [offlineMode,setOfflineMode]=useState(null);
 const localModelHistory=useRef([]),cloudRetryAt=useRef(0);
 const modelHistory=useRef([]),modelVoiceConversation=useRef(false),lastPhase=useRef('off');
 const mounted=useRef(true),busyRef=useRef(false),context=useRef(null),seen=useRef(new Set()),abort=useRef(null);
 context.current={local,login,loaded,account,localKey};
 useEffect(()=>{setOwnerStatus(null);if(loaded)setOwnerVoiceAccount(ownerAccount).catch(()=>{});return()=>{if(ownerAccount)ownerVoiceModule?.cancelCapture(ownerAccount).catch(()=>{});}},[ownerAccount,loaded]);
 const fail=e=>{if(mounted.current)setError(e?.message||String(e||'AIR could not complete the request'))};
 const refresh=useCallback(async()=>{
  if(!mounted.current||!bridge||!account||context.current.account!==account)return;
  try{const d=await bridge.diagnostics(account);if(mounted.current&&context.current.account===account){setDiag(d);setMode(d.mode||'off');if(['greeting','command','followup'].includes(d.phase))setTab('Session');if(modelVoiceConversation.current&&lastPhase.current!==d.phase&&(d.phase==='wake'||d.phase==='off')){modelHistory.current=[];localModelHistory.current=[];localNumber.current=null;alarmContext.current=null;setPublicReferences(null);setSessionTurns([])};lastPhase.current=d.phase||'off'}}catch(e){fail(e)}
  try{const p=await phone?.getPermissions();if(mounted.current&&p&&context.current.account===account)setPrefs(p)}catch{}
  try{const o=await ownerVoiceModule?.status(account);if(mounted.current&&context.current.account===account)setOwnerStatus(o||null)}catch{if(mounted.current&&context.current.account===account)setOwnerStatus(null)}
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
  if(!account||context.current.account!==account||context.current.localKey!==localKey)throw Error('Account changed. Open AIR settings again.');
  const next={...context.current.local,[k]:v};
  if(k==='cloud'||k==='agent')cloudRetryAt.current=0;
  if((k==='cloud'||k==='cloudContext'||k==='agent'||k==='offlineModel'||k==='pythonExecution'||k==='lifeRead'||k==='lifeWrite')&&!v){setArtifact(null);setExecutionResult(null);modelHistory.current=[];localModelHistory.current=[];abort.current?.abort();bridge?.stopReply().catch(()=>{});bridge?.sleepConversation(account).catch(()=>{})}
  // Revocation takes effect before storage. Failed enable stays disabled.
  if(v===false){context.current.local=next;if(mounted.current)setLocal(next)}
  const key=context.current.localKey;if(!key)throw Error('Invalid account preferences');await saveSecure(key,next);if(context.current.localKey===key){context.current.local=next;if(mounted.current)setLocal(next);}
 }
 async function changeCommandMode(active){
  if(!account||busyRef.current||modeChangeLock.current||!ownerVoiceModule||!bridge||AppState.currentState!=='active')return false;
  modeChangeLock.current=true;setModeChanging(true);
  const wanted=active===true;
  let paused=false;
  try{
   if(wanted){
    const current=commandModeState(account,await ownerVoiceModule.status(account));
    if(!current.canActivate){setError(current.reason);openSettings('Voice');return;}
    if(!await ask(COMMAND_MODE_LABEL,COMMAND_MODE_DISCLOSURE))return;
   }
   if(context.current.account!==account||AppState.currentState!=='active')return;
   abort.current?.abort();await bridge.stopReply();await bridge.sleepConversation(account);
   if(await bridge.status()!=='off'){paused=await bridge.suspendWake(account);if(!paused&&wanted)throw Error('Pause the wake microphone before entering Command Mode.')}
   const result=await ownerVoiceModule.setCommandMode(account,wanted);
   if(context.current.account!==account)return;
   const status=await ownerVoiceModule.status(account);
   if(context.current.account!==account)return;
   setOwnerStatus(status);
   if(result?.status!=='saved'||commandModeState(account,status).active!==wanted)throw Error(wanted?'Command Mode could not activate; verify profile and device credential.':'Command Mode could not disarm. Turn wake off and try again.');
   setError('');return true;
  }catch(e){fail(e);return false}
  finally{modeChangeLock.current=false;if(mounted.current)setModeChanging(false);if(paused&&context.current.account===account)await bridge.resumeWake(account).catch(()=>false);await refresh();await arm()}
 }
 async function wakeMode(next){
  setError('');
  if(!bridge){fail('Native AIR wake engine missing');return false}
  try{
   if(next!=='off'){
    if(!await ask('Enable AIR microphone?',next==='background'?'AIR continuously checks for your selected wake phrase locally while active in the background, even after you swipe AIR from Recent apps if Android keeps the service running. The microphone service shows an ongoing notification; use its Turn off action or AIR settings to stop listening. Force stop and Android active-app Stop still stop AIR. Once awakened, AIR listens for follow-up questions until you stop speaking, or 90 seconds of inactivity. Say “go to sleep” or remain silent to end the conversation. Conversations are not stored; only separately confirmed private notes are saved.':'AIR checks for wake phrases only when AIR is visible. After wake it listens until you stop speaking, or 90 seconds of inactivity; say “go to sleep” or remain silent to end the conversation.'))return false;
    if(await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)!==PermissionsAndroid.RESULTS.GRANTED)throw Error('Microphone permission was not granted.');
    if(Platform.Version>=33&&await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)!==PermissionsAndroid.RESULTS.GRANTED)throw Error('Allow notifications for the visible microphone service.');
   }
   if(context.current.account!==account||!context.current.loaded)return false;
   await bridge.setPreference(account,next);
   if(next==='off'){modelHistory.current=[];localModelHistory.current=[];localNumber.current=null;alarmContext.current=null;setPublicReferences(null);abort.current?.abort();await bridge.stopReply();await bridge.stop();if(ownerVoiceModule)await ownerVoiceModule.setCommandMode(account,false).catch(()=>null)}
   await refresh();
   if(next!=='off')await arm();
   return true;
  }catch(e){fail(e);return false}
 }
 async function overlay(){
  try{
   if(diag.overlay){await bridge.setOverlayPreference(account,false)}
   else if(!diag.overlayGranted){await bridge.openOverlaySettings();setError('Enable Display over other apps for VEYLQON AIR, then return and tap Enable Floating AIR. Halo is hidden while asleep.')}
   else await bridge.setOverlayPreference(account,true);
   await refresh();
  }catch(e){fail(e)}
 }
 async function policy(k,v){
  if(k==='onlineSpeech'&&v&&!await ask('Android speech service','Your speech will be handled by the Android recognizer, which may send audio to its provider. Offline recognition remains the first choice. Enable this fallback?'))return;
  if(k==='bareWake'&&v&&!await ask('Enable “AIR” and “wake up” alone?','These short phrases can trigger in ordinary conversation or words sounding like AIR. They only wake listening, never execute a command. Wait for AIR to acknowledge before speaking. You can disable them here.'))return;
  try{await bridge.setRecognitionPolicy(account,k==='onlineSpeech'?v:!!diag.onlineSpeech,k==='bareWake'?v:!!diag.bareWake,'');await refresh()}catch(e){fail(e)}
 }
 async function sensitivity(v){
  if(v&&!await ask('Enhanced wake sensitivity','This may help short wake phrases but may also wake from ordinary speech. It does not verify the speaker. Enable experimentally?'))return;
  try{if(!await bridge.setSensitiveWake(account,v))throw Error('Wake sensitivity could not be changed.');await refresh()}catch(e){fail(e)}
 }
 async function chooseLanguage(language){
  try{await bridge.setSpeechLanguage(account,language);await setLocalField('language',language)}catch(e){fail(e)}
 }
 async function speech(text,language='en'){
  if(!text||AppState.currentState!=='active'||!bridge)return false;
  setSpeaking(true);
  try{return await bridge.speakReply(account,spokenText(text),airLanguages[language]||'en-IN')}finally{if(mounted.current)setSpeaking(false)}
 }
 async function run(raw,voiceTurn=false,verifiedOwner=false){
  if(authLock.current||modeChangeLock.current||!raw||!account||context.current.account!==account||!context.current.loaded||busyRef.current||!mounted.current||AppState.currentState!=='active')return;
  const build=await bridge?.diagnostics(account).catch(()=>null);
  if(!build||build.ownerTest!==false&&(!voiceTurn||verifiedOwner!==true)){
   setError("OwnerTest accepts only verified spoken commands. Enroll your voice in settings.");
   if(voiceTurn)await bridge?.completeVoiceTurn(account,false).catch(()=>false);
   return;
  }
  if(busyRef.current||!mounted.current||context.current.account!==account||!context.current.loaded||AppState.currentState!=='active')return;
  modelVoiceConversation.current=voiceTurn;
  const fullRaw=raw.trim();
  const natural=naturalRequest(fullRaw);
  const refineRequested=/^agent:\s*refine this draft(?:[: ]|$)/i.test(fullRaw);
  const refineArtifact=refineRequested?artifact:null;
  const inboxIntent=isVeylqonMessageIntent(fullRaw);
  const privateNote=!inboxIntent?memoryCommand(fullRaw):null;
  const notificationRequest=!inboxIntent&&!privateNote?notificationIntent(fullRaw):null;
  const researchIntent=!inboxIntent&&!privateNote?researchRequest(fullRaw):null;
  const earlierNumber=localNumber.current;const priorAlarm=alarmContext.current;localNumber.current=null;alarmContext.current=null;setPublicReferences(null);
  raw=(natural.text||fullRaw).slice(0,1200);
  setTab('Session');
  busyRef.current=true;setBusy(true);setHeard(privateNote?'Private local note or briefing':notificationRequest?'Notification request (private draft)':inboxIntent?'VEYLQON inbox message (private draft)':raw);setAnswer('');setArtifact(null);setExecutionResult(null);setError('');setPlanProgress(null);planVisible.current=false;
  const controller=new AbortController();abort.current=controller;
  let didSuspend=false;
  let keepListening=voiceTurn;
  const live=()=>mounted.current&&context.current.account===account&&context.current.loaded&&!controller.signal.aborted&&AppState.currentState==='active';
  let routeNetwork;
  const networkReady=async()=>{if(!routeNetwork)routeNetwork=await getNetwork(modelBridge);return live()&&(routeNetwork.known!==true||routeNetwork.internet)};
  const onlineModel=async()=>{await networkReady();return live()&&cloudAvailable({consent:context.current.local.cloud,token:context.current.login?.token,network:routeNetwork,backoff:cloudRetryAt.current})};
  let replyLanguage=detectAirLanguage(raw,context.current.local.language==='en'?'auto':context.current.local.language);
  async function reply(text){if(live()){setAnswer(text);if(!privateNote&&!notificationRequest&&!inboxIntent&&!researchIntent&&localAgentTool(raw))setSessionTurns(old=>[...old,{request:fullRaw,reply:text}].slice(-8));await speech(text,replyLanguage)}}
  async function protectedAction({speak=true}={}){
   if(!live())return false;
   const status=await ownerVoiceModule?.status(account).catch(()=>null);
   const gate=commandActionGate({account,expectedAccount:context.current.account,status,voiceTurn,verifiedOwner,foreground:live(),ownerTest:build.ownerTest});
   if(!gate.allowed&&speak&&live())await reply(gate.reason);
   return live()&&gate.allowed;
  }
  async function fallback({onlineFailed=false,partial=false}={}){
   if(!live())return;
   const known=offlineHelp(fullRaw,replyLanguage);
   if(known){await reply(known);return;}
   if(context.current.local.offlineModel===true&&!refineRequested){
    if(onlineFailed)await speech(partial?'The online reply was interrupted. I will try on this device.':'I will try on this device, sir.',replyLanguage);
    if(!live())return;
    setAnswer('Checking the on-device model…');
    const text=await optionalLocalAnswer(raw,{signal:controller.signal,language:replyLanguage,history:localModelHistory.current});
    if(!live())return;
    if(text&&context.current.local.offlineModel===true){
     localModelHistory.current=rememberAirAnswer(localModelHistory.current,raw,text);
     const display='On-device answer · may be inaccurate\n'+text;
     setAnswer(display);setSessionTurns(old=>[...old,{request:fullRaw,reply:display}].slice(-8));
     await speech(text,replyLanguage);lastUnclear.current='';return;
    }
   }
   await reply(offlineFallback(fullRaw,lastUnclear.current,replyLanguage,{onlineFailed,partial,installed:context.current.local.offlineModel===true}));
   lastUnclear.current=fullRaw.trim().toLowerCase();
  }
  try{
   if(await bridge?.status()!=='off'){
    didSuspend=voiceTurn?await bridge.holdVoiceTurn(account):await bridge.suspendWake(account);if(!didSuspend)throw Error('Wake microphone could not pause safely. Try again.');
   }
   if(!live())return;
   if(privateNote){
    if(!await protectedAction())return;
    // Explicit local note commands never fall through to a cloud/model route.
    setDraft(''); modelHistory.current=[]; localModelHistory.current=[];
    if(privateNote.kind==='invalid'){await reply('Say “remember travel as bring my ticket”, “recall travel” or “show my saved notes”. Do not store passwords or other secrets.');return;}
    const key=noteStorageKey(localKey);
    const notes=validateNotes(await loadSecure(key,[]));
    if(!live())return;
    if(privateNote.kind==='briefing'){
      const lines=[airTime(replyLanguage),new Intl.DateTimeFormat(airLanguages[replyLanguage]||'en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date())];
      try{if((await phone?.getPermissions())?.deviceStatus===true&&live())lines.push(await readDeviceStatus(phone,'battery',account));}catch{}
      if(!live())return;
      lines.push(notes.length?notes.length+' private note'+(notes.length===1?'':'s')+' saved on this device.':'No private notes saved yet.');
      await reply(lines.join('\n'));return;
    }
    if(privateNote.kind==='list'){
      // List note labels only; revealing content requires an exact recall.
      await reply(notes.length?'Saved notes: '+notes.map(n=>n.label).join(', ')+'. Say recall followed by a note name.':'No private notes saved.');return;
    }
    const previous=notes.find(n=>n.label===privateNote.label);
    if(privateNote.kind==='recall'){await reply(previous?previous.value:'No note saved with that name.');return;}
    if(privateNote.kind==='delete'&&!previous){await reply('No note saved with that name.');return;}
    const removing=privateNote.kind==='delete';
    if(!await ask(removing?'Delete local note?':previous?'Replace local note?':'Save local note?',removing?'Delete “'+privateNote.label+'” from this device?':'Name: '+privateNote.label+'\nNote: '+privateNote.value+'\n\nPrivate to your signed-in account on this device. Do not store secrets. No model upload.')){if(live())await reply('Cancelled, sir.');return;}
    if(!live()||context.current.localKey!==localKey||!await protectedAction())return;
    const next=changeNotes(notes,privateNote,{confirmed:true});
    await saveSecure(key,next);
    if(live())await reply(removing?'Deleted that note, sir.':'Saved that note locally, sir.');
    return;
   }
   if(notificationRequest){
    if(!await protectedAction())return;
    // Notification text and draft stay local, never enter model planning.
    keepListening=false;setDraft('');
    if(!NativeModules.AirNotifications){await reply('Notification access is not included in this standard AIR build, sir. Open your messaging app to respond.');return;}
    setNotificationDraft(notificationRequest);
    setSettingsSection('Notifications');setSettings(true);
    await reply('Open the notification assistant and select the exact conversation, sir. Review the message before sending.');
    return;
   }
   // Public reference lookups are separate from model answers and never
   // become tool results or conversation history. Exact query approval first.
   if(researchIntent){
    const query=researchIntent.query;
    if(!query){await reply('Please give a short public topic to look up in Wikipedia. Private accounts, secrets, addresses and links are not supported.');return;}
    const token=context.current.login?.token;
    const queryLive=()=>live()&&!!token&&context.current.login?.token===token&&activeAccount(origin,context.current.login)===account;
    if(!queryLive())return;
    if(!await ask('Look up this public topic?','Send this exact text to the VEYLQON public reference endpoint, which searches Wikipedia?\n\n'+query+'\n\nYour VEYLQON session authenticates the request; Wikipedia receives no account details, files, history or device status. This is only a public encyclopedia lookup, not general web search.')||!queryLive()){
     if(queryLive())await reply('Lookup cancelled, sir.');return;
    }
    setAnswer('Looking up public Wikipedia references…');
    const cue=queryLive()?speech('Checking public references, sir.',replyLanguage).catch(()=>false):Promise.resolve(false);
    try{
     const result=await lookupPublicReference({origin,token,query,language:replyLanguage,confirmed:true,signal:controller.signal,fetcher:streamingFetch});
     await cue;
     if(queryLive()){
      setPublicReferences(result);
      await reply(result.results.length?'I found '+result.results.length+' public reference'+(result.results.length===1?'':'s')+', sir. Open the source links to verify the excerpts.':'No matching Wikipedia references, sir.');
     }
    }catch(error){await cue;if(queryLive())await reply(error?.message||'Public reference search is unavailable, sir.');}
    return;
   }
   // Build a finite workflow from an explicit human request. A separate
   // model draft path may propose typed data, never executable text. Both
   // preflight every granted scope and require exact review before actions.
   let modelText=fullRaw;
   let requestedModel=!inboxIntent?modelPlanRequest(modelText):null;
   let localDraftUsed=false;
   let proposed=!inboxIntent&&!requestedModel?buildActionPlan(fullRaw):null;
   // Do not route supported local requests, clarifications, messages or
   // private data to the model. Unhandled explicit action requests may
   // offer an online draft, with the same two independent confirmations.
   if(!inboxIntent&&!requestedModel&&!proposed&&natural.kind==='command'&&!parsePhoneCommand(raw)&&!healthReview(raw)&&!lifeTaskCommand(raw)&&((context.current.local.cloud===true&&context.current.local.agent===true&&Date.now()>=cloudRetryAt.current)||context.current.local.offlineModel===true)){
    const candidate=naturalModelAction(fullRaw);
    if(candidate){modelText=candidate;requestedModel=modelPlanRequest(modelText);}
   }
   if(requestedModel){
    keepListening=false;modelHistory.current=[];
    if(!requestedModel.goal){await reply('Sir, tell me the goal after “plan a workflow to”. No request was sent.');return;}
    const token=context.current.login?.token;
    const accountLive=()=>live()&&context.current.login?.token===token&&activeAccount(origin,context.current.login)===account;
    const draftLive=()=>accountLive()&&!!token&&context.current.local.cloud===true&&context.current.local.agent===true;
    const localDraftLive=()=>accountLive()&&context.current.local.offlineModel===true;
    if(!draftLive()&&!localDraftLive()){await reply('Workflow suggestions need the connected Agent or optional on-device model. I can still review explicit supported steps joined by then. No actions were taken.');return;}
    let suggestion=null,draftApproved=false;
    if(draftLive()&&await onlineModel()){
      draftApproved=await ask('Draft a workflow online?','Send only your current request to the configured VEYLQON model?\n\nGoal: '+requestedModel.goal+'\n\nNo conversation history, tasks, files, screen or permissions are sent. A suggestion does not run until you review and separately approve every exact step.');
      if(!draftApproved||!draftLive()){if(live())await reply('Workflow draft cancelled, sir. No actions were taken.');return;}
      planVisible.current=true;setAnswer('Preparing a model-suggested workflow…');
      try{suggestion=await requestWorkflowDraft({origin,token,text:modelText,language:replyLanguage,confirmed:true,signal:controller.signal,fetcher:streamingFetch})}
      catch(e){planVisible.current=false;if(!accountLive())return;cloudRetryAt.current=Date.now()+30000;}
      if(suggestion&&!draftLive()){planVisible.current=false;return;}
    }
    if(!suggestion&&localDraftLive()){
      draftApproved=await ask('Draft a workflow on this device?','Use the installed local AIR model for this goal?\n\n'+requestedModel.goal+'\n\nNo model upload. Review every step before execution.');
      if(!draftApproved||!localDraftLive()){if(live())await reply('Workflow draft cancelled, sir. No actions were taken.');return;}
      planVisible.current=true;setAnswer('Preparing a local model suggestion…');
      suggestion=await optionalLocalWorkflow(requestedModel.goal,{signal:controller.signal,language:replyLanguage});
      if(!localDraftLive()){planVisible.current=false;return;}
      localDraftUsed=true;
    }
    if(!suggestion){planVisible.current=false;if(live())await reply('I could not prepare a supported workflow suggestion. Try explicit steps joined by then. No action was taken.');return;}
    if(suggestion.kind==='clarify'){planVisible.current=false;await reply('Workflow needs clarification: '+suggestion.question);return;}
    proposed=buildSuggestedActionPlan(suggestion,{modelConsent:draftApproved});
   }
   if(proposed){
    keepListening=false;modelHistory.current=[];
    if(proposed.error){planVisible.current=false;await reply(proposed.error);return;}
    const plan=proposed.plan,session=context.current.login,token=session?.token,isSuggestion=plan.source==='model-suggestion';
    const protectedPlan=plan.steps.some(step=>step.scope!=null);
    if(protectedPlan&&!await protectedAction()){planVisible.current=false;return;}
    const planOutputAllowed=()=>planVisible.current&&mounted.current&&context.current.loaded&&context.current.account===account&&AppState.currentState==='active'&&context.current.login?.token===token&&activeAccount(origin,context.current.login)===account;
    const planLive=()=>planOutputAllowed()&&!controller.signal.aborted&&(!isSuggestion||(localDraftUsed?context.current.local.offlineModel===true:context.current.local.cloud===true&&context.current.local.agent===true));
    const hasScope=async scope=>{
     if(!planLive()||!await protectedAction({speak:false}))return false;
     if(['lifeRead','lifeWrite','health'].includes(scope))return context.current.local[scope]===true&&(scope==='health'||!!token&&await networkReady());
     const enabled=await phone?.getPermissions();
     return planLive()&&enabled?.[scope]===true;
    };
    const progress=value=>{if(planOutputAllowed()){setPlanProgress({...value,source:isSuggestion?(localDraftUsed?'Local model suggestion':'Model suggestion'):'Direct request'});setAnswer(value.message)}};
    planVisible.current=true;
    progress({status:'review',message:isSuggestion?'Review the model suggestion carefully. No steps have run.':'Review the requested workflow. No steps have run.',entries:plan.steps.map(s=>({label:s.label,detail:s.detail,status:'pending'}))});
    const ready=await checkActionPlan(plan,{live:planLive,hasScope});
    if(!ready.ok){progress({status:'blocked',message:ready.message,entries:plan.steps.map(s=>({label:s.label,detail:s.detail,status:'skipped'}))});if(planLive())await speech(ready.message,replyLanguage);return;}
    const approved=await ask((isSuggestion?'Review model suggestion · ':'Review ')+plan.steps.length+' steps',(isSuggestion?'This is a model suggestion, not an executed or verified plan. Compare every detail to your request.\n\n':'')+actionPlanPreview(plan)+'\n\nRun these exact steps now? AIR stops on a failure, permission change, leaving the app or cancellation. Completed steps are not reversed.');
    if(!approved||!planLive()){
     if(planOutputAllowed()){progress({status:'cancelled',message:'Workflow cancelled. No steps were executed.',entries:plan.steps.map(s=>({label:s.label,detail:s.detail,status:'skipped'}))});if(planLive())await speech('Workflow cancelled, sir.',replyLanguage)}
     return;
    }
    const perform=async step=>{
     if(!planLive()||step.scope!=null&&!await protectedAction({speak:false}))throw Object.assign(Error('Cancelled before step; command mode, owner voice or session changed'),{notSent:true});
     if(step.kind==='time')return {ok:true,detail:airTime(replyLanguage)};
     if(step.kind==='calculation')return {ok:true,detail:step.answer};
     if(step.kind==='task-list'){
      const result=await readPendingLifeTasks({origin,token,fetcher:streamingFetch,signal:controller.signal});
      return {ok:true,detail:(result.tasks.map(t=>t.title+(t.due?' · due '+t.due:'')+' · '+t.status).join('\n')||'No pending tasks in the checked list.')+(result.more?'\nMore tasks may be available in Life OS.':'')};
     }
     if(step.kind==='task-create'){
      const created=await createReviewedLifeTask({origin,token,title:step.title,confirmed:true,fetcher:streamingFetch,signal:controller.signal});
      return {ok:true,detail:'Task created: '+created.title};
     }
     if(step.kind==='health')return await bridge.openHealthReviewForAccount(account,step.review)===true?{ok:true,detail:'Health review requested. Confirm any workout change in Health.'}:{ok:false,detail:'Health review could not open.'};
     if(step.kind==='device'){
      const result=String(await executePhoneCommand(phone,step.command,{confirmed:true,expectedAccount:account}));
      // Native returns clear request/failure text, not proof of execution.
      return {ok:/^Requested /.test(result)||step.command.type==='volume'&&/^Media volume confirmed at [0-9]+ percent\.$/.test(result),detail:result};
     }
     throw Object.assign(Error('Unsupported plan step'),{notSent:true});
    };
    const result=await executeActionPlan(plan,{confirmed:approved,live:planLive,hasScope,perform,onProgress:progress});
    if(planLive())await speech(result.status==='complete'?'Workflow finished, sir. Review the results on screen.':'Workflow stopped, sir. Review the completed and skipped steps on screen.',replyLanguage);
    return;
   }
   if(!inboxIntent&&natural.kind==='clarify'){await reply(natural.reply);return}
   if(natural.kind==='sleep'){keepListening=false;modelHistory.current=[];localModelHistory.current=[];localNumber.current=null;alarmContext.current=null;setPublicReferences(null);setSessionTurns([]);await speech('Copy, sir. Standing down.',replyLanguage);return}
   // Own-account inbox messaging is a separate explicit command, never a model
   // fallback. Do not retain the draft in conversation history or share it with AI.
   if(inboxIntent){
    if(!await protectedAction())return;
    keepListening=false;modelHistory.current=[];
    const command=parseVeylqonMessage(fullRaw);
    if(!command){await reply('Sir, say “send VEYLQON message to @username saying” followed by the exact message.');return}
    const currentSession=context.current.login;
    const allowed=!!currentSession?.user?.id&&context.current.local.veylqonMessageUser===currentSession.user.id;
    if(!currentSession?.token||!allowed||!await networkReady()){await reply('Sir, connect your VEYLQON account and enable the separate inbox messaging permission in settings.');return}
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
     if(!await confirmInboxMessage(prepared.draft)||!live()||!await protectedAction({speak:false})){if(live())await reply('Cancelled, sir.');return}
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
    if(!await protectedAction())return;
    keepListening=false;
    if(!context.current.local.health){await reply('Sir, allow the Health connection in permissions first.');return}
    if(namedHealth.review&&!await ask('Health review',namedHealth.label+'? Health will still ask you to review the requested action.')){await reply('Cancelled, sir.');return}
    if(live()&&context.current.local.health&&await protectedAction()){await bridge.openHealthReview(namedHealth.review);if(live())setAnswer('Opening VEYLQON Health for review.')}
    return;
   }
   const command=resolveAlarmFollowUp(fullRaw,priorAlarm,{account})||parsePhoneCommand(raw);
   if(command){
    if(!await protectedAction())return;
    let action=command;
    if(command.type==='clarify'&&command.scope==='alarm')alarmContext.current=pendingAlarm(raw,{account});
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
      if(!live()||!await protectedAction())return;
      await reply(tacticalActionReply(await executePhoneCommand(phone,action,{confirmed:true,expectedAccount:account})));
    }else await reply(tacticalActionReply(await executePhoneCommand(phone,action,{confirmed:false,expectedAccount:account})));
    return;
   }
   const statusKind=deviceStatusRequest(fullRaw);
   if(statusKind){
    if(!await protectedAction())return;
    try{
     const value=await readDeviceStatus(phone,statusKind,account);
     if(live())await reply(value);
    }catch(error){if(live())await reply(error?.message||'Android could not read that status.')}
    return;
   }
   const utility=localFollowUp(fullRaw,earlierNumber,{account})||localUtility(fullRaw,{language:replyLanguage});
   if(utility){if(live()){localNumber.current=rememberLocalNumber(utility.number,{account});setSessionTurns(old=>[...old,{request:fullRaw,reply:utility.reply}].slice(-8));await reply(utility.reply)}return;}
   if(localAirTime(raw)){await reply(airTime(replyLanguage));return}
   const localAnswer=localAirConversation(raw,replyLanguage);
   if(localAnswer?.reply){
    if(/^(?:(?:hello|hi|hey|wake up)(?: air)?|air(?: wake up)?)[.!]?$/i.test(raw)&&replyLanguage==='en')await reply("Standing by, sir. What do you need?");
    else await reply(/^(what can you do|what can air do|help|how can you help me|show me your commands)$/i.test(raw)?'I can answer simple questions, calculate and follow up on the last numeric result, read permitted battery, RAM, storage or media volume, adjust media volume, keep private notes and give a daily briefing, open approved apps, HTTPS websites and Maps searches, request alarms and timers, search for a named song using your music player, and open Health activity reviews. Say explicit steps joined by then for a reviewed workflow. Ask to research a public topic for a separately approved Wikipedia lookup. With separate permissions I can help with Life OS and use the configured model for complex requests.':localAnswer.reply);
    return;
   }
   const task=lifeTaskCommand(raw);
   if(task){
    if(!await protectedAction())return;
    // Direct user request only, not generated text. A task draft is never sent
    // to the model. Task actions use their own account-scoped permissions.
    const taskToken=context.current.login?.token;
    if(task.kind==='clarify'){await reply(task.reply);return}
    if(task.kind==='list'){
     if(!context.current.local.lifeRead||!taskToken||!await networkReady()){await reply('Sir, enable the separate Life OS read permission in settings first.');return}
     setAnswer('Checking your Life OS tasks…');
     const cue=live()?speech('Checking Life OS, sir.',replyLanguage).catch(()=>false):Promise.resolve(false);
     try{const result=await readPendingLifeTasks({origin,token:taskToken,fetcher:streamingFetch,signal:controller.signal});await cue;if(live()&&context.current.local.lifeRead){
      const display=result.tasks.map(t=>t.title+(t.due?' · due '+t.due:'')+' · '+t.status).join('\n');
      setAnswer(display||'No pending tasks in the checked list.');if(result.more)setAnswer(x=>x+'\nMore tasks may be available in Life OS.');
      await speech(result.tasks.length?'Sir, here are '+result.tasks.length+' pending tasks. Check the full list on screen.':'No pending tasks in the checked list, sir.',replyLanguage);
     }}catch{await cue;if(live())await reply('Life OS tasks are unavailable, sir. Try again.')}
     return;
    }
    keepListening=false;
    if(!context.current.local.lifeWrite||!taskToken||!await networkReady()){await reply('Sir, enable the separate Life OS task creation permission in settings first.');return}
    if(!await ask('Create Life OS task?','Title: '+task.title+'\nPriority: Medium\nStatus: Planned\nNo due date.')){if(live())await reply('Cancelled, sir.');return}
    if(!live()||!context.current.local.lifeWrite||context.current.login?.token!==taskToken||!await protectedAction())return;
    try{const created=await createReviewedLifeTask({origin,token:taskToken,title:task.title,confirmed:true,fetcher:streamingFetch,signal:controller.signal});if(live())await reply('Task created, sir: '+created.title)}
    catch(e){if(live())await reply(e.notSent?'Task not created, sir.':'The task status is uncertain. Check Life OS before retrying, sir.')}
    return;
   }
   const calculated=localAgentTool(raw);
   if(calculated){if(live()&&calculated.kind==='calculation')localNumber.current=rememberLocalNumber(calculated.reply,{account});await reply(calculated.reply);return;}
   const session=context.current.login;
   // The separate Agent mode produces text and virtual code only. Models
   // cannot call phone permissions, open apps, or send messages.
   if(wantsAgent(raw)){
    if(!context.current.local.agent||!await onlineModel()){if(refineRequested){await reply('Code-draft refinement needs the connected Agent. No draft was changed.');return;}if(!context.current.local.offlineModel&&!context.current.local.agent){await reply('Turn on online model answers and AIR Agent for complex code drafts, sir. Local commands and arithmetic still work offline.');return;}await fallback({onlineFailed:Date.now()<cloudRetryAt.current});return;}
    if(refineRequested){
     if(!refineArtifact){await reply('Sir, no recent code draft is available to refine. Generate one first.');return;}
     if(!await ask('Refine this draft?','Send the current draft '+refineArtifact.filename+' and your requested changes to the configured VEYLQON model?')){if(live())setArtifact(refineArtifact);return;}
     if(!live()||!context.current.local.agent||!context.current.local.cloud)return;
    }
    const cue=({en:'Copy, sir. Stand by.',kn:'ಒಂದು ಕ್ಷಣ, ಸರ್.',hi:'एक क्षण, सर।'})[replyLanguage]||'Copy, sir. Stand by.';
    setAnswer(cue);
    const acknowledgment=live()?speech(cue,replyLanguage).catch(()=>false):Promise.resolve(false);
    try{
     const result=await streamAirAgent({fetcher:streamingFetch,origin,token:session.token,text:raw,language:replyLanguage,history:context.current.local.cloudContext?modelHistory.current:[],...(refineArtifact?{artifactContext:refineArtifact,refineConsent:true}:{}),signal:controller.signal,
      onStart:lang=>{if(airLanguages[lang])replyLanguage=lang},
      onTool:name=>{if(live())setAnswer(name==='calculate'?'AIR Agent calculated a result…':'AIR Agent converted the units…')}
     });
     await acknowledgment;
     if(live()&&context.current.local.cloud&&context.current.local.agent){
      if(result.artifact){setArtifact(result.artifact);setAnswer(result.reply+'\n\nGenerated code is a draft. It has not been executed or tested.');await speech(result.reply,replyLanguage);}
      else await reply(result.reply);
      // No code content or tool payload is persisted or added to model history.
      if(context.current.local.cloudContext)modelHistory.current=rememberAirAnswer(modelHistory.current,raw,result.reply);
     }
    }catch(error){await acknowledgment;if(live()){cloudRetryAt.current=Date.now()+30000;if(refineArtifact&&context.current.local.agent&&context.current.local.cloud){setArtifact(refineArtifact);await reply('The connected Agent could not refine the draft. I kept the previous draft unchanged.')}else await fallback({onlineFailed:true});}}
    return;
   }
   // Model output is answer text only, never parsed back into a phone command.
   if(!await onlineModel()){await fallback({onlineFailed:Date.now()<cloudRetryAt.current});return}
   let output='',spoken=false,queue=Promise.resolve();
   setAnswer('Thinking, sir…');
   const cue=({en:'Stand by, sir.',kn:'ಒಂದು ಕ್ಷಣ, ಸರ್.',hi:'एक क्षण, सर।'})[replyLanguage]||'Stand by, sir.';
   queue=live()?speech(cue,replyLanguage).catch(()=>false):Promise.resolve(false);
   const streaming=boundedCloudAnswer(streamAirAnswer,{fetcher:streamingFetch,origin,token:session.token,text:raw,language:replyLanguage,history:context.current.local.cloudContext?modelHistory.current:[],signal:controller.signal,
    onStart:lang=>{if(airLanguages[lang])replyLanguage=lang},
    onDelta:chunk=>{if(live()){output+=chunk;setAnswer(output)}},
    onSentence:(sentence,lang)=>{spoken=true;queue=queue.then(()=>live()?speech(sentence,lang||replyLanguage):false).catch(()=>false)}
   });
   let result;try{result=await streaming}catch(e){await queue;if(live()){cloudRetryAt.current=Date.now()+30000;await fallback({onlineFailed:true,partial:!!output})}return}
   await queue;
   cloudRetryAt.current=0;
   if(output&&!spoken&&live())await speech(output,replyLanguage);
   if(live()&&context.current.local.cloud){setSessionTurns(old=>[...old,{request:fullRaw,reply:result.reply}].slice(-8));if(context.current.local.cloudContext)modelHistory.current=rememberAirAnswer(modelHistory.current,raw,result.reply);}
  }catch(e){if(live()){fail(e);await reply('Negative, sir. Request not completed. Check the status below.')}}finally{
   busyRef.current=false;if(mounted.current)setBusy(false);abort.current=null;
   if(didSuspend&&AppState.currentState==='active'){
    if(voiceTurn)await bridge?.completeVoiceTurn(account,keepListening&&live()).catch(()=>false);
    else await bridge?.resumeWake(account).catch(()=>false);
   }
   if(mounted.current){await refresh();await arm()}
  }
 }

 async function executeDraft(){
  const reviewed=artifact;
  if(!reviewed||reviewed.language!=='python'||busyRef.current||!account||context.current.account!==account||!context.current.local.pythonExecution||!context.current.local.agent||!context.current.local.cloud||!context.current.login?.token||AppState.currentState!=='active')return;
  busyRef.current=true;setBusy(true);setExecutionResult(null);setError('');
  const controller=new AbortController();abort.current=controller;
  const token=context.current.login.token;
  let paused=false;
  const live=()=>mounted.current&&context.current.account===account&&context.current.loaded&&context.current.login?.token===token&&context.current.local.pythonExecution&&context.current.local.agent&&context.current.local.cloud&&!controller.signal.aborted&&AppState.currentState==='active';
  try{
   if(await bridge?.status()!=='off'){paused=await bridge.suspendWake(account);if(!paused)throw Error('Wake microphone could not pause safely. Try again.')}
   if(!live())return;
   if(!await ask('Run this exact Python draft?','File: '+reviewed.filename+'\n\n'+reviewed.content+'\n\nRun once on the isolated VEYLQON execution host? No phone access, network, persistent files or shell.'))return;
   if(!live())return;
   setAnswer('Running the reviewed Python draft…');
   const result=await executeReviewedPythonDraft({origin,token,artifact:reviewed,confirmed:true,signal:controller.signal,fetcher:streamingFetch});
   if(live()){setExecutionResult(result);setAnswer(result.status==='completed'?'Python process exited successfully. Review captured output; correctness is not guaranteed.':'Python run ended: '+result.status+'. Review captured output.');}
  }catch(error){if(live()){setAnswer('Python execution did not return a verified result. No automatic retry.');setError(error?.message||'Python execution failed. No automatic retry.')}}
  finally{busyRef.current=false;if(mounted.current)setBusy(false);abort.current=null;if(paused&&AppState.currentState==='active')await bridge?.resumeWake(account).catch(()=>false);if(mounted.current){await refresh();await arm()}}
 }
 const runRef=useRef(run);runRef.current=run;
 async function consume(nonce){
  if(!bridge||!account||context.current.account!==account||!validNonce(nonce)||seen.current.has(nonce))return;
  if(AppState.currentState!=='active'){pending.current=nonce;return}
  if(!context.current?.loaded){pending.current=nonce;return}
  // Deduplicate the native event and the deep link. Native consumes once.
  seen.current.add(nonce);if(seen.current.size>40)seen.current.delete(seen.current.values().next().value);
  try{const data=await bridge.consumeHandoff(account,nonce);if(typeof data?.transcript==='string'&&data.transcript.trim())await runRef.current(data.transcript,true,data.verifiedOwner===true);else if(data){setSettings(true);await bridge.resumeWake(account);await refresh()}}catch(e){fail(e)}
 }
 const pending=useRef(null),consumeRef=useRef(consume);consumeRef.current=consume;
 async function activateSession(session){
  if(!validSession(origin,session))throw Error('Session expired. Sign in again.');
  const key=activeAccount(origin,session);
  const prefs=key?await loadSecure(preferenceStorageKey(origin,session.user.id),defaultLocal()):defaultLocal();
  session={...session,verifiedAt:Date.now()};
  await saveSecure(LOGIN,session);
  if(!mounted.current)return;
  if(!bridge?.setAuthenticatedAccount)throw Error('Install the updated AIR APK.');
  await bridge.setAuthenticatedAccount(key, key?Date.parse(session.expires):0);
  if(!mounted.current)return;
  cachedSession.current=session;
  setLocal({...defaultLocal(),...prefs});setLogin(session);setLoaded(true);
 }
 async function activateDeviceOnly(cached){
  const key=activeAccount(origin,cached);
  if(!key)return false;
  const prefs=await loadSecure(preferenceStorageKey(origin,cached.user.id),defaultLocal());
  const localSession=prefs.deviceOffline===true?deviceOnlySession(origin,cached):null;
  if(localSession&&mounted.current){
    await bridge.setAuthenticatedAccount(activeAccount(origin,localSession),Date.parse(localSession.expires));
    if(!mounted.current)return false;
    setLocal({...defaultLocal(),...prefs});setLogin(localSession);setLoaded(true);setOfflineMode(null);return true;
  }
  if(prefs.offlineText===true&&mounted.current){setOfflineMode({language:prefs.language||'en',modelEnabled:prefs.offlineModel===true});setLogin(null);setLoaded(true);return true;}
  return false;
 }
 async function restoreSession(){
  if(authLock.current)return;
  authLock.current=true;setAuthBusy(true);setError('');setOfflineMode(null);
  try{
   await bridge?.setAuthenticatedAccount('',0);
   const cached=await loadSecure(LOGIN,null);
   cachedSession.current=cached;
   const network=await getNetwork(modelBridge);
   if(cached&&network.known&&!network.internet){
    if(await activateDeviceOnly(cached))return;
    setLogin(null);setLoaded(true);setError('Connect once to verify your account before local device access.');return;
   }
   const session=await airRestoreSession(cached);
   if(session){await activateSession(session)}
   else {await SecureStore.deleteItemAsync(LOGIN);cachedSession.current=null;setLogin(null);setLoaded(true)}
  }catch(e){setLogin(null);setLoaded(true);
   const cached=cachedSession.current;
   if(e?.transportUnavailable===true&&cached){if(!await activateDeviceOnly(cached))fail(e);}else fail(e);
  }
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
   Linking.addEventListener('url',({url})=>{const n=nonceFromUrl(url);if(n)consumeRef.current(n);const src=serviceFromUrl(url);if(src){setSourceService(src);setTab('AIR')}}),
   AppState.addEventListener('change',state=>{if(state==='active'){refresh();arm();if(pending.current){const n=pending.current;pending.current=null;consumeRef.current(n)}}else{modelHistory.current=[];localModelHistory.current=[];localNumber.current=null;alarmContext.current=null;setPublicReferences(null);setSessionTurns([]);setArtifact(null);setExecutionResult(null);setPlanProgress(null);if(planVisible.current){planVisible.current=false;setHeard('Reviewed workflow');setAnswer('Workflow left AIR. No further steps will run. Check any Android handoff or saved task before repeating.')}abort.current?.abort();bridge?.stopReply().catch(()=>{})}})
  ];
  Linking.getInitialURL().then(url=>{const n=nonceFromUrl(url);if(n)consumeRef.current(n);const src=serviceFromUrl(url);if(src){setSourceService(src);setTab('AIR')}}).catch(()=>{});
  const timer=setInterval(()=>{if(AppState.currentState==='active'){refresh();arm()}},2500);
  return()=>{subscriptions.forEach(x=>x?.remove());clearInterval(timer)};
 },[arm,refresh,account]);
 useEffect(()=>{if(loaded&&account){refresh();arm();if(pending.current){const n=pending.current;pending.current=null;consumeRef.current(n)}}},[loaded,arm,refresh]);
 // Revalidate a recent device-only session when the connection returns.
 useEffect(()=>{
  if(!login?.deviceOnly||!account)return;
  const check=async()=>{
   if(AppState.currentState!=='active'||busyRef.current||authLock.current||Date.now()<recheckAt.current)return;
   recheckAt.current=Date.now()+15000;
   const network=await getNetwork(modelBridge);
   if(network.known&&network.internet&&mounted.current&&context.current.login?.deviceOnly&&context.current.account===account)await restoreSession();
  };
  const timer=setInterval(check,5000);
  check();return()=>clearInterval(timer);
 },[login?.deviceOnly,account]);
 async function enableAutomaticIntelligence(){
  if(!await ask('Enable automatic AIR intelligence?','AIR sends unhandled requests to the configured VEYLQON cloud models when connected. On unmetered Wi-Fi, it automatically downloads the optional 491 MB Qwen model from its pinned public repository; progress and cancellation are available. Built-in commands still work while downloading. A previously verified account may use local Android commands for up to 12 hours offline (never past session expiry). No messages or account actions are sent offline. You can turn these options off in Settings.'))return false;
  for(const [key,value] of Object.entries({cloud:true,agent:true,offlineModel:true,offlineText:true,deviceOffline:true,autoPrepare:true,lastAutoModelAttempt:0}))await setLocalField(key,value);
  return true;
 }
 useEffect(()=>{
  if(!local.setupComplete||!local.autoPrepare||!account)return;
  let ended=false,checking=false;
  const prepare=async()=>{
   if(ended||checking||autoInstall.current||busyRef.current||AppState.currentState!=='active'||context.current.account!==account||!context.current.local.autoPrepare)return;
   checking=true;let controller;
   try{
    const [network,status]=await Promise.all([getNetwork(modelBridge),offlineModelStatus()]);
    if(ended||context.current.account!==account||!context.current.local.autoPrepare)return;
    if(status?.installed){if(mounted.current)setModelPreparation(status.verified?'Offline model ready.':'Offline model present. Integrity checked before use.');return;}
    if(status?.reason){if(mounted.current)setModelPreparation(status.reason);return;}
    if(!network.known||!network.internet||!network.wifi||!network.unmetered){if(mounted.current)setModelPreparation('Offline model waiting for unmetered Wi-Fi.');return;}
    if(!canAutoPrepare({optedIn:context.current.local.autoPrepare,active:AppState.currentState==='active',idle:!busyRef.current&&!status?.busy,alreadyInstalled:status?.installed,network,lastAttempt:context.current.local.lastAutoModelAttempt||0}))return;
    controller=new AbortController();autoInstall.current=controller;
    await setLocalField('lastAutoModelAttempt',Date.now());
    if(ended||controller.signal.aborted||context.current.account!==account)return;
    setModelPreparation('Preparing offline model…');
    await downloadOfflineModel({confirmed:true,wifiOnly:true,signal:controller.signal,onProgress:value=>{if(!ended&&mounted.current&&context.current.account===account)setModelPreparation(value)}});
    if(!ended&&mounted.current&&context.current.account===account&&!controller.signal.aborted)setModelPreparation('Offline model ready.');
   }catch(error){if(!ended&&mounted.current&&context.current.account===account)setModelPreparation('Offline model not ready. '+(error?.message||'Will retry on Wi-Fi.'))}
   finally{if(autoInstall.current===controller)autoInstall.current=null;checking=false;}
  };
  const timer=setInterval(prepare,10000);const sub=AppState.addEventListener('change',state=>{if(state==='active')prepare()});
  prepare();
  return()=>{ended=true;clearInterval(timer);sub.remove();autoInstall.current?.abort()};
 },[local.setupComplete,local.autoPrepare,account]);
 async function cancelAutomaticModel(){
  autoInstall.current?.abort();await setLocalField('autoPrepare',false);setModelPreparation('');
 }
 async function stopForAccountSwitch(){
  // Fail closed before clearing UI or starting an authentication network request.
  const previous=context.current.account;
  setPlanProgress(null);planVisible.current=false;cloudRetryAt.current=0;recheckAt.current=0;setOwnerPracticeToken(null);setOwnerStatus(null);autoInstall.current?.abort();setModelPreparation('');setOfflineMode(null);
  context.current.loaded=false;context.current.account='';setLoaded(false);abort.current?.abort();
  await bridge?.setAuthenticatedAccount('',0);
  await setOwnerVoiceAccount('');
  if(previous)await bridge?.sleepConversation(previous);
  pending.current=null;seen.current.clear();modelHistory.current=[];localModelHistory.current=[];localNumber.current=null;alarmContext.current=null;setPublicReferences(null);modelVoiceConversation.current=false;lastPhase.current='off';setSettings(false);setTab('AIR');setSetupStep(1);setSettingsSection('Permissions');setSessionTurns([]);setNotificationDraft(null);lastUnclear.current='';setDiag({});setMode('off');setHeard('');setAnswer('');setArtifact(null);setExecutionResult(null);setAgentState('not-checked');setDraft('');setPassword('');setCode('');setAuthNotice('');
 }
 async function closeSettings(){
  if(ownerAccount)await ownerVoiceModule?.cancelCapture(ownerAccount).catch(()=>{});
  setOwnerPracticeToken(null);setSourceService(null);setSettings(false);if(tab==='Settings')setTab('AIR');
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
   <View style={[styles.hero,{paddingVertical:24}]}><Text style={styles.eyebrow}>VEYLQON INTELLIGENCE</Text><Silk phase="rest" size={172}/><Text style={[styles.heroTitle,{textAlign:'center'}]}>AIR</Text><Text style={[styles.text,{textAlign:'center'}]}>Your day. Your device. Your assistant.</Text><Text style={[styles.muted,{textAlign:'center'}]}>Connect with your VEYLQON account to start.</Text></View>
   <UpdateNotice release={release} fail={fail} disabled={authBusy}/>
   {offlineMode?<OfflineTextPanel styles={styles} Button={Button} language={offlineMode.language} modelEnabled={offlineMode.modelEnabled} onReconnect={restoreSession} onExit={()=>setOfflineMode(null)}/>:<>
   <View style={styles.panel}>
   {!loaded?<Text style={styles.text}>Checking your account…</Text>:login?.token&&login.user?.emailRequired&&!login.user?.emailVerified?<><Text style={styles.title}>Verify your email</Text><Text style={styles.muted}>Check {login.user.email} for your verification code. AIR stays off until verification is complete.</Text><Button label="Send verification code" disabled={authBusy} onPress={()=>verifyEmail(true)}/><TextInput style={styles.input} placeholder="6-digit code" placeholderTextColor="#9BAAB2" keyboardType="number-pad" maxLength={6} value={code} onChangeText={setCode}/><Button label="Verify and continue" disabled={authBusy||!/^\d{6}$/.test(code)} onPress={()=>verifyEmail(false)}/><Button label="Use another account" disabled={authBusy} onPress={signOut}/></>:<>
    <Text style={styles.title}>Sign in</Text><Text style={styles.muted}>Sign in to your existing VEYLQON account to enable AIR. No microphone or floating assistant is active while signed out.</Text>
    <TextInput accessibilityLabel="Email or username" style={styles.input} autoCapitalize="none" autoCorrect={false} placeholder="Email or username" placeholderTextColor="#9BAAB2" autoComplete="username" value={username} onChangeText={setUsername} editable={!authBusy}/>
    <TextInput accessibilityLabel="Password" style={styles.input} secureTextEntry placeholder="Password" placeholderTextColor="#9BAAB2" autoComplete="current-password" value={password} onChangeText={setPassword} editable={!authBusy} onSubmitEditing={()=>{if(username.trim()&&password)signIn()}}/>
    <Button label={authBusy?'Signing in…':'Sign in to AIR'} disabled={authBusy||!username.trim()||!password} onPress={signIn}/>
    {!!cachedSession.current&&<Button label="Retry saved session" disabled={authBusy} onPress={restoreSession}/>}
    <Pressable accessibilityRole="link" onPress={()=>Linking.openURL('https://veylqon.pages.dev/').catch(fail)}><Text style={[styles.muted,{textAlign:'center',textDecorationLine:'underline'}]}>Create an account or recover your password on VEYLQON</Text></Pressable>
   </>}
   {!!authNotice&&<Text accessibilityLiveRegion="polite" style={styles.muted}>{authNotice}</Text>}
   {!!error&&<Text accessibilityLiveRegion="polite" style={styles.warning}>{error}</Text>}
   </View>
   <Text style={[styles.muted,{textAlign:'center'}]}>Your account opens AIR. Voice, background wake and phone actions still require your own permission.</Text></>}
  </ScrollView>
 </SafeAreaView>;
 const openSettings=(section='Permissions')=>{if(busyRef.current){setError('Stop the active request before changing settings.');return;}setSettingsSection(section);bridge?.sleepConversation(account).catch(()=>{});setSettings(true)};
 const switchTab=t=>{if(busyRef.current&&(t==='Settings'||planVisible.current&&t!=='Session')){setError('Stop the active request before leaving this screen.');return;}setTab(t);if(t==='Settings')openSettings('Permissions')};
 const sectionStyle=section=>[styles.panel,settingsSection!==section&&{display:'none'}];
 const openSection=async section=>{if(settingsSection==='Voice'&&ownerAccount)await ownerVoiceModule?.cancelCapture(ownerAccount).catch(()=>{});setSettingsSection(section)};
 const ready=diag.assets&&diag.microphone&&diag.notifications&&mode!=='off'&&diag.phase==='wake';
 const phase=speaking?'speaking':busy?'thinking':diag.phase==='command'||diag.phase==='release'||diag.phase==='followup'?'listening':diag.phase==='greeting'||diag.phase==='reply'?'speaking':'rest';
 // COMMAND_MODE_INTEGRATION: transitions and owner verification belong to the runtime, not the view.
 const operatingMode=mode==='off'?'standby':commandModeInfo.active?'command':'companion';
 const openCommandMode=async()=>{
  if(commandModeInfo.active){await changeCommandMode(false);return}
  if(!commandModeInfo.canActivate){openSettings('Voice');return}
  if(mode==='off'&&!await wakeMode('in_app'))return;
  await changeCommandMode(true);
 };
 const openCompanionMode=async()=>{
  if(commandModeInfo.active&&!await changeCommandMode(false))return;
  if(mode==='off')await wakeMode('in_app');
  else openSettings('Permissions');
 };
 const openStandbyMode=async()=>{if(commandModeInfo.active)await changeCommandMode(false);await wakeMode('off')};
 const headerStatus=mode==='off'?'VOICE OFF':phase==='listening'?'LISTENING':phase==='thinking'?'WORKING':phase==='speaking'?'RESPONDING':ready?'LOCAL READY':'CHECK WAKE';
 return <SafeAreaView style={styles.root}>
 <AirHeader status={headerStatus} active={mode!=='off'&&(ready||phase!=='rest')}/>
 <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
  {login?.deviceOnly&&<View style={styles.panel}><Text style={styles.text}>Device-only AIR</Text><Text style={styles.muted}>Recently verified local session. Wake and permitted device actions remain available; online account data stays disabled until reverified.</Text></View>}
  {!!modelPreparation&&<View style={styles.panel}><Text accessibilityLiveRegion="polite" style={styles.muted}>{modelPreparation}</Text>{local.autoPrepare&&!modelPreparation.startsWith('Offline model present')&&modelPreparation!=='Offline model ready.'&&<Button secondary label="Cancel automatic preparation" onPress={()=>cancelAutomaticModel().catch(fail)}/>}</View>}
  {!local.setupComplete?<View style={{gap:16,paddingTop:8}}>
   <View style={{flexDirection:'row',gap:6}}>{[1,2,3].map(step=><View key={step} accessibilityElementsHidden style={{height:4,borderRadius:2,flex:1,backgroundColor:step<=setupStep?AIR_THEME.accent:AIR_THEME.line}}/>)}</View>
   <Text style={styles.eyebrow}>STEP {setupStep} OF 3 · {setupStep===1?'WAKE MODE':setupStep===2?'OPTIONAL VOICE PROFILE':'READY'}</Text>
   <View style={styles.hero}><Silk phase="rest" size={170}/><Text style={[styles.heroTitle,{textAlign:'center'}]}>{setupStep===1?'Meet your assistant.':setupStep===2?'Make AIR yours.':'You are ready.'}</Text>
   <Text style={[styles.muted,{textAlign:'center'}]}>{setupStep===1?'Choose when AIR should listen.':setupStep===2?'Set up a private voice profile, when available.':'Choose a language and intelligence options.'}</Text></View>
   {setupStep===1?<><Card label="Inside AIR only" icon="◉" detail="Respond while this app is open." selected={setupMode==='in_app'} onPress={()=>setSetupMode('in_app')}/><Card label="Background wake" icon="▣" detail="Wake while using other apps, including after swiping AIR from Recent apps when Android permits; visible microphone notification." selected={setupMode==='background'} onPress={()=>setSetupMode('background')}/><Card label="Not now" icon="○" detail={diag.ownerTest?'Voice setup is required for commands in this private research build.':'Use typed commands; enable voice later.'} selected={setupMode==='off'} onPress={()=>setSetupMode('off')}/><Button label="Continue" onPress={async()=>{if(setupMode==='off'||await wakeMode(setupMode))setSetupStep(2)}}/><Text style={styles.muted}>Android asks for microphone access only when you choose voice.</Text></>:setupStep===2?<><Card label="Learn from my first commands" detail="Four consented practice commands, no actions run during enrollment. Local owner filter is experimental and requires a configured OwnerTest build." icon="◈" status={diag.ownerTest?'REQUIRED FOR SPOKEN COMMANDS':'STANDARD RELEASE · OPTIONAL'} onPress={()=>{setOwnerPracticeToken(Date.now());openSettings("Voice")}}/><Button label="Continue without profile" onPress={()=>setSetupStep(3)}/><Button label="Back" secondary onPress={()=>setSetupStep(1)}/></>:<><View style={styles.panel}><Text style={styles.text}>Response language</Text><View style={[styles.row,{flexWrap:'wrap'}]}>{[['en','English'],['kn','Kannada'],['hi','Hindi']].map(([k,l])=><Button key={k} secondary={local.language!==k} label={l} onPress={()=>chooseLanguage(k)}/>)}</View></View>{mode==='background'&&<Card label={diag.overlay?'Floating AIR enabled':'Enable floating AIR'} icon="▣" detail="Optional, uses Android display-over-apps. Halo is hidden while asleep." onPress={overlay}/>}<Card label="Automatic intelligence" icon="✧" detail="Cloud reasoning when connected, optional on-device model when offline. One-time approval and Wi-Fi preparation." status="491 MB OPTIONAL MODEL" onPress={()=>enableAutomaticIntelligence().catch(fail)}/><Button label="Finish setup" onPress={async()=>{try{if(!context.current.local.autoPrepare)await enableAutomaticIntelligence();setTab('AIR');await setLocalField('setupComplete',true)}catch(e){fail(e)}}}/><Button label="Back" secondary onPress={()=>setSetupStep(2)}/></>}
   {!!error&&<Text accessibilityLiveRegion="polite" style={styles.warning}>{error}</Text>}
  </View>:<View style={{gap:14}}>
  {tab==='Tools'?<>
   <Text style={styles.eyebrow}>VEYLQON CAPABILITIES</Text><Text style={styles.heroTitle}>Your tools.</Text><Text style={styles.muted}>Choose which abilities you want. Nothing broad is granted automatically.</Text>
   <Text style={styles.eyebrow}>LOCAL & DEVICE</Text>
   <Card label="Everyday answers" detail="Time, dates, percentages, temperature and unit conversions; follow up on your last numeric calculation" icon="✧" status="ALWAYS READY" onPress={()=>{setTab('Session');setTyped(true)}}/>
   <Card label="Private notes and briefing" detail="Remember a named note on this device, recall it later, or ask for a briefing. Never sent to the model." icon="◈" status="ON DEVICE" onPress={()=>{setTab('Session');setTyped(true);if(!diag.ownerTest)setDraft('Show my saved notes')}}/>
   <Card label="Public encyclopedia lookup" detail="Ask “research a topic” · exact-query review; sources from Wikipedia only" icon="◉" status="OPTIONAL ONLINE LOOKUP" onPress={()=>{setTab('Session');setTyped(true);if(!diag.ownerTest)setDraft('Research the water cycle')}}/>
   <Card label="Phone status" detail="Read battery charge and current media volume only" icon="▣" status={prefs.deviceStatus?'ENABLED':'CHOOSE ACCESS'} onPress={()=>openSettings('Permissions')}/>
   <Card label="Reviewed workflows" detail="Combine two to five supported actions with then; preview all steps, cancel or run once." icon="▤" status="LOCAL PLANNER" onPress={()=>{setTab('Session');setTyped(true);if(!diag.ownerTest)setDraft(PLAN_EXAMPLE)}}/>
   <Card label="Model workflow draft" detail="Ask “plan a workflow to …”. Requires optional online Agent, separate request consent and exact approval before running." icon="✧" status={local.cloud&&local.agent?'MODEL CONSENT NEEDED PER REQUEST':'OPTIONAL ONLINE MODEL'} onPress={()=>{setTab('Session');setTyped(true);if(!diag.ownerTest)setDraft('Plan a workflow to list my tasks and focus for 25 minutes')}}/>
   <Card label="Notification assistant" detail="Optional app-name announcements and reviewed direct replies" icon="▣" status={NativeModules.AirNotifications?"CHOOSE ACCESS":"NOT IN THIS BUILD"} onPress={()=>openSettings('Notifications')}/>
   <Card label="Phone controls" detail="Alarms, timers, media volume, web and Maps search, named apps and settings screens" icon="▣" status={prefs.alarm||prefs.launch||prefs.media||prefs.browser||prefs.volume?'SOME ACCESS ENABLED':'CHOOSE ACCESS'} onPress={()=>openSettings('Permissions')}/>
   <Card label="Life OS" detail="Pending tasks and reviewed task creation" icon="▤" status={local.lifeRead||local.lifeWrite?'CONNECTED':'OFF'} onPress={()=>openSettings('Tools')}/>
   <Card label="Health" detail="Open reviewed workout requests" icon="♡" status={local.health?'CONNECTED':'OFF'} onPress={()=>openSettings('Permissions')}/>
   <AirDocumentWorkspace key={account} account={account} disabled={busy||speaking||diag.ownerTest!==false} suggestedDraft={artifact} modelAccess={local.cloud&&local.agent&&login?.token?{origin,token:login.token,language:local.language,execution:local.pythonExecution,fetcher:streamingFetch}:null}/>
   <Card label="Offline answers" detail="Built-in local skills plus an optional 491 MB language model" icon="✧" status="ON-DEVICE" onPress={()=>openSettings('Tools')}/>
   <Text style={styles.eyebrow}>WORK & REASONING</Text>
   <Card label="AIR Agent" detail="Complex questions, code drafts and reviewed isolated Python runs" icon="⌘" status={agentState==='configured'?'CONFIGURED · RUNTIME NOT TESTED':'REQUIRES CONFIGURED MODEL/HOST'} onPress={()=>openSettings('Tools')}/>
  </>:<View style={[styles.hero,tab==='Session'&&{padding:13}]}>
   <Text style={styles.eyebrow}>{tab==='AIR'?'PERSONAL INTELLIGENCE':'LIVE CONVERSATION'}</Text>
   <Pressable accessibilityRole="button" accessibilityLabel="Halo, open AIR or manage wake" disabled={busy} onPress={async()=>{if(mode==='off')openSettings('Permissions');else if(!await bridge?.requestTurn(account)){openSettings('Permissions');setError('Wake microphone is not ready. Check diagnostics.')}}}><Silk phase={phase} size={tab==='AIR'?212:112}/></Pressable>
   {sourceService&&<View style={styles.panel}><Text style={styles.text}>Opened from {{health:'Health',life:'Life OS',learn:'Learn',shop:'Shop'}[sourceService]}</Text><Text style={styles.muted}>AIR uses its own signed-in account. No credentials, private records or commands have been transferred. Ask AIR what you need.</Text><Button secondary label="Dismiss" onPress={()=>setSourceService(null)}/></View>}<Text accessibilityLiveRegion="polite" style={[tab==='AIR'?styles.heroTitle:styles.title,{textAlign:'center'}]}>{phase==="rest"?"Standing by, sir.":phase==="listening"?"Listening…":phase==="thinking"?"Working, sir.":"Speaking…"}</Text>
   <Text style={[styles.muted,{textAlign:"center"}]}>{mode==='off'?'Wake disabled – configure in settings':ready?'Say “Hey AIR”':diag.phase==='followup'?'Ask again without the wake phrase':diag.phase==='command'?'Listening – speak now':busy?'Processing your request':diag.phase==='greeting'?'Standing by, sir…':'Wake engine: '+(diag.phase||'off')}</Text>
   {mode!=='off'&&diag.phase!=='wake'&&<Button secondary label="Go to sleep" onPress={()=>{modelHistory.current=[];localModelHistory.current=[];localNumber.current=null;alarmContext.current=null;setPublicReferences(null);setSessionTurns([]);setHeard('');setAnswer('');setPlanProgress(null);planVisible.current=false;abort.current?.abort();bridge?.stopReply().catch(()=>{});bridge?.sleepConversation(account).catch(()=>{})}}/>}
  </View>}
  <UpdateNotice release={release} fail={fail} disabled={busy||speaking}/>
  {tab==="AIR"&&<>
   <AirOperatingModes selected={operatingMode} commandModeInfo={commandModeInfo} busy={busy||speaking||modeChanging} onStandby={openStandbyMode} onCompanion={openCompanionMode} onCommand={openCommandMode}/>
   {local.setupComplete&&!local.autoPrepare&&!local.cloud&&<Card label="Enable automatic intelligence" icon="✧" detail="Set up cloud answers and automatic Wi-Fi model preparation once." onPress={()=>enableAutomaticIntelligence().catch(fail)}/>}
   <Card label={ready?'Wake monitoring is ready':'Wake settings'} detail={ready?'Local detection · microphone on':diag.issue||'Choose an appropriate wake mode and grant Android permissions.'} status={ready?mode==='background'?'BACKGROUND WAKE':'IN-APP WAKE':'CHECK DIAGNOSTICS'} icon="◉" onPress={()=>openSettings('Permissions')}/>
   <Text style={styles.eyebrow}>TRY ASKING</Text>
   <View style={{flexDirection:'row',gap:8}}>{[['Set a timer','◷','set a timer for 5 minutes'],['Calculate','×','calculate 25*8'],['Plan my day','▤','show my Life OS tasks']].map(([label,icon,phrase])=><Pressable accessibilityRole="button" key={label} onPress={()=>{setTab('Session');setTyped(true);if(!diag.ownerTest)setDraft(phrase)}} style={[styles.panel,{flex:1,padding:10}]}><Glyph symbol={icon}/><Text style={{color:AIR_THEME.text,fontWeight:'700',fontSize:13,flexShrink:1}}>{label}</Text></Pressable>)}</View>
   <Button secondary label="Permissions and settings" onPress={()=>openSettings('Permissions')}/>
   <Button secondary label="Open conversation" onPress={()=>setTab('Session')}/>
  </>}
  {tab==='Session'&&<><View style={[styles.panel,{padding:12,backgroundColor:'#33262B'}]}><Text style={{color:'#FF8992',fontWeight:'700'}}>{phase==='listening'?'● Voice session active':phase==='thinking'||phase==='speaking'?'● AIR is responding':'○ Ready for a new question'}</Text><Text style={styles.muted}>Ask another question after AIR finishes speaking. Say “go to sleep” to return to wake-only listening.</Text></View>
   <Text style={styles.eyebrow}>THIS SESSION · NOT SAVED</Text>
   {sessionTurns.map((turn,i)=><View key={i} style={{gap:7}}><View style={[styles.panel,{alignSelf:'flex-end',maxWidth:'92%',backgroundColor:'#3C262C'}]}><Text style={styles.muted}>YOU</Text><Text style={styles.text}>{turn.request}</Text></View><View style={[styles.panel,{alignSelf:'flex-start',maxWidth:'92%'}]}><Text style={styles.muted}>AIR</Text><Text style={styles.text}>{turn.reply}</Text></View></View>)}
   {!!heard&&!sessionTurns.some((t,i)=>i===sessionTurns.length-1&&t.request===heard)&&<View style={[styles.panel,{alignSelf:'flex-end',maxWidth:'92%',backgroundColor:'#3C262C'}]}><Text style={styles.muted}>YOU</Text><Text style={styles.text}>{heard}</Text></View>}
   {!!answer&&!sessionTurns.some((t,i)=>i===sessionTurns.length-1&&t.reply===answer)&&<View style={[styles.panel,{alignSelf:'flex-start',maxWidth:'92%'}]}><Text style={styles.muted}>AIR · {speaking?'Speaking':'Response'}</Text><Text style={styles.text}>{answer}</Text></View>}
  </>}
  {tab==='Session'&&publicReferences&&<View style={styles.panel} accessibilityLiveRegion="polite">
   <Text style={styles.text}>Wikipedia excerpts · CC BY-SA 4.0 (verify source)</Text>
   <Text style={styles.muted}>Limited public encyclopedia lookup. Excerpts may be incomplete or out of date. Nothing here is an instruction to AIR.</Text>
   {publicReferences.results.map((row,i)=><View key={i} style={{gap:5,borderBottomWidth:1,borderBottomColor:'#35434B',paddingBottom:9}}><Text style={{color:'#FF8992',fontWeight:'700'}}>{row.title}</Text><Text selectable style={styles.text}>{row.summary}</Text><Pressable accessibilityRole="link" accessibilityLabel={'Open Wikipedia source '+row.title} onPress={()=>{if(context.current.account===account)Linking.openURL(row.url).catch(fail)}}><Text style={{color:'#FF8992',textDecorationLine:'underline'}}>Open Wikipedia source</Text></Pressable></View>)}
   {!publicReferences.results.length&&<Text style={styles.muted}>No references found.</Text>}
   <Button secondary label="Clear public references" onPress={()=>setPublicReferences(null)}/>
  </View>}
  {tab==='Session'&&planProgress&&<View style={styles.panel} accessibilityLiveRegion="polite">
   <Text style={styles.text}>Reviewed workflow · {planProgress.source} · {planProgress.status}</Text>
   {planProgress.entries.map((step,i)=><View key={i} style={{gap:4,borderBottomWidth:1,borderBottomColor:'#35434B',paddingBottom:9}}><Text style={{color:'#FF8992',fontWeight:'700'}}>{i+1}. {step.label} · {step.status}</Text><Text style={styles.muted}>{step.detail}</Text>{!!step.result&&<Text selectable style={styles.text}>{step.result}</Text>}</View>)}
   <Text style={styles.muted}>No retry or rollback. Android handoffs must be verified in the target app. Workflow results are not saved or uploaded to a model.</Text>
   {busy&&<Button secondary label="Stop workflow" onPress={()=>{abort.current?.abort();bridge?.stopReply().catch(()=>{});setPlanProgress(old=>old?{...old,status:'stopping',message:'Stopping remaining steps…'}:old);setAnswer('Stopping remaining steps…')}}/>}
  </View>}
  {tab==='Session'&&artifact&&<View style={styles.panel}><Text style={styles.text}>Code draft · {artifact.filename}</Text><Text style={styles.muted}>{executionResult?'Generated code; see the isolated run result below. Review before using.':'Generated by the model, not executed or tested. Review before using.'}</Text><Text selectable style={[styles.text,{fontFamily:'monospace',fontSize:13}]}>{artifact.content}</Text><Button label="Share code text" disabled={busy||speaking} onPress={()=>{if(context.current.account===account&&context.current.local.agent&&context.current.local.cloud)Share.share({message:artifact.filename+'\n\n'+artifact.content}).catch(fail)}}/>{artifact.language==='python'&&local.pythonExecution&&local.agent&&local.cloud&&<Button label="Review and run Python once" disabled={busy||speaking} onPress={executeDraft}/>}{diag.ownerTest===false&&<Button label="Open document workspace" disabled={busy||speaking} onPress={()=>setTab('Tools')}/>}<Button label="Refine this draft" disabled={busy||speaking} onPress={()=>{setTyped(true);setDraft('agent: refine this draft: ')}}/><Button label="Discard code draft" disabled={busy} onPress={()=>{setArtifact(null);setExecutionResult(null)}}/></View>}
  {tab==='Session'&&executionResult&&<View style={styles.panel}><Text style={styles.text}>Isolated Python run · {executionResult.status}</Text><Text style={styles.muted}>Exit code: {executionResult.exitCode??'—'}. Captured output is not model-verified.</Text>{!!executionResult.stdout&&<Text selectable style={[styles.text,{fontFamily:'monospace'}]}>{executionResult.stdout}</Text>}{!!executionResult.stderr&&<Text selectable style={[styles.warning,{fontFamily:'monospace'}]}>{executionResult.stderr}</Text>}</View>}
  {!!error&&<Text accessibilityLiveRegion="polite" style={styles.warning}>{error}</Text>}
  {tab==='Session'&&<View style={styles.panel}>
   {diag.ownerTest?<Text style={styles.muted}>OwnerTest: commands require your enrolled voice. Typed commands are disabled.</Text>:<>
   <Button secondary label={typed?'Hide typing':'Type instead'} onPress={()=>setTyped(!typed)}/>{typed&&<>
   <TextInput style={styles.input} placeholder="Type a command, question or code request" placeholderTextColor="#9BAAB2" value={draft} onChangeText={setDraft} maxLength={1200} editable={!busy}/>
   <Button disabled={busy||!draft.trim()} label="Send to AIR" onPress={()=>{const raw=draft;setDraft('');run(raw)}}/></>}</>}
   {busy&&!planProgress&&<Button label="Stop answer" onPress={()=>{if(planVisible.current){planVisible.current=false;setAnswer('Workflow draft cancelled. No actions were taken.')}abort.current?.abort();bridge?.stopReply().catch(()=>{})}}/>}
  </View>}
 </View>}
 </ScrollView>
 {local.setupComplete&&<View style={styles.nav}>{['AIR','Session','Tools','Settings'].map(t=><Pressable key={t} accessibilityRole="tab" accessibilityLabel={t} accessibilityState={{selected:tab===t}} onPress={()=>switchTab(t)} style={styles.navItem}><View style={{minWidth:44,borderRadius:12,paddingHorizontal:11,paddingVertical:4,alignItems:'center',backgroundColor:tab===t?AIR_THEME.selected:'transparent'}}><Text accessible={false} style={{color:tab===t?AIR_THEME.accent:AIR_THEME.muted,fontSize:21,fontWeight:'700'}}>{{AIR:'⌂',Session:'◉',Tools:'▦',Settings:'⚙'}[t]}</Text></View><Text style={{color:tab===t?AIR_THEME.accent:AIR_THEME.muted,fontWeight:tab===t?'800':'500',fontSize:12}}>{t}</Text></Pressable>)}</View>}
 <Modal visible={settings} animationType="slide" onRequestClose={closeSettings}>
  <SafeAreaView style={styles.root}><View style={styles.header}><View style={{flex:1}}><Text style={styles.eyebrow}>MANAGE AIR</Text><Text style={styles.title}>Settings</Text></View><Button label="Done" secondary onPress={closeSettings}/></View><View style={{paddingHorizontal:18,paddingVertical:12,borderBottomColor:AIR_THEME.line,borderBottomWidth:1,flexDirection:"row",flexWrap:"wrap",gap:8}}>{["Permissions","Voice","Tools","Notifications","Account"].map(section=><Pressable key={section} accessibilityRole="tab" accessibilityLabel={section} accessibilityState={{selected:settingsSection===section}} onPress={()=>openSection(section)} style={[styles.chip,{backgroundColor:settingsSection===section?AIR_THEME.selected:AIR_THEME.card,borderColor:settingsSection===section?AIR_THEME.accent:AIR_THEME.line}]}><Text style={{color:settingsSection===section?AIR_THEME.accent:AIR_THEME.text,fontWeight:"700",fontSize:13}}>{section}</Text></Pressable>)}</View><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
    {settingsSection==="Notifications"&&<AirNotifications key={account} account={account} active={settings&&settingsSection==="Notifications"} initial={notificationDraft} onClearInitial={()=>setNotificationDraft(null)}/>}
    <View style={sectionStyle("Account")}><Text style={styles.text}>App updates</Text><Text style={styles.muted}>Installed version {release.installed} · {release.status==='checking'?'Checking for updates…':release.status==='offline'?'Release service unavailable':release.update?'Update available':'Up to date'}</Text><Button label="Check for updates" disabled={release.status==='checking'} onPress={()=>release.refresh(true)}/><UpdateNotice release={release} fail={fail} disabled={busy||speaking}/></View>
    <View style={sectionStyle("Permissions")}>
      <Text style={styles.text}>Wake and floating assistant</Text><Text style={styles.muted}>Voice is off by default. Background wake requires a visible microphone notification. Halo appears only while AIR is awake; wake monitoring stays armed while Halo is hidden. AIR never restarts a new microphone service from the background or at reboot. Swiping Recent apps retains wake only after you confirm Background wake in this version. Tap Turn off to stop listening.</Text>{mode==='background'&&!diag.taskSurvival&&<Text style={styles.warning}>Re-select Background wake and confirm to keep listening after removing AIR from Recent apps.</Text>}
      {[['off','Off'],['in_app','Inside AIR only'],['background','Background wake']].map(([k,l])=><Button key={k} label={(mode===k?'✓ ':'')+l} disabled={busy} onPress={()=>wakeMode(k)}/>)}
      <Button disabled={mode!=='background'||busy} label={diag.overlay?'Disable floating AIR':diag.overlayGranted?'Enable floating AIR':'Open display-over-apps permission'} onPress={overlay}/>
      <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Optional “AIR” / “wake up” (may false-trigger)</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} value={!!diag.bareWake} onValueChange={v=>policy('bareWake',v)}/></View>
      {assistantRole&&<View style={styles.panel}><Text style={styles.text}>Android digital assistant</Text>
       <Text style={styles.muted}>{assistantStatus.selected?'AIR is selected as your default Android assistant.':'Optional: select AIR for supported Android assistant gestures/buttons.'} This does not grant microphone or phone-control permissions.</Text>
       {assistantStatus.available&&!assistantStatus.selected&&<Button label="Set AIR as Android assistant" disabled={busy||speaking} onPress={async()=>{try{if(await ask('Default assistant','Replace your current Android digital assistant with AIR? This opens AIR on supported Android assist gestures; voice permissions remain separate.')) {await assistantRole.requestRole();await refresh()}}catch(e){fail(e)}}}/>}
       <Button label="Manage Android default assistant" disabled={busy||speaking} onPress={()=>assistantRole.openDefaultApps().catch(fail)}/></View>}

      <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Enhanced wake sensitivity (experimental; may false-trigger)</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} disabled={busy||speaking} value={!!diag.sensitiveWake} onValueChange={sensitivity}/></View>
      <Text style={styles.muted}>State: {diag.phase||'off'} · Model: {diag.assets?'ready':'not available'} · Microphone: {diag.microphone?'allowed':'not allowed'} · Notification: {diag.notifications?'allowed':'not allowed'} · Overlay: {diag.overlayGranted?'allowed':'not allowed'}</Text>
      <Text style={styles.muted}>Offline speech: {diag.offlineSpeech?'available':'unavailable'} · Android speech: {diag.platformSpeech?'available':'unavailable'} · Battery exempt: {diag.batteryExempt?'yes':'no'}</Text>
      {!!diag.lastWakeMs&&<Text style={styles.muted}>Last wake: {new Date(diag.lastWakeMs).toLocaleTimeString()}</Text>}
      {!!diag.issue&&<Text style={styles.warning}>{diag.issue}</Text>}
      <Button label="Refresh diagnostics" onPress={refresh}/>
    </View>
    <View style={sectionStyle("Voice")}>
      <Text style={styles.text}>Speech and voice</Text>
      <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Allow Android speech provider fallback (audio may leave device)</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} value={!!diag.onlineSpeech} onValueChange={v=>policy('onlineSpeech',v)}/></View>
      <View style={[styles.row,{flexWrap:'wrap'}]}>{[['en','English'],['kn','Kannada'],['hi','Hindi']].map(([k,l])=><Button key={k} label={(local.language===k?'✓ ':'')+l} onPress={()=>chooseLanguage(k)}/>)}</View>
      <View style={[styles.panel,{backgroundColor:AIR_THEME.bg}]}><Text style={styles.eyebrow}>FIXED AIR VOICE</Text><Text style={styles.text}>English neural voice</Text><Text style={styles.muted}>On-device voice when ready. If neural speech is unavailable, AIR uses supported installed Android offline speech for the selected language instead. No voice picker or exaggerated pitch effects.</Text><Text accessibilityLiveRegion="polite" style={{color:AIR_THEME.accent,fontWeight:'700'}}>Neural model · {diag.neuralVoiceStatus||'idle'}</Text>
      <Button disabled={busy||speaking} label="Preview AIR voice" onPress={async()=>{let paused=false;setError('');setVoicePreviewNotice('Preparing voice preview…');try{
        if(!bridge)throw Error('Native speech engine unavailable.');
        if(await bridge.status()!=='off'){paused=await bridge.suspendWake(account);if(!paused)throw Error('Pause wake before testing speech.')}
        const sample={en:'Copy, sir. AIR online. Systems operational. Awaiting your orders.',kn:'ಸರಿ, ಸರ್. ನಿಮ್ಮ ಸೂಚನೆಗೆ ಸಿದ್ಧವಾಗಿದ್ದೇನೆ.',hi:'समझ गया, सर। आपके निर्देश के लिए तैयार हूँ।'}[local.language]||'Copy, sir. AIR online.';
        if(!await speech(sample,local.language))throw Error('Offline voice unavailable. Install Android text-to-speech data.');
        if(mounted.current)setVoicePreviewNotice('Preview finished. Android offline speech can be used when the neural model is unavailable.');
      }catch(e){if(mounted.current)setVoicePreviewNotice('');fail(e)}finally{if(paused)await bridge.resumeWake(account).catch(fail)}await refresh()}}/>
      {!!voicePreviewNotice&&<Text accessibilityLiveRegion="polite" style={styles.muted}>{voicePreviewNotice}</Text>}</View>
    </View>
    {settingsSection==="Voice"&&<View style={styles.panel}><OwnerVoiceSettings guided initialCommands language={local.language} autoStartToken={ownerPracticeToken} onAutoStartConsumed={()=>setOwnerPracticeToken(null)} onEnrollmentResult={value=>{if(value.startsWith('enrolled')){setOwnerPracticeToken(null);refresh().catch(fail)}}} speakPrompt={text=>speech(text,local.language)} mandatory={diag.ownerTest===true} account={loaded?ownerAccount:''} disabled={busy||speaking} colors={{text:'#F5F7FF',muted:'#A8B5BB',button:'#A93241'}} stopWake={async()=>{
       abort.current?.abort();await bridge?.stopReply();await bridge?.sleepConversation(account);
       if(await bridge?.status()!=='off'&&!await bridge?.suspendWake(account))throw Error('Wake microphone could not pause safely.');
      }} resumeWake={async()=>{await bridge?.resumeWake(account).catch(()=>false);await refresh();await arm()}}/></View>}
    <View style={sectionStyle("Permissions")}><Text style={styles.text}>Android actions</Text><Text style={styles.muted}>All scopes default off. Explicit direct commands and separately reviewed workflows use only enabled scopes. Model-suggested workflows need separate draft consent and exact approval; free-form model replies never control the phone. App, alarm, timer and Health handoffs must be last. Scrolling other apps is not available.</Text>
      {scopes.map(([k,l,d])=><View key={k} style={{gap:4}}><View style={styles.row}><Text style={[styles.text,{flex:1}]}>{l}</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} value={!!prefs[k]} onValueChange={async v=>{try{if(v&&!await ask(l,d+' Enable this separately?'))return;await phone.setPermission(k,v);await refresh()}catch(e){fail(e)}}}/></View><Text style={styles.muted}>{d}</Text></View>)}
      <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Connect Health (open a signed-in Health review, not automatic workout changes)</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} value={local.health} onValueChange={async v=>{if(!v||await ask('Health connection','Allow AIR to open the separate Health app for review?'))setLocalField('health',v).catch(fail)}}/></View>
    </View>
    <View style={sectionStyle("Account")}><Text style={styles.text}>VEYLQON account, inbox and model answers</Text>
      <Text style={styles.muted}>Your account is required to use AIR. Owner voice, inbox and online answers remain separate permissions. Each permission is separate. Only unanswered questions are sent to the VEYLQON model when allowed. Recent model turns are included only with the separate conversation-context permission. Private inbox drafts, local device status and public lookup excerpts never go to the model.</Text>
      <><Text style={styles.muted}>Account connected: {login.user?.email||login.user?.username||'VEYLQON account'}</Text><Button label="Sign out of AIR" disabled={authBusy||busy||speaking} onPress={signOut}/><View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Allow VEYLQON inbox messages (exact recipient and final Send confirmation)</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} value={!!login.user?.id&&local.veylqonMessageUser===login.user.id} disabled={busy} onValueChange={async v=>{try{if(!v){await setLocalField('veylqonMessageUser',false);return}if(!login.user?.id||login.user.emailRequired&&!login.user.emailVerified)throw Error('Connect your verified VEYLQON account first.');if(await ask('VEYLQON inbox messaging','AIR may look up visible VEYLQON accounts and send one direct message only after you review the exact recipient and text and press Send message. No draft history or automatic retries. Enable?'))await setLocalField('veylqonMessageUser',login.user.id)}catch(e){fail(e)}}}/></View><View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Allow cloud model text</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} value={local.cloud} onValueChange={async v=>{if(!v||await ask('Text-only model answers','Allow your unhandled questions to be sent as text to the VEYLQON model?'))setLocalField('cloud',v).catch(fail)}}/></View><View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Remember up to three hosted model turns during the conversation</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} disabled={!local.cloud||busy} value={local.cloud&&local.cloudContext} onValueChange={async v=>{if(!v||await ask('Conversation context','Send up to three recent model questions and replies from this session to the VEYLQON model so it can understand follow-up questions? No voice recordings or executed commands are included.'))setLocalField('cloudContext',v).catch(fail)}}/></View></>
    </View>
    <View style={sectionStyle("Tools")}><Text style={styles.text}>AIR Agent · Work and code</Text>
     {settings&&settingsSection==='Tools'&&<View style={styles.panel}>
      <Text style={styles.text}>Automatic intelligence</Text><Text style={styles.muted}>Cloud reasoning when connected; on-device responses when internet or the provider is unavailable. Automatic model setup uses only unmetered Wi-Fi.</Text>
      <Button label="Enable automatic setup" disabled={busy||local.autoPrepare} onPress={()=>enableAutomaticIntelligence().catch(fail)}/>
      <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Allow recently verified device-only access offline (up to 12 hours)</Text><Switch value={!!local.deviceOffline} disabled={busy||!!login.deviceOnly} onValueChange={async v=>{if(!v||await ask('Offline local device access?','Allow wake and approved local phone commands without internet until the earlier of 12 hours since verification or session expiry? Online account actions remain disabled.'))await setLocalField('deviceOffline',v)}}/></View>
     </View>}
     {settings&&settingsSection==='Tools'&&<OfflineModelPanel styles={styles} Button={Button} enabled={local.offlineModel} offlineText={local.offlineText} disabled={busy||speaking} onEnabled={async value=>{if(!value)await cancelAutomaticModel();await setLocalField('offlineModel',value)}} onOfflineText={async value=>{if(!value||await ask('Limited offline text mode','If VEYLQON cannot verify your previously signed-in account on launch, allow only typed local informational questions without account, microphone or phone access?'))await setLocalField('offlineText',value)}}/>}
     <Text style={styles.muted}>Local arithmetic, percentages, temperature and compatible-unit conversions are always available. Numeric follow-ups use only the last local result for up to 90 seconds. Agent mode sends the request and safe computed tool results to the configured first-party VEYLQON model. It can reason, calculate and generate code drafts. It cannot execute code automatically, browse the screen, access private mail or modify accounts. Code drafts are cleared on unrelated requests, leaving AIR or signing out. Refine sends the current draft only after another review.</Text>
     <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Enable complex requests and code generation</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} disabled={!local.cloud||busy} value={!!local.cloud&&!!local.agent} onValueChange={async v=>{if(!v||await ask('AIR Agent permission','Allow AIR to send complex text requests and bounded calculator/conversion results to the configured VEYLQON model? The model cannot run code or make external changes; optional Python execution has its own separate review.'))setLocalField('agent',v).catch(fail)}}/></View>
     <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Allow reviewed Python runs on isolated execution host</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} disabled={!local.cloud||!local.agent||busy} value={!!local.cloud&&!!local.agent&&!!local.pythonExecution} onValueChange={async v=>{if(!v||await ask('Python execution permission','Allow sending a generated Python draft to a configured isolated VEYLQON execution host only after you review that exact draft and confirm each run? No phone access, network, shell, or persistent files.'))setLocalField('pythonExecution',v).catch(fail)}}/></View>
     <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Read my pending Life OS tasks (no AI upload)</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} disabled={busy} value={!!local.lifeRead} onValueChange={async v=>{if(!v||await ask('Life OS read permission','Allow AIR to retrieve up to twelve recent pending Life OS tasks from your signed-in account when you explicitly ask? No data goes to the model.'))setLocalField('lifeRead',v).catch(fail)}}/></View>
     <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Create Life OS tasks after exact-title review</Text><Switch trackColor={{false:'#35434B',true:'#B13644'}} thumbColor={'#FF8992'} disabled={busy} value={!!local.lifeWrite} onValueChange={async v=>{if(!v||await ask('Life OS task creation','Allow direct requests such as “create Life OS task titled Practice Kannada”. AIR will show the exact title and require confirmation before each save.'))setLocalField('lifeWrite',v).catch(fail)}}/></View>
     <Text style={styles.muted}>Model configuration: {agentState==='configured'?'configured (runtime not tested)':agentState==='unconfigured'?'not configured':agentState==='checking'?'checking…':agentState==='unavailable'?'unavailable':'not checked'}</Text>
     <Button disabled={busy||agentState==='checking'||!login?.token} label="Check Agent configuration" onPress={async()=>{setAgentState('checking');try{const ready=await agentAvailability({origin,token:login.token,fetcher:streamingFetch});if(context.current.account===account)setAgentState(ready?'configured':'unconfigured')}catch{if(context.current.account===account)setAgentState('unavailable')}}}/>
    </View>
    {!!error&&<Text style={styles.warning}>{error}</Text>}
    <Button label="Turn off microphone and floating AIR" onPress={()=>wakeMode('off')}/>
    <Button label="Clear latest command and response" onPress={()=>{modelHistory.current=[];localModelHistory.current=[];localNumber.current=null;alarmContext.current=null;setPublicReferences(null);abort.current?.abort();bridge?.stopReply();setHeard('');setAnswer('');setSessionTurns([]);setArtifact(null);setExecutionResult(null);setPlanProgress(null);planVisible.current=false;setDraft('')}}/>
  </ScrollView></SafeAreaView>
 </Modal>
 </SafeAreaView>
}
export default function App(){return <SafeAreaProvider><AIR/></SafeAreaProvider>}
