import {mineralPaint,mineralObject} from './theme.mjs';
import React,{useState,useEffect,useRef} from 'react';
import {View,Text,TextInput,ScrollView,Pressable,Switch,Alert,ActivityIndicator,NativeModules,Platform,KeyboardAvoidingView,AppState} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import * as FS from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';
import {chromeCard} from './chrome';
import {Bubble} from './motion';
import {offlineThreads,saveOfflineThread,deleteOfflineThread,preferredOfflineModel,setPreferredOfflineModel} from './local';
import {transferStatus,runtimeOptions,MODEL_PACKS,modelById,preferredInstalledModel,canInstall,coachMessages,safetyReply,safeResult,trainingSummary} from './offline-coach-model.mjs';

const cyan=()=>mineralPaint("#00F5FF","accent"),lime=()=>mineralPaint("#ADFF00","success"),white=()=>mineralPaint("#F5FFFF","text"),muted=()=>mineralPaint("#9CBAC1","muted"),row={flexDirection:'row',alignItems:'center',gap:9};
const bridge=NativeModules.NovaLocalModel;
const modelsDir=()=>FS.documentDirectory+'nova-models/';
const file=(id,part=false)=>modelsDir()+id+'.gguf'+(part?'.part':'');
const txt=(color,size,weight='500')=>({color,fontSize:size,fontWeight:weight});
const T=({children,color=white(),size=15,bold=false,style})=><Text style={[txt(color,size,bold?'800':'500'),style]}>{children}</Text>;
const M=({children})=><T color={muted()} size={13}>{children}</T>;
const Card=({children,style})=><View style={[chromeCard(),{padding:14,gap:10},style]}>{children}</View>;
const I=({name,color=cyan(),size=22})=><Ionicons name={name} color={color} size={size}/>;
const Button=({title,onPress,secondary=false,disabled=false,icon})=><Bubble accessibilityRole="button" onPress={onPress} disabled={disabled} style={{...row,justifyContent:'center',backgroundColor:secondary?mineralPaint("#102A30","background"):lime(),minHeight:45,borderRadius:21,borderWidth:1,borderColor:secondary?cyan():lime(),padding:10,opacity:disabled?.45:1,elevation:disabled?0:4,shadowColor:secondary?cyan():lime()}}>{icon&&<I name={icon} color={secondary?cyan():mineralPaint("#000","color")} size={19}/>}<T bold color={secondary?white():mineralPaint("#000","color")} style={{flexShrink:1,textAlign:'center'}}>{title}</T></Bubble>;
const IconButton=({name,label,onPress,disabled=false})=><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{padding:8,opacity:disabled?.4:1}}><I name={name}/></Pressable>;
import {acquireLocalModel,releaseLocalModel,localModelBusy,verifiedModelPacks as verified} from './local-model-lease.mjs';

