import React,{useState,useEffect,useRef} from 'react';
import {View,Text,TextInput,ScrollView,Pressable,Switch,Alert,ActivityIndicator,NativeModules,Platform,KeyboardAvoidingView,AppState} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import * as FS from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';
import {chromeCard} from './chrome';
import {Bubble} from './motion';
import {offlineThreads,saveOfflineThread,deleteOfflineThread,preferredOfflineModel,setPreferredOfflineModel} from './local';
import {MODEL_PACKS,modelById,preferredInstalledModel,canInstall,coachMessages,safetyReply,safeResult,trainingSummary} from './offline-coach-model.mjs';

const cyan='#00F5FF',lime='#ADFF00',white='#F5FFFF',muted='#9CBAC1',row={flexDirection:'row',alignItems:'center',gap:9};
const bridge=NativeModules.NovaLocalModel;
const modelsDir=()=>FS.documentDirectory+'nova-models/';
const file=(id,part=false)=>modelsDir()+id+'.gguf'+(part?'.part':'');
const txt=(color,size,weight='500')=>({color,fontSize:size,fontWeight:weight});
const T=({children,color=white,size=15,bold=false,style})=><Text style={[txt(color,size,bold?'800':'500'),style]}>{children}</Text>;
const M=({children})=><T color={muted} size={13}>{children}</T>;
const Card=({children,style})=><View style={[chromeCard,{padding:14,gap:10},style]}>{children}</View>;
const I=({name,color=cyan,size=22})=><Ionicons name={name} color={color} size={size}/>;
const Button=({title,onPress,secondary=false,disabled=false,icon})=><Bubble accessibilityRole="button" onPress={onPress} disabled={disabled} style={{...row,justifyContent:'center',backgroundColor:secondary?'#102A30':lime,minHeight:45,borderRadius:21,borderWidth:1,borderColor:secondary?cyan:lime,padding:10,opacity:disabled?.45:1,elevation:disabled?0:4,shadowColor:secondary?cyan:lime}}>{icon&&<I name={icon} color={secondary?cyan:'#000'} size={19}/>}<T bold color={secondary?white:'#000'} style={{flexShrink:1,textAlign:'center'}}>{title}</T></Bubble>;
const IconButton=({name,label,onPress,disabled=false})=><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{padding:8,opacity:disabled?.4:1}}><I name={name}/></Pressable>;
let activeJob=null; // One model download or CPU inference across all screen instances.
const verified=new Set();

