import React,{useEffect,useRef,useState} from 'react';
import {Alert,AppState,Text,TextInput,View,Switch} from 'react-native';
import {AIR_MODEL_PACK,offlineFallback,offlineHelp} from './air-offline-model.mjs';
import {offlineModelStatus,downloadOfflineModel,removeOfflineModel,optionalLocalAnswer,stopOfflineModel} from './air-offline-runtime';
import {localAirConversation} from '../../health-mobile/src/air-conversation.mjs';
import {localAirTime,airTime,detectAirLanguage} from '../../health-mobile/src/air-language.mjs';
import {localAgentTool} from './agent-tools.mjs';
import {localUtility,localFollowUp,rememberLocalNumber} from './air-local-context.mjs';
import {rememberAirAnswer} from '../../health-mobile/src/air-context.mjs';

const approve=(title,message)=>new Promise(resolve=>Alert.alert(title,message,[{text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:'Continue',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));
export function OfflineModelPanel({styles,Button,enabled,onEnabled,offlineText,onOfflineText,disabled=false}){
 const [status,setStatus]=useState(null),[progress,setProgress]=useState(''),[error,setError]=useState('');
 const alive=useRef(true),operation=useRef(null);
 const refresh=async()=>{try{const value=await offlineModelStatus();if(alive.current)setStatus(value);}catch{if(alive.current)setStatus({reason:'Local AI status unavailable.'})}};
 useEffect(()=>{alive.current=true;refresh();return()=>{alive.current=false;operation.current?.abort()}},[]);
 async function install(){
  if(disabled||operation.current||status?.busy)return;
  if(!await approve('Download optional AIR Local Lite?',AIR_MODEL_PACK.model+' · 491 MB from the official Qwen model repository on Hugging Face. Wi-Fi recommended. The model runs on this phone after installation; no account or conversation data is sent to the model repository.'))return;
  if(!alive.current)return;
  const controller=new AbortController();operation.current=controller;setError('');
  try{setProgress('Preparing download…');await downloadOfflineModel({confirmed:true,signal:controller.signal,onProgress:p=>{if(alive.current)setProgress(p)}});
   if(alive.current&&!controller.signal.aborted)await onEnabled(true);
  }catch(e){if(alive.current)setError(e?.message||'Model not installed.')}
  finally{operation.current=null;if(alive.current){setProgress('');await refresh()}}
 }
 async function remove(){
  if(!await approve('Remove offline model?','This removes only the downloaded model weights. Built-in local commands remain available.'))return;
  if(!alive.current)return;
  try{await onEnabled(false);await removeOfflineModel();await refresh()}catch(e){if(alive.current)setError(e?.message||'Could not remove the model.')}
 }
 return <View style={styles.panel}>
  <Text style={styles.text}>Offline answers</Text>
  <Text style={styles.muted}>The trained intent classifier, time, math and supported phone commands are included. AIR Local Lite is an optional small language model for text answers. It may be wrong or slow and cannot perform phone actions.</Text>
  <Text style={styles.muted}>{status?.installed?'Model file downloaded; integrity checked before inference.':AIR_MODEL_PACK.model+' · 491 MB · 64-bit ARM · at least 3 GB RAM recommended'}</Text>
  {!!status?.reason&&<Text style={styles.warning}>{status.reason}</Text>}
  {progress?<><Text accessibilityLiveRegion="polite" style={styles.muted}>{progress}</Text><Button label="Cancel model setup" onPress={()=>{operation.current?.abort();stopOfflineModel()}}/></>:status?.installed?<><View style={styles.row}><Text style={[styles.muted,{flex:1}]}>Use on-device model if online answers are unavailable</Text><Switch value={!!enabled} disabled={disabled||status.busy} onValueChange={v=>onEnabled(v).catch(e=>setError(e.message))}/></View><Button label="Remove offline model" disabled={disabled||status.busy} secondary onPress={remove}/></>:<Button label="Download AIR Local Lite (491 MB)" disabled={disabled||!status||!!status.reason||status.busy} onPress={install}/>}
  <Button secondary label="Refresh offline model status" disabled={!!progress} onPress={refresh}/>
  <View style={styles.row}><Text style={[styles.muted,{flex:1}]}>If account verification is unreachable on launch, allow limited offline text mode</Text><Switch value={!!offlineText} disabled={disabled} onValueChange={v=>onOfflineText(v).catch(e=>setError(e.message))}/></View>
  <Text style={styles.muted}>This mode never grants microphone, phone, messaging, owner voice, cloud or account access. Sign in online for those features.</Text>
  {!!error&&<Text accessibilityLiveRegion="polite" style={styles.warning}>{error}</Text>}
 </View>;
}
// Completely separate from the authenticated AIR UI and native account gate.
// No account token, API, notification data, phone action, or microphone calls.
export function OfflineTextPanel({styles,Button,language='en',modelEnabled=false,onReconnect,onExit}){
 const [input,setInput]=useState(''),[answer,setAnswer]=useState(''),[busy,setBusy]=useState(false);
 const alive=useRef(true),current=useRef(null),last=useRef(''),history=useRef([]),number=useRef(null);
 useEffect(()=>{alive.current=true;const sub=AppState.addEventListener('change',s=>{if(s!=='active'){current.current?.abort();history.current=[];number.current=null;setInput('');setAnswer('')}});return()=>{alive.current=false;current.current?.abort();sub.remove()}},[]);
 const send=async()=>{
  const raw=input.trim();if(!raw||current.current)return;
  const controller=new AbortController();current.current=controller;setBusy(true);setInput('');setAnswer('');
  const lang=detectAirLanguage(raw,language==='en'?'auto':language);
  try{
   const prior=number.current;number.current=null;
   const utility=localFollowUp(raw,prior,{account:'offline-text'})||localUtility(raw,{language:lang})||localAgentTool(raw);
   let reply;
   if(utility){reply=utility.reply;number.current=rememberLocalNumber(utility.number||utility.reply,{account:'offline-text'});}
   else if(localAirTime(raw))reply=airTime(lang);
   else reply=localAirConversation(raw,lang)?.reply||offlineHelp(raw,lang);
   if(!reply&&modelEnabled){
    if(alive.current)setAnswer('Checking the on-device model…');
    const text=await optionalLocalAnswer(raw,{signal:controller.signal,language:lang,history:history.current});
    if(text){reply='On-device model: '+text;history.current=rememberAirAnswer(history.current,raw,text);}
   }
   if(!reply)reply=offlineFallback(raw,last.current,lang,{installed:modelEnabled});
   if(alive.current&&!controller.signal.aborted)setAnswer(reply);
   last.current=raw.trim().toLowerCase();
  }catch{if(alive.current&&!controller.signal.aborted)setAnswer('Local answer unavailable. Ask for time, date or a calculation.')}
  finally{if(current.current===controller)current.current=null;if(alive.current)setBusy(false);}
 };
 return <View style={styles.panel}>
  <Text style={styles.title}>Offline text mode</Text>
  <Text style={styles.muted}>Your account has not been verified online. Only time, date, calculations and permitted on-device model text are available. No account or phone actions will run.</Text>
  <TextInput style={styles.input} value={input} onChangeText={setInput} placeholder="Ask a question or calculation" maxLength={1200} editable={!busy}/>
  <Button label="Ask offline" disabled={busy||!input.trim()} onPress={send}/>
  {!!answer&&<Text accessibilityLiveRegion="polite" style={styles.text}>{answer}</Text>}
  {busy&&<Button secondary label="Cancel answer" onPress={()=>{current.current?.abort();stopOfflineModel();setAnswer('Cancelled.')}}/>}
  <Button label="Reconnect to VEYLQON" disabled={busy} onPress={onReconnect}/>
  <Button secondary label="Return to sign in" disabled={busy} onPress={onExit}/>
 </View>;
}