export default function OfflineCoach({manager=false,user,today,activities,registerBack,exit}){
 const [page,P]=useState('models'),[packs,PS]=useState({}),[device,DE]=useState(null),[selected,SE]=useState('qwen-lite'),[threads,TH]=useState([]),[thread,TR]=useState(null),[draft,DR]=useState(''),[share,SH]=useState(false),[status,ST]=useState(''),[error,ER]=useState(''),[progress,PR]=useState(0),[job,JOB]=useState(''),[pending,PE]=useState(''),[busyRefresh,BR]=useState(false);
 const alive=useRef(true),current=useRef(null),scroll=useRef(null),selectedRef=useRef(null);
 const owner=user.id;
 const [partial,Partial]=useState({});
 const updateThreads=()=>{if(alive.current)TH(offlineThreads(owner))};
 async function refresh(openInstalled=false){
  if(alive.current)BR(true);
  try{
   const info=Platform.OS==='android'&&bridge?await bridge.deviceInfo():{supported:false,totalRam:0,freeBytes:0};
   await FS.makeDirectoryAsync(modelsDir(),{intermediates:true});
   const installed={},parts={};for(const p of MODEL_PACKS){parts[p.id]=(await FS.getInfoAsync(file(p.id,true))).size||0;const f=await FS.getInfoAsync(file(p.id));installed[p.id]=f.exists&&!f.isDirectory}
   if(alive.current){DE(info);PS(installed);Partial(parts);const choice=preferredInstalledModel(installed,selectedRef.current||preferredOfflineModel());selectedRef.current=choice;SE(choice||'qwen-lite');setPreferredOfflineModel(choice);updateThreads();if(openInstalled&&choice&&info.supported)P('chat')}
  }catch(e){if(alive.current)ER(e.message||'Could not inspect model packs.')}
  finally{if(alive.current)BR(false)}
 }
 useEffect(()=>{alive.current=true;refresh(!manager);const subscription=AppState.addEventListener('change',s=>{if(s==='background'&&current.current)cancel(false);if(s==='active'&&!current.current)refresh()});return()=>{alive.current=false;subscription.remove();cancel(false)}},[]);
 const cancel=(show=true)=>{
  const j=current.current;if(!j)return;
  j.cancelled=true;if(show&&alive.current)ST('Stopping…');
  // Native work is awaited by its owning task before releasing the global lease.
  if(j.download)j.download.pauseAsync().catch(()=>{});
  if(j.context)j.context.stopCompletion().catch(()=>{});
 };
 const back=()=>{if(current.current){Alert.alert('Stop current operation?','The unfinished operation will be cancelled.',[{text:'Stay',style:'cancel'},{text:'Stop',onPress:()=>cancel()}]);return true}if(page!=='models'){P(page==='history'?'chat':'models');return true}return false};
 useEffect(()=>registerBack?.(back),[page,job,registerBack]);
 function start(kind){const j={kind,cancelled:false};if(!acquireLocalModel(j)){ER('Another local model operation is finishing. Try again shortly.');return null}current.current=j;JOB(kind);ER('');PR(0);return j}
 function finish(j){releaseLocalModel(j);if(current.current===j)current.current=null;if(alive.current){JOB('');ST('');PE('');PR(0);refresh()}}
 async function download(p){
  const j=start('download');if(!j)return;
  const tmp=file(p.id,true);
  let discard=false;
  try{
   if(!bridge)throw Error('Local AI unavailable.');
   await FS.makeDirectoryAsync(modelsDir(),{intermediates:true});
   const info=await bridge.deviceInfo();
   let offset=(await FS.getInfoAsync(tmp)).size||0;
   const reason=canInstall(p,{...info,freeBytes:info.freeBytes+offset});if(reason)throw Error(reason);
   for(;;){
    if(j.cancelled)return;
    if(offset&&await bridge.sha256(tmp)===p.sha256)break;
    ST((offset?'Resuming ':'Downloading ')+p.name+'…');
    const started=Date.now();
    j.download=FS.createDownloadResumable(p.url,tmp,{},e=>{
     if(!alive.current||j.cancelled)return;
     const bytes=e.totalBytesWritten;
     PR(e.totalBytesExpectedToWrite>0?Math.min(1,bytes/e.totalBytesExpectedToWrite):0);
     ST(p.name+' · '+(bytes/1e6).toFixed(1)+' MB · '+(Math.max(0,bytes-offset)/Math.max(1000,Date.now()-started)/1000).toFixed(1)+' MB/s');
    },offset?String(offset):undefined);
    const result=await j.download.downloadAsync();j.download=null;
    if(j.cancelled)return;
    const state=transferStatus(offset,result?.status);
    if(state==='restart'){
     await FS.deleteAsync(tmp,{idempotent:true});offset=0;PR(0);
     if((await bridge.deviceInfo()).freeBytes<p.minFree)throw Error('Free space to restart this download.');
     continue;
    }
    if(state!=='verify'){discard=true;throw Error('Download failed. Check your network and retry.')}
    break;
   }
   ST('Verifying the model…');
   const actual=await bridge.sha256(tmp);if(j.cancelled)return;
   if(actual!==p.sha256){discard=true;throw Error('File verification failed. Download a fresh copy.')}
   ST('Checking offline inference…');
   const memory=await bridge.deviceInfo();
   if(memory.lowMemory||memory.availableRam<(p.id==='qwen-lite'?650:1400)*1024**2)throw Error('Close other apps and resume to finish setup.');
   if(j.cancelled)return;
   const {initLlama}=require('llama.rn');
   j.context=await initLlama(runtimeOptions(tmp));
   if(j.cancelled)return;
   const check=await j.context.completion({messages:[{role:'user',content:'Say hello.'}],temperature:0,n_predict:12});
   if(j.cancelled)return;
   if(!check.text?.trim())throw Error('Model startup check failed. Please retry.');
   await j.context.release();j.context=null;
   if(j.cancelled)return;
   await FS.moveAsync({from:tmp,to:file(p.id)});
   verified.add(p.id);
   if(alive.current&&!j.cancelled){PS(old=>({...old,[p.id]:true}));activateModel(p.id)}
  }catch(e){if(alive.current&&!j.cancelled)ER(e.message||'Setup failed.')}
  finally{
   if(j.context)await j.context.release().catch(()=>{});
   if(discard||j.discard)await FS.deleteAsync(tmp,{idempotent:true}).catch(()=>{});
   finish(j);
  }
 }
 function confirmDownload(p){Alert.alert('Download '+p.name+'?',p.sizeLabel+' using your internet connection. Wi-Fi is recommended. The verified model stays on this device until removed.',[{text:'Cancel',style:'cancel'},{text:'Download',onPress:()=>download(p)}])}
 function remove(p){Alert.alert('Remove model?',p.name+' will be deleted from device storage. Your local conversations will remain.',[{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:async()=>{const j=start('delete');if(!j)return;try{await FS.deleteAsync(file(p.id),{idempotent:true});verified.delete(p.id)}catch(e){ER(e.message)}finally{finish(j)}}}])}
 function newChat(){TR(null);DR('');ER('');P('chat')}
 function activateModel(id){selectedRef.current=id;SE(id);setPreferredOfflineModel(id);newChat()}
 function openChat(t){TR(t);DR('');ER('');P('chat')}
 async function send(){
  const q=draft.trim(),p=modelById(selected);if(!q||!p||!packs[p.id])return;
  const j=start('inference');if(!j)return;
  const before=thread||{id:Crypto.randomUUID(),title:q.slice(0,60),created:Date.now(),turns:[]};
  DR('');PE(q);
  try{
   let answer=safetyReply(q);
   if(!answer){
    if(!bridge)throw Error('Local model support is not installed in this build.');
    const info=await bridge.deviceInfo();if(!info.supported||info.lowMemory||info.availableRam<(p.id==='qwen-lite'?650:1400)*1024**2)throw Error('Not enough available memory. Close other apps and try Lite.');
    if(!verified.has(p.id)){ST('Checking model…');if(await bridge.sha256(file(p.id))!==p.sha256){throw Error('The model failed integrity verification. Remove it and download again.')}verified.add(p.id)}
    if(j.cancelled)return;
    ST('Loading '+p.name+'…');
    // Lazy import: normal VEYLQON Health screens do not initialize native inference.
    const {initLlama}=require('llama.rn');
    j.context=await initLlama(runtimeOptions(file(p.id)));
    if(j.cancelled)return;
    ST('Thinking on your device…');
    const result=await j.context.completion({messages:coachMessages(q,before.turns,share?trainingSummary(activities,today):''),n_predict:220,temperature:0.25,stop:['<|im_end|>','<|endoftext|>']});
    if(j.cancelled)return;
    answer=safeResult(result.text);
   }
   if(alive.current&&!j.cancelled){const next={...before,updated:Date.now(),turns:[...before.turns,{id:Crypto.randomUUID(),question:q,reply:answer,model:p.name,created:Date.now()}].slice(-100)};saveOfflineThread(owner,next);TR(next);updateThreads()}
  }catch(e){if(alive.current&&!j.cancelled){ER(e.message||'Local inference failed.');DR(q)}}
  finally{if(j.context)await j.context.release().catch(()=>{});finish(j)}
 }
 const reasonFor=p=>canInstall(p,device&&{...device,freeBytes:device.freeBytes+(partial[p.id]||0)});
 const title=page==='models'?'Resource manager':page==='history'?'Offline history':'Offline Coach';
 const header=<View style={{...row,borderBottomWidth:1,borderColor:mineralPaint("#21454B","border"),padding:10}}><IconButton name="chevron-back" label="Back" onPress={()=>{if(!back())exit()}}/><View style={{flex:1}}><T bold size={18}>{title}</T><M>ON-DEVICE · PRIVATE</M></View>{page==='chat'&&<><IconButton name="time-outline" label="Offline chat history" disabled={!!job} onPress={()=>P('history')}/><IconButton name="add" label="New offline conversation" disabled={!!job} onPress={newChat}/></>}</View>;
 const notice=error?<Card style={{borderColor:mineralPaint("#A76351","border")}}><T color={mineralPaint("#FFBCA2","color")} size={13}>{error}</T></Card>:null;
 const working=job?<Card><View style={row}><ActivityIndicator color={cyan()}/><View style={{flex:1}}><T>{status||'Working…'}</T>{job==='download'&&<M>{Math.round(progress*100)}% · leaving pauses download</M>}</View>{job==='download'&&<IconButton name="pause" label="Pause and keep file" onPress={()=>cancel()}/>}<IconButton name="close" label="Cancel operation" onPress={()=>{if(current.current)current.current.discard=true;cancel()}}/></View>{job==='download'&&<View style={{backgroundColor:mineralPaint("#213B40","background"),height:6,borderRadius:6,overflow:'hidden'}}><View style={{width:Math.round(progress*100)+'%',height:6,backgroundColor:lime()}}/></View>}</Card>:null;
 return <KeyboardAvoidingView style={{flex:1,backgroundColor:mineralPaint("#000","background")}} behavior={Platform.OS==='ios'?'padding':undefined}>{header}
 {page==='models'?<ScrollView contentContainerStyle={{padding:13,gap:12,paddingBottom:25}}>
 <Card style={{borderColor:cyan(),overflow:'hidden',minHeight:132}}><View style={row}><View style={{borderColor:cyan(),borderWidth:1,borderRadius:30,width:58,height:58,justifyContent:'center',alignItems:'center',backgroundColor:mineralPaint("#053D44","background"),elevation:2,shadowColor:cyan()}}><I name="sparkles" size={31}/></View><View style={{flex:1}}><T bold size={24}>Your coach. Your device.</T><M>No AI API key or per-message fee.</M></View></View><M>Optional, experimental offline AI powered by Qwen open-weight models. Not a medical or emergency service.</M></Card>
 {notice}{working}
 {device&&!device.supported&&<Card><M>Offline inference requires a supported 64-bit ARM Android build. Cloud Coach is still available.</M></Card>}
 {device?.supported&&<Card><View style={row}><I name="phone-portrait-outline"/><T bold>Device capacity</T></View><M>{(device.totalRam/1024**3).toFixed(1)} GB RAM · {(device.freeBytes/1024**3).toFixed(1)} GB storage available</M></Card>}
 {MODEL_PACKS.map(p=><Card key={p.id} style={{borderColor:p.id===selected&&packs[p.id]?lime():mineralPaint("#31545B","border")}}><View style={row}><I name="hardware-chip-outline" size={28}/><View style={{flex:1}}><T bold size={18}>{p.name}</T><M>{p.base} · Q4_K_M · {p.sizeLabel}</M></View><T color={packs[p.id]?lime():muted()} bold size={12}>{packs[p.id]?'INSTALLED':'OPTIONAL'}</T></View><M>{p.id==='qwen-lite'?'Lightweight model · recommended 3 GB RAM or more.':'Larger model · recommended 6 GB RAM or more.'}</M>{packs[p.id]?<View style={row}><View style={{flex:1}}><Button title="Use model" icon="chatbubble-outline" disabled={!!job||!device?.supported} onPress={()=>activateModel(p.id)}/></View><Button title="Remove" secondary disabled={!!job} onPress={()=>remove(p)}/></View>:<Button title={partial[p.id]?'Resume · '+(partial[p.id]/1e6).toFixed(1)+' MB saved':'Download · '+p.sizeLabel} icon="download-outline" disabled={!!job||busyRefresh||!device?.supported||!!reasonFor(p)} onPress={()=>partial[p.id]?download(p):confirmDownload(p)}/>}
 {!!partial[p.id]&&!job&&<Button title="Discard partial file" secondary onPress={async()=>{if(localModelBusy())return;try{await FS.deleteAsync(file(p.id,true),{idempotent:true});refresh()}catch(e){ER(e.message)}}}/>}
 {!packs[p.id]&&device?.supported&&!!reasonFor(p)&&<M>{reasonFor(p)}</M>}</Card>)}
 <Button secondary title="Offline chat history" icon="time-outline" disabled={!!job} onPress={()=>P('history')}/>
 <Button secondary title="Refresh device storage" disabled={!!job||busyRefresh} onPress={()=>refresh()}/>
 <M>Model weights: Qwen, Apache 2.0. Local chats stay on this device, are not uploaded, and are cleared on sign-out. Internet is required only to download the model and for normal cloud features.</M>
 </ScrollView>:page==='history'?<ScrollView contentContainerStyle={{padding:13,gap:10}}>{notice}<M>Only conversations on this device. No cloud synchronization.</M>{!threads.length&&<Card><M>No offline conversations saved yet.</M></Card>}{threads.map(t=><Card key={t.id}><View style={row}><Pressable style={{flex:1}} onPress={()=>openChat(t)}><T bold>{t.title}</T><M>{new Date(t.updated||t.created).toLocaleString()} · {t.turns.length} replies</M></Pressable><IconButton name="trash-outline" label={'Delete '+t.title} onPress={()=>Alert.alert('Delete local conversation?','This cannot be undone.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>{try{deleteOfflineThread(owner,t.id);if(thread?.id===t.id)TR(null);updateThreads()}catch(e){ER(e.message)}}}])}/></View></Card>)}<Button secondary title="Model packs" onPress={()=>P('models')}/></ScrollView>:<>
 <View style={{padding:10,gap:8}}><View style={row}><View style={{flex:1}}><T color={lime()} bold>{modelById(selected)?.name}</T><M>{thread?.title||'New conversation'} · offline</M></View><Button title="Models" secondary disabled={!!job} onPress={()=>P('models')}/></View><View style={{...row,justifyContent:'space-between'}}><View style={{flex:1}}><M>Include local 7-day training totals</M></View><Switch value={share} onValueChange={SH} disabled={!!job} trackColor={{true:mineralPaint("#659900","color")}}/></View>{notice}</View>
 <ScrollView ref={scroll} contentContainerStyle={{padding:12,gap:12,flexGrow:1}} keyboardShouldPersistTaps="handled" onContentSizeChange={()=>scroll.current?.scrollToEnd({animated:false})}>
 {!thread?.turns?.length&&!pending&&<Card><T bold size={20}>Ready when you are.</T><M>Ask about general pacing, workout organization or consistency. Responses can be inaccurate; use your judgement.</M>{['How do I pace an easy run?','How can I organize my training week?'].map(q=><Button key={q} title={q} secondary disabled={!!job} onPress={()=>DR(q)}/>)}</Card>}
 {(thread?.turns||[]).map(t=><View key={t.id} style={{gap:8}}><Card style={{alignSelf:'flex-end',maxWidth:'90%',backgroundColor:mineralPaint("#093840","background"),borderBottomRightRadius:5}}><T>{t.question}</T></Card><Card style={{maxWidth:'95%',borderTopLeftRadius:5}}><View style={row}><I name="sparkles-outline" size={17}/><M>{t.model}</M></View><T>{t.reply}</T></Card></View>)}
 {pending&&<Card style={{alignSelf:'flex-end',maxWidth:'90%'}}><T>{pending}</T></Card>}{working}
 </ScrollView>
 {!packs[selected]?<View style={{padding:12}}><Button title="Install a model to continue" onPress={()=>P('models')}/></View>:<View style={{...row,borderWidth:1,borderColor:cyan(),backgroundColor:mineralPaint("#092428","background"),borderRadius:24,padding:5,margin:10}}><TextInput value={draft} onChangeText={DR} editable={!job} multiline maxLength={800} placeholder="Ask Offline Coach…" placeholderTextColor={muted()} style={{flex:1,color:white(),padding:9,maxHeight:105}}/><IconButton name="send" label="Send offline message" disabled={!!job||!draft.trim()} onPress={send}/></View>}
 </>}
 </KeyboardAvoidingView>
}
