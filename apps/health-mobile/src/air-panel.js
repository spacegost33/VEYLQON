import {mineralPaint,mineralObject} from './theme.mjs';
import {Linking, AppState, Modal, ScrollView, Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import React,{useEffect,useRef,useState} from 'react';
import * as SQLite from 'expo-sqlite';
import {localAirTime,airTime,detectAirLanguage,actionPrompt,normalizeVoiceCommand} from './air-language.mjs';
import {airIntent,invokeAir,airScopes} from './air-core.mjs';
import {classifyAirIntent} from './air-model.mjs';
import {interpretAirOnDevice} from './air-offline';
import {airPermissionKey,airPermissionRecord,updateAirPermission} from './air-permissions.mjs';
import {AirMic,speakAir,stopAirSpeech,downloadOfflineSpeech} from './air-voice';
const db=SQLite.openDatabaseSync('veylqon-air-permissions.db');
db.execSync('CREATE TABLE IF NOT EXISTS grants(owner TEXT PRIMARY KEY, settings TEXT NOT NULL); CREATE TABLE IF NOT EXISTS speech_language(owner TEXT PRIMARY KEY, value TEXT NOT NULL)');
const descriptions={
 microphone:{name:'Microphone',details:'Listen for one spoken request after you tap or use the AIR wake word. Audio is not saved by AIR.'},
 networkSpeech:{name:'Android online speech',details:'Allow Android speech recognition to process audio using its recognition service. Leave off for offline-only voice recognition.'},
 workout:{name:'Workout control',details:'Start, pause, resume or finish recording your run when you clearly ask. GPS permission remains separate. Finishing opens a review; AIR does not save, share or delete workouts.'},
 cloud:{name:'VEYLQON model',details:'Send the text of requests AIR cannot understand locally to the configured VEYLQON AIR server. No audio is sent by AIR.'}
};
function readGrants(key){try{return airPermissionRecord(JSON.parse(db.getFirstSync('SELECT settings FROM grants WHERE owner=?',key)?.settings||'{}'))}catch{return airPermissionRecord(null)}}
export default function AirPanel({account,origin,handlers,close,request,openModels,activation=0}) {
 const key=airPermissionKey(origin,account);
 const [grants,setGrants]=useState(()=>readGrants(key)),grantRef=useRef(grants);
 const temporary=useRef(new Set());
 const [text,setText]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[listening,setListening]=useState(false);
 const [language,setLanguage]=useState(()=>{try{const v=db.getFirstSync('SELECT value FROM speech_language WHERE owner=?',key)?.value;return ['en','kn','hi'].includes(v)?v:'en'}catch{return 'en'}}),[available,setAvailable]=useState(false),[chatAvailable,setChatAvailable]=useState(false),[settings,setSettings]=useState(false);
 const epoch=useRef(0);
 const [dialog,setDialog]=useState(null),[dialogVoiceReady,setDialogVoiceReady]=useState(false),[dialogHint,setDialogHint]=useState(''),[setupStatus,setSetupStatus]=useState(''),[setupBusy,setSetupBusy]=useState(false),pending=useRef(null),live=useRef(true),inFlight=useRef(false),inference=useRef(null);
 const resolveDialog=(value)=>{let resolve=pending.current;pending.current=null;setDialog(null);setDialogVoiceReady(false);setDialogHint('');resolve?.(value)};
 const prompt=(kind,title,details,scope)=>new Promise(resolve=>{
   if(!live.current||pending.current){resolve(false);return}
   pending.current=resolve;setDialogVoiceReady(false);setDialogHint('');setDialog({kind,title,details,scope});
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
   request('/api/ai/providers').then(list=>{if(live.current){const provider=Array.isArray(list)&&list.find(p=>p.available&&p.id==='veylqon');setAvailable(!!provider);setChatAvailable(provider?.chatAvailable===true)}}).catch(()=>{});
   const sub=AppState.addEventListener('change',state=>{
     if(state!=='active') {epoch.current++;stopAirSpeech();inference.current?.abort();temporary.current.clear();if(pending.current)resolveDialog(false)}
   });
   return()=>{live.current=false;epoch.current++;inference.current?.abort();sub.remove();pending.current?.(false);pending.current=null;temporary.current.clear();stopAirSpeech()};
 },[]);
 useEffect(()=>{
   if(dialog?.kind!=='action'||activation<=0||!grantRef.current.microphone)return;
   let active=true;
   speakAir(dialog.details,language).then(ok=>{if(active&&ok&&live.current&&AppState.currentState==='active')setDialogVoiceReady(true)});
   return()=>{active=false};
 },[dialog,activation,language]);
 function confirmVoice(raw){
   const phrase=normalizeVoiceCommand(raw).trim().toLowerCase();
   if(/^(?:yes|confirm|yes please|go ahead|ಹೌದು|ಸರಿ|ಮಾಡು|हाँ|हां|ठीक है|करो)$/u.test(phrase))resolveDialog(true);
   else if(/^(?:no|cancel|stop|ಬೇಡ|ಇಲ್ಲ|नहीं|रद्द करो)$/u.test(phrase))resolveDialog(false);
   else setDialogHint('Say confirm or cancel, or use the buttons.');
 }
 async function run(raw){
   if(inFlight.current||!live.current||AppState.currentState!=='active')return;
   const generation=++epoch.current,stillCurrent=()=>live.current&&epoch.current===generation&&AppState.currentState==='active';
   raw=normalizeVoiceCommand(raw).slice(0,1200);setText(raw);
   if(!raw){setMessage('I’m here. What can I help with?');return}
   let id=airIntent(raw),replyLanguage=detectAirLanguage(raw,'auto'),inferred=false;
   const report=(reply,lang=replyLanguage,complete=false)=>{if(stillCurrent()){setMessage(reply);speakAir(reply,lang).then(ok=>{if(complete&&activation>0&&stillCurrent()&&!inFlight.current){if(ok)close();else setTimeout(()=>{if(stillCurrent()&&!inFlight.current)close()},1500)}})}};
   if(localAirTime(raw)){report(airTime(replyLanguage),replyLanguage,true);return}
   inFlight.current=true;setBusy(true);setMessage('');
   try{
     if(!id){
       const candidate=classifyAirIntent(raw);
       if(candidate){id=candidate.action;inferred=true}
     }
     if(!id){
       const controller=new AbortController();inference.current=controller;
       const parsed=await interpretAirOnDevice(raw,{signal:controller.signal,language:language==='en'?'auto':language});
       if(controller.signal.aborted)return;
       if(!stillCurrent())return;
       if(parsed){id=parsed.action;replyLanguage=parsed.language;inferred=true;if(id==='answer'||id==='clarify'){report(parsed.reply,replyLanguage,true);return}}
     }
     if(!id){
       if(!available)throw Error('The VEYLQON model is not connected yet. I can still control runs, open Health screens or your day planner, and tell the time offline.');
       if(!await ensure('cloud')){report('No text was sent.');return}
       if(!stillCurrent())return;
       const parsed=await request('/api/ai/air-intent','POST',{text:raw,provider:'veylqon',consent:true,language:language==='en'?'auto':language});
       if(!stillCurrent())return;
       id=parsed.action;replyLanguage=parsed.language;inferred=true;
       if(id==='answer'||id==='clarify'){report(parsed.reply,replyLanguage,true);return}
     }
     if(id==='time.now'){report(airTime(replyLanguage),replyLanguage,true);return}
     if(!Object.hasOwn(airScopes,id))throw Error('AIR could not verify the requested action.');
     if(id.startsWith('health.run.')){
       if(!await ensure('workout')){report('Workout control was not granted.');return}
       // A model's prediction is not an authorization. Exact unambiguous commands
       // can run hands-free after explicit persistent permission.
       if(inferred&&!await prompt('action','Confirm action',actionPrompt(id,replyLanguage)||(id==='health.run.finish'?'Stop your run and open the review screen?':'Continue with this workout action?'))){report('No action taken.');return}
     } else if(inferred&&id!=='life.capture'&&!await prompt('action','Confirm action',({'life.plan.open':'Open Life OS to plan your day?','health.coach.open':'Open your Health coach?','health.map.open':'Open your map?','health.history.open':'Open your activity history?','health.feed.open':'Open your feed?','health.progress.open':'Open your progress?','health.messages.open':'Open your messages?','health.profile.open':'Open your profile?'})[id]||'Open this screen?')){report('No action taken.');return}
     if(!stillCurrent())return;
     if(id==='life.capture'){report('Open VEYLQON Life OS to review and save your task or reminder.');return}
     if(id==='life.plan.open'){try{await Linking.openURL('novax://air-day-plan');close()}catch{report('Install or update VEYLQON Life OS to plan your day.')}return}
     const result=await invokeAir(id,{account,grants:new Set(allowed('workout')?['health.recordWorkout']:[]),handlers});
     if(result)report(result,replyLanguage,true);
   }catch(e){if(stillCurrent())setMessage(e.message||'AIR couldn’t complete that action.')}
   finally{inFlight.current=false;inference.current=null;temporary.current.delete('workout');temporary.current.delete('cloud');if(live.current)setBusy(false)}
 }
 async function beforeListen(){
   epoch.current++;
   if(!await ensure('microphone'))return false;
   temporary.current.delete('microphone');
   const offlineOnly=!allowed('networkSpeech');temporary.current.delete('networkSpeech');return {offlineOnly};
 }
 const S=styles(),status=busy?'Working…':listening?'Listening…':'Ready to help';
 const btn=(label,fn,primary=false,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={fn} style={[S.button,primary&&S.primary,disabled&&{opacity:.5}]}><Text style={primary?S.primaryText:S.text}>{label}</Text></Pressable>;
 return <Modal transparent animationType="fade" onRequestClose={()=>{if(dialog)resolveDialog(false);else if(settings)setSettings(false);else if(!busy)close()}}>
  <View style={S.overlay}><ScrollView style={{maxHeight:'94%',width:'100%'}} contentContainerStyle={S.sheet} keyboardShouldPersistTaps="handled">
   <View style={S.row}><View><Text style={S.eyebrow}>VEYLQON</Text><Text style={S.title}>AIR</Text></View><View style={S.row}>{btn('Permissions',()=>setSettings(true),false,busy||listening)}{btn('Close',close,false,busy)}</View></View>
   <View style={S.hero}><View style={[S.orb,listening&&S.orbActive]}><Ionicons name={listening?'mic':'sparkles-outline'} size={48} color={mineralPaint('#E7EFF0','color')}/></View><Text style={S.heading}>{status}</Text><Text style={S.muted}>Speak or type naturally. AIR understands supported requests locally first.</Text><Text style={S.badge}>{chatAvailable?'Offline-first · VEYLQON chat connected':available?'Offline-first · VEYLQON intent model connected':'Offline-first · server not connected'}</Text></View>
   {!!message&&<View style={S.reply}><Text style={S.eyebrow}>AIR RESPONSE</Text><Text accessibilityLiveRegion="polite" style={S.replyText}>{message}</Text></View>}
   <AirMic key={activation} autoListen={activation>0} language={language} disabled={busy||!!dialog||settings} beforeListen={beforeListen} onListening={setListening} onNoSpeech={()=>{if(activation>0&&!inFlight.current&&live.current)close()}} onTranscript={run}/>
   <View style={S.row}><TextInput accessibilityLabel="Type an AIR command" style={S.input} placeholder="Ask AIR anything" placeholderTextColor={mineralPaint('#ADC2D4','color')} value={text} onChangeText={setText} maxLength={1200} editable={!busy&&!listening} onSubmitEditing={()=>{if(!listening)run(text)}}/>{btn('Send',()=>run(text),true,busy||listening||!text.trim())}</View>
   <View style={S.row}>{btn('Record my run',()=>run('record my run'),false,busy||listening)}{btn('Open coach',()=>run('open coach'),false,busy||listening)}</View>
  </ScrollView>
  {(settings||dialog)&&<View style={S.shade} accessibilityViewIsModal><ScrollView style={{maxHeight:'85%',width:'100%'}} contentContainerStyle={S.permission}>
   {dialog?<><Text style={S.eyebrow}>{dialog.kind==='permission'?'AIR PERMISSION':'AIR ACTION'}</Text><Text style={S.heading}>{dialog.title}</Text><Text style={S.text}>{dialog.details}</Text>
    {dialog.kind==='permission'?<>{btn('Allow and remember',()=>resolveDialog('always'),true)}{btn('Allow this time',()=>resolveDialog('once'))}{btn('Not now',()=>resolveDialog(false))}</>:<>{dialogVoiceReady&&<AirMic label="Say confirm or cancel" autoListen language={language} beforeListen={()=>({offlineOnly:!grantRef.current.networkSpeech})} onTranscript={confirmVoice}/>} {!!dialogHint&&<Text style={S.muted}>{dialogHint}</Text>}{btn('Confirm',()=>resolveDialog(true),true)}{btn('Cancel',()=>resolveDialog(false))}</>}
   </>:<><View style={S.row}><Text style={S.heading}>AIR permissions</Text>{btn('Done',()=>setSettings(false),false,setupBusy)}</View><Text style={S.muted}>Saved for this account and device. Change any permission here.</Text>
    {Object.entries(descriptions).map(([scope,info])=><View key={scope} style={S.permissionRow}><Text style={S.headingSmall}>{info.name}</Text><Text style={S.muted}>{info.details}</Text>{btn(grants[scope]?'Revoke':'Grant',async()=>{try{if(grants[scope])save(scope,false);else{const answer=await prompt('permission',info.name,info.details,scope);if(answer==='always')save(scope,true);else if(answer==='once')temporary.current.add(scope)}}catch(e){setMessage(e.message)}},grants[scope])}</View>)}
    <Text style={S.headingSmall}>Spoken language</Text><View style={S.row}>{Object.entries({en:'English / mixed',kn:'ಕನ್ನಡ',hi:'हिन्दी'}).map(([id,name])=><Pressable key={id} accessibilityRole="button" accessibilityState={{selected:language===id}} style={[S.button,language===id&&S.primary]} onPress={()=>{try{db.runSync('INSERT INTO speech_language(owner,value) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET value=excluded.value',key,id);setLanguage(id)}catch(e){setSetupStatus('Could not save language.')}}}><Text style={language===id?S.primaryText:S.text}>{name}</Text></Pressable>)}</View>
    <Text style={S.muted}>Offline speech needs an installed Android language model. On supported Android 14+ devices, mixed-language switching uses installed languages automatically.</Text>
    {btn(setupBusy?'Opening Android…':'Download selected speech language',async()=>{setSetupBusy(true);setSetupStatus('');try{const result=await downloadOfflineSpeech(language);if(live.current)setSetupStatus(result.status==='download_success'?'Speech language downloaded.':result.status==='opened_dialog'?'Complete the Android download prompt.':'Download canceled.')}catch(e){if(live.current)setSetupStatus(e.message)}finally{if(live.current)setSetupBusy(false)}},false,setupBusy)}
    {!!setupStatus&&<Text style={S.muted}>{setupStatus}</Text>}
    {!!openModels&&<>{btn('Manage offline AI model packs',openModels,false,setupBusy)}<Text style={S.muted}>The small command model is included. Install an optional local language model for more flexible questions (download requires Wi-Fi and storage).</Text></>}
   </>}
  </ScrollView></View>}
  </View>
 </Modal>;
}
const styles=mineralObject(()=>(StyleSheet.create({
 overlay:{flex:1,backgroundColor:mineralPaint('#02060FC0','background'),justifyContent:'center',padding:12},
 sheet:{backgroundColor:mineralPaint('#101B30','background'),borderRadius:24,padding:18,gap:15,borderWidth:1,borderColor:mineralPaint('#6F9C98','border')},
 row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
 title:{fontSize:29,fontWeight:'900',color:mineralPaint('#E7EFF0','color')},
 eyebrow:{fontSize:11,fontWeight:'800',letterSpacing:1.6,color:mineralPaint('#ADC2D4','color')},
 heading:{fontSize:20,fontWeight:'800',color:mineralPaint('#E7EFF0','color')},
 headingSmall:{fontSize:16,fontWeight:'800',color:mineralPaint('#E7EFF0','color')},
 text:{color:mineralPaint('#F5F7FF','color'),lineHeight:21},
 muted:{color:mineralPaint('#ADC2D4','color'),lineHeight:20},
 hero:{alignItems:'center',gap:10,paddingVertical:18},
 orb:{width:112,height:112,borderRadius:56,alignItems:'center',justifyContent:'center',borderWidth:2,borderColor:mineralPaint('#6F9C98','border'),backgroundColor:mineralPaint('#346B68','background')},
 orbActive:{borderWidth:5},badge:{fontSize:11,color:mineralPaint('#ADC2D4','color')},
 reply:{padding:15,borderRadius:18,gap:7,backgroundColor:mineralPaint('#263257','background')},replyText:{fontSize:16,lineHeight:24,color:mineralPaint('#F5F7FF','color')},
 button:{minHeight:44,justifyContent:'center',alignItems:'center',paddingHorizontal:13,borderRadius:14,backgroundColor:mineralPaint('#263257','background')},
 primary:{backgroundColor:mineralPaint('#346B68','background')},primaryText:{fontWeight:'800',color:mineralPaint('#F5F7FF','color')},
 input:{flex:1,color:mineralPaint('#F5F7FF','color'),borderRadius:14,borderWidth:1,borderColor:mineralPaint('#407287','border'),padding:12,minHeight:44},
 shade:{...StyleSheet.absoluteFillObject,justifyContent:'center',padding:12,backgroundColor:'rgba(0,0,0,0.62)'},
 permission:{backgroundColor:mineralPaint('#101B30','background'),padding:18,borderRadius:22,gap:14,borderWidth:1,borderColor:mineralPaint('#6F9C98','border')},
 permissionRow:{borderBottomWidth:1,borderBottomColor:mineralPaint('#407287','border'),paddingBottom:12,gap:7}
})));