export default function OfflineCoach({user,today,activities,registerBack,exit}){
 const [page,P]=useState('models'),[packs,PS]=useState({}),[device,DE]=useState(null),[selected,SE]=useState('qwen-lite'),[threads,TH]=useState([]),[thread,TR]=useState(null),[draft,DR]=useState(''),[share,SH]=useState(false),[status,ST]=useState(''),[error,ER]=useState(''),[progress,PR]=useState(0),[job,JOB]=useState(''),[pending,PE]=useState(''),[busyRefresh,BR]=useState(false);
 const alive=useRef(true),current=useRef(null),scroll=useRef(null),selectedRef=useRef(null);
 const owner=user.id;
 const updateThreads=()=>{if(alive.current)TH(offlineThreads(owner))};
 async function refresh(openInstalled=false){
  if(alive.current)BR(true);
  try{
   const info=Platform.OS==='android'&&bridge?await bridge.deviceInfo():{supported:false,totalRam:0,freeBytes:0};
   await FS.makeDirectoryAsync(modelsDir(),{intermediates:true});
   const installed={};for(const p of MODEL_PACKS){if(!activeJob)await FS.deleteAsync(file(p.id,true),{idempotent:true});const f=await FS.getInfoAsync(file(p.id));installed[p.id]=f.exists&&!f.isDirectory}
   if(alive.current){DE(info);PS(installed);const choice=preferredInstalledModel(installed,selectedRef.current||preferredOfflineModel());selectedRef.current=choice;SE(choice||'qwen-lite');setPreferredOfflineModel(choice);updateThreads();if(openInstalled&&choice&&info.supported)P('chat')}
  }catch(e){if(alive.current)ER(e.message||'Could not inspect model packs.')}
  finally{if(alive.current)BR(false)}
 }
 useEffect(()=>{alive.current=true;refresh(true);const subscription=AppState.addEventListener('change',s=>{if(s==='background'&&current.current)cancel(false);if(s==='active'&&!current.current)refresh()});return()=>{alive.current=false;subscription.remove();cancel(false)}},[]);
 const cancel=(show=true)=>{
  const j=current.current;if(!j)return;
  j.cancelled=true;if(show&&alive.current)ST('Stopping…');
  // Native work is awaited by its owning task before releasing the global lease.
  if(j.download)j.download.pauseAsync().catch(()=>{});
  if(j.context)j.context.stopCompletion().catch(()=>{});
 };
 const back=()=>{if(current.current){Alert.alert('Stop current operation?','The unfinished operation will be cancelled.',[{text:'Stay',style:'cancel'},{text:'Stop',onPress:()=>cancel()}]);return true}if(page!=='models'){P(page==='history'?'chat':'models');return true}return false};
 useEffect(()=>registerBack?.(back),[page,job,registerBack]);
 function start(kind){if(activeJob){ER('Another local model operation is finishing. Try again shortly.');return null}const j={kind,cancelled:false};activeJob=j;current.current=j;JOB(kind);ER('');PR(0);return j}
 function finish(j){if(activeJob===j)activeJob=null;if(current.current===j)current.current=null;if(alive.current){JOB('');ST('');PE('');PR(0);refresh()}}
 async function download(p){
  const j=start('download');if(!j)return;
  try{
   if(!bridge)throw Error('Local model support is not installed in this Android build.');
   const info=await bridge.deviceInfo(),reason=canInstall(p,info);if(reason)throw Error(reason);
   await FS.makeDirectoryAsync(modelsDir(),{intermediates:true});
   await FS.deleteAsync(file(p.id,true),{idempotent:true});
   if(j.cancelled)return;
   ST('Downloading '+p.name+'…');
   j.download=FS.createDownloadResumable(p.url,file(p.id,true),{},e=>{if(alive.current&&!j.cancelled){PR(e.totalBytesExpectedToWrite>0?Math.min(1,e.totalBytesWritten/e.totalBytesExpectedToWrite):0)}});
   const result=await j.download.downloadAsync();j.download=null;
   if(j.cancelled)return;
   if(result?.status!==200)throw Error('Model download failed. Try again with a stable connection.');
   if(alive.current)ST('Verifying model integrity…');
   const actual=await bridge.sha256(file(p.id,true));if(j.cancelled)return;
   if(actual!==p.sha256)throw Error('Model checksum mismatch. The file was discarded.');
   verified.delete(p.id);
   await FS.deleteAsync(file(p.id),{idempotent:true});
   await FS.moveAsync({from:file(p.id,true),to:file(p.id)});
   verified.add(p.id);
   if(alive.current&&!j.cancelled){PS(old=>({...old,[p.id]:true}));activateModel(p.id)}
  }catch(e){if(alive.current&&!j.cancelled)ER(e.message||'Download failed.')}
  finally{await FS.deleteAsync(file(p.id,true),{idempotent:true}).catch(()=>{});finish(j)}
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
    // Lazy import: normal NOVA Health screens do not initialize native inference.
    const {initLlama}=require('llama.rn');
    j.context=await initLlama({model:file(p.id),n_ctx:2048,n_batch:128,n_threads:3,n_gpu_layers:0,use_mlock:false,use_mmap:true});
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
 const title=page==='models'?'AI model packs':page==='history'?'Offline history':'Offline Coach';
 const header=<View style={{...row,borderBottomWidth:1,borderColor:'#21454B',padding:10}}><IconButton name="chevron-back" label="Back" onPress={()=>{if(!back())exit()}}/><View style={{flex:1}}><T bold size={18}>{title}</T><M>ON-DEVICE · PRIVATE</M></View>{page==='chat'&&<><IconButton name="time-outline" label="Offline chat history" disabled={!!job} onPress={()=>P('history')}/><IconButton name="add" label="New offline conversation" disabled={!!job} onPress={newChat}/></>}</View>;
 const notice=error?<Card style={{borderColor:'#A76351'}}><T color="#FFBCA2" size={13}>{error}</T></Card>:null;
 const working=job?<Card><View style={row}><ActivityIndicator color={cyan}/><View style={{flex:1}}><T>{status||'Working…'}</T>{job==='download'&&<M>{Math.round(progress*100)}% · keep this screen open</M>}</View><IconButton name="close" label="Cancel operation" onPress={()=>cancel()}/></View>{job==='download'&&<View style={{backgroundColor:'#213B40',height:6,borderRadius:6,overflow:'hidden'}}><View style={{width:Math.round(progress*100)+'%',height:6,backgroundColor:lime}}/></View>}</Card>:null;
 return <KeyboardAvoidingView style={{flex:1,backgroundColor:'#000'}} behavior={Platform.OS==='ios'?'padding':undefined}>{header}
 {page==='models'?<ScrollView contentContainerStyle={{padding:13,gap:12,paddingBottom:25}}>
 <Card style={{borderColor:cyan,overflow:'hidden',minHeight:132}}><View style={row}><View style={{borderColor:cyan,borderWidth:1,borderRadius:30,width:58,height:58,justifyContent:'center',alignItems:'center',backgroundColor:'#053D44',elevation:8,shadowColor:cyan}}><I name="sparkles" size={31}/></View><View style={{flex:1}}><T bold size={24}>Your coach. Your device.</T><M>No AI API key or per-message fee.</M></View></View><M>Optional, experimental offline AI powered by Qwen open-weight models. Not a medical or emergency service.</M></Card>
 {notice}{working}
 {device&&!device.supported&&<Card><M>Offline inference requires a supported 64-bit ARM Android build. Cloud Coach is still available.</M></Card>}
 {device?.supported&&<Card><View style={row}><I name="phone-portrait-outline"/><T bold>Device capacity</T></View><M>{(device.totalRam/1024**3).toFixed(1)} GB RAM · {(device.freeBytes/1024**3).toFixed(1)} GB storage available</M></Card>}
 {MODEL_PACKS.map(p=><Card key={p.id} style={{borderColor:p.id===selected&&packs[p.id]?lime:'#31545B'}}><View style={row}><I name="hardware-chip-outline" size={28}/><View style={{flex:1}}><T bold size={18}>{p.name}</T><M>{p.base} · Q4_K_M · {p.sizeLabel}</M></View><T color={packs[p.id]?lime:muted} bold size={12}>{packs[p.id]?'INSTALLED':'OPTIONAL'}</T></View><M>{p.id==='qwen-lite'?'Lightweight model · recommended 3 GB RAM or more.':'Larger model · recommended 6 GB RAM or more.'}</M>{packs[p.id]?<View style={row}><View style={{flex:1}}><Button title="Use model" icon="chatbubble-outline" disabled={!!job||!device?.supported} onPress={()=>activateModel(p.id)}/></View><Button title="Remove" secondary disabled={!!job} onPress={()=>remove(p)}/></View>:<Button title={'Download · '+p.sizeLabel} icon="download-outline" disabled={!!job||busyRefresh||!device?.supported||!!canInstall(p,device)} onPress={()=>confirmDownload(p)}/>}
 {!packs[p.id]&&device?.supported&&!!canInstall(p,device)&&<M>{canInstall(p,device)}</M>}</Card>)}
 <Button secondary title="Offline chat history" icon="time-outline" disabled={!!job} onPress={()=>P('history')}/>
 <Button secondary title="Refresh device storage" disabled={!!job||busyRefresh} onPress={refresh}/>
 <M>Model weights: Qwen, Apache 2.0. Local chats stay on this device, are not uploaded, and are cleared on sign-out. Internet is required only to download the model and for normal cloud features.</M>
 </ScrollView>:page==='history'?<ScrollView contentContainerStyle={{padding:13,gap:10}}>{notice}<M>Only conversations on this device. No cloud synchronization.</M>{!threads.length&&<Card><M>No offline conversations saved yet.</M></Card>}{threads.map(t=><Card key={t.id}><View style={row}><Pressable style={{flex:1}} onPress={()=>openChat(t)}><T bold>{t.title}</T><M>{new Date(t.updated||t.created).toLocaleString()} · {t.turns.length} replies</M></Pressable><IconButton name="trash-outline" label={'Delete '+t.title} onPress={()=>Alert.alert('Delete local conversation?','This cannot be undone.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>{try{deleteOfflineThread(owner,t.id);if(thread?.id===t.id)TR(null);updateThreads()}catch(e){ER(e.message)}}}])}/></View></Card>)}<Button secondary title="Model packs" onPress={()=>P('models')}/></ScrollView>:<>
 <View style={{padding:10,gap:8}}><View style={row}><View style={{flex:1}}><T color={lime} bold>{modelById(selected)?.name}</T><M>{thread?.title||'New conversation'} · offline</M></View><Button title="Models" secondary disabled={!!job} onPress={()=>P('models')}/></View><View style={{...row,justifyContent:'space-between'}}><View style={{flex:1}}><M>Include local 7-day training totals</M></View><Switch value={share} onValueChange={SH} disabled={!!job} trackColor={{true:'#659900'}}/></View>{notice}</View>
 <ScrollView ref={scroll} contentContainerStyle={{padding:12,gap:12,flexGrow:1}} keyboardShouldPersistTaps="handled" onContentSizeChange={()=>scroll.current?.scrollToEnd({animated:false})}>
 {!thread?.turns?.length&&!pending&&<Card><T bold size={20}>Ready when you are.</T><M>Ask about general pacing, workout organization or consistency. Responses can be inaccurate; use your judgement.</M>{['How do I pace an easy run?','How can I organize my training week?'].map(q=><Button key={q} title={q} secondary disabled={!!job} onPress={()=>DR(q)}/>)}</Card>}
 {(thread?.turns||[]).map(t=><View key={t.id} style={{gap:8}}><Card style={{alignSelf:'flex-end',maxWidth:'90%',backgroundColor:'#093840',borderBottomRightRadius:5}}><T>{t.question}</T></Card><Card style={{maxWidth:'95%',borderTopLeftRadius:5}}><View style={row}><I name="sparkles-outline" size={17}/><M>{t.model}</M></View><T>{t.reply}</T></Card></View>)}
 {pending&&<Card style={{alignSelf:'flex-end',maxWidth:'90%'}}><T>{pending}</T></Card>}{working}
 </ScrollView>
 {!packs[selected]?<View style={{padding:12}}><Button title="Install a model to continue" onPress={()=>P('models')}/></View>:<View style={{...row,borderWidth:1,borderColor:cyan,backgroundColor:'#092428',borderRadius:24,padding:5,margin:10}}><TextInput value={draft} onChangeText={DR} editable={!job} multiline maxLength={800} placeholder="Ask Offline Coach…" placeholderTextColor={muted} style={{flex:1,color:white,padding:9,maxHeight:105}}/><IconButton name="send" label="Send offline message" disabled={!!job||!draft.trim()} onPress={send}/></View>}
 </>}
 </KeyboardAvoidingView>
}
