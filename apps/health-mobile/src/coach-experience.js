import {brandImage} from './mineral-brand';
import {mineralPaint,mineralObject,mineralTheme} from './theme.mjs';
import {AirMic,airVoiceSupported,speakAir,stopAirSpeech} from './air-voice';
import React,{useState,useEffect,useRef} from 'react';
import {View,Text,TextInput,Image,ImageBackground,ScrollView,Pressable,KeyboardAvoidingView,Alert,ActivityIndicator,Switch,Modal,NativeModules,PermissionsAndroid,Platform} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import {request,origin} from './api';
import {ownerVoicePolicy} from './owner-voice-settings';
import {wakeAccountKey} from './air-wake-model.mjs';
import {Counter,chromeCard,notifyChromeScroll} from './chrome';
import {Bubble,LiquidProgress} from './motion';
import {read,remember,forget} from './local';
import {goals,experiences,weekdays,validDate,addDays,weekOf,sessionsForWeek,planProgress,activityMatches,adjustmentFor} from './coach-schedule.mjs';
import {buildSchedule} from './coach-schedule.mjs';
const cyan=()=>mineralPaint("#00F5FF","accent"),lime=()=>mineralPaint("#ADFF00","success"),muted=()=>mineralPaint("#A3BEC4","muted"),white=()=>mineralPaint("#F5FFFF","text"),edge=()=>mineralPaint("#31545B","border"),base=()=>mineralPaint("#000","bg");
const row={flexDirection:'row',alignItems:'center',gap:9},card=mineralObject(()=>({...chromeCard(),padding:13,gap:9})),field=mineralObject(()=>({backgroundColor:mineralPaint("#081C20","background"),borderWidth:1,borderColor:edge(),borderTopColor:mineralPaint("#6B969E","border"),borderRadius:15,color:white(),fontSize:15,minHeight:44,paddingHorizontal:12,paddingVertical:9}));
const T=({children,size=15,color=white(),bold=false,style})=><Text style={[{color,fontSize:size,fontWeight:bold?'800':'500'},style]}>{children}</Text>;
const H=({children})=><T size={23} bold>{children}</T>;
const M=({children})=><T color={muted()} size={13}>{children}</T>;
const Icon=({name,size=23,color=cyan()})=><Ionicons {...{name,size,color}}/>;
function IconButton({name,label,onPress,disabled}){return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} style={({pressed})=>({padding:7,opacity:disabled?.4:pressed?.55:1})}><Icon name={name}/></Pressable>}
function Button({title,go,secondary=false,icon,disabled=false}){return <Bubble accessibilityRole="button" onPress={go} disabled={disabled} style={{...row,justifyContent:'center',minHeight:44,padding:10,borderRadius:21,borderWidth:1,borderColor:secondary?cyan():mineralPaint("#D5FF8A","border"),backgroundColor:secondary?mineralPaint("#092024","background"):lime(),shadowColor:secondary?cyan():lime(),elevation:disabled?0:5,opacity:disabled?.45:1}}>{icon&&<Icon name={icon} size={19} color={secondary?cyan():mineralPaint("#000",'ink')}/>}<T color={secondary?white():mineralPaint("#000",'ink')} bold size={14} style={{flexShrink:1,textAlign:'center'}}>{title}</T></Bubble>}
function Card({children,style}){return <View style={[card(),style]}>{children}</View>}
function Orbit({large=false}){const size=large?98:50;return <View accessible={false} style={{width:size,height:size,alignItems:'center',justifyContent:'center'}}><Image source={require('../assets/air-mineral-orb.png')} resizeMode="contain" style={{width:size,height:size}}/></View>}

function ChromeArc(){return <View pointerEvents="none" style={{position:'absolute',bottom:-77,left:-25,right:-20,height:115,borderTopWidth:2,borderColor:cyan(),borderRadius:150,backgroundColor:mineralPaint("#052025","background"),shadowColor:cyan(),elevation:2}}/>}
function Line({title,sub,icon,go,right,disabled}){return <Bubble accessibilityRole="button" onPress={go} disabled={disabled} style={[card(),row,{paddingVertical:10,opacity:disabled?.5:1}]}>{icon&&<Icon name={icon} size={20}/>}<View style={{flex:1,minWidth:0}}><T bold>{title}</T>{sub&&<M>{sub}</M>}</View>{right||<Icon name="chevron-forward" size={18} color={muted()}/>}</Bubble>}
function Choice({name,selected,go}){return <Pressable accessibilityRole="button" accessibilityState={{selected}} onPress={go} style={{paddingHorizontal:11,paddingVertical:10,borderRadius:13,borderWidth:1,borderColor:selected?lime():mineralPaint("#4A7378","border"),backgroundColor:selected?lime():mineralPaint("#0A2328","background"),elevation:selected?5:1,shadowColor:selected?lime():cyan()}}><T bold size={13} color={selected?mineralPaint("#000",'ink'):white()}>{name}</T></Pressable>}
const wrap={flexDirection:'row',flexWrap:'wrap',gap:7};
function DatePicker({value,today,onChange}){
 const [open,Open]=useState(false),[month,Month]=useState((validDate(value)?value:today).slice(0,7));
 const first=month+'-01',start=new Date(first+'T00:00:00Z'),offset=(start.getUTCDay()+6)%7;
 const shift=n=>{const d=new Date(first+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7)};
 const min=addDays(today,6),max=addDays(today,363);
 return <><Line title={validDate(value)?new Date(value+'T12:00:00Z').toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'}):'Select date'} icon="calendar-outline" go={()=>{Month((validDate(value)?value:today).slice(0,7));Open(true)}}/><Modal transparent visible={open} animationType="fade" onRequestClose={()=>Open(false)}><View style={{flex:1,justifyContent:'center',padding:18,backgroundColor:'#000A'}}><Card>
 <View style={{...row,justifyContent:'space-between'}}><IconButton name="chevron-back" label="Previous month" disabled={month<=min.slice(0,7)} onPress={()=>Month(shift(-1))}/><T bold>{start.toLocaleDateString(undefined,{year:'numeric',month:'long',timeZone:'UTC'})}</T><IconButton name="chevron-forward" label="Next month" disabled={month>=max.slice(0,7)} onPress={()=>Month(shift(1))}/></View>
 <View style={{flexDirection:'row'}}>{weekdays.map(d=><T key={d} color={muted()} size={11} style={{flex:1,textAlign:'center'}}>{d}</T>)}</View>
 {Array.from({length:6},(_,w)=><View key={w} style={{flexDirection:'row',gap:3}}>{Array.from({length:7},(_,i)=>{const date=addDays(first,w*7+i-offset),disabled=!date.startsWith(month)||date<min||date>max;return <Pressable key={i} accessibilityRole="button" accessibilityLabel={date} accessibilityState={{disabled,selected:date===value}} disabled={disabled} onPress={()=>{onChange(date);Open(false)}} style={{flex:1,minHeight:36,alignItems:'center',justifyContent:'center',borderRadius:10,backgroundColor:date===value?lime():mineralPaint("#0C272B","background"),opacity:disabled?.23:1}}><T size={13} color={date===value?mineralPaint("#000",'ink'):white()}>{+date.slice(-2)}</T></Pressable>})}</View>)}
 <Button title="Close" secondary go={()=>Open(false)}/></Card></View></Modal></>
}
function Hero({plan,onPress}){const p=mineralTheme();return <Pressable onPress={onPress} accessibilityRole="button" style={({pressed})=>({...chromeCard(),overflow:'hidden',minHeight:118,padding:17,gap:7,backgroundColor:pressed?p.selected:p.card})}><Icon name="fitness-outline" color={p.cyan} size={25}/><H>{plan.goal} Training</H><M>{plan.experience||'Weekly template'} · {plan.days} days/week</M></Pressable>}
function timeLabel(s){return new Date(s).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}
const pretty=d=>validDate(d)?new Date(d+'T12:00:00Z').toLocaleDateString(undefined,{month:'short',day:'numeric',timeZone:'UTC'}):'';
const initialForm=(p,today)=>({goal:p?.goal||'10K',experience:p?.experience||'Intermediate',weekdays:p?.weekdays||(p?[0,1,2,4,5,3].slice(0,p.days):[0,2,4,5]),minutes:String(p?.minutes||35),targetKm:String(p?.target_km||300),targetDate:p?.targetDate&&p.targetDate>=addDays(today,6)?p.targetDate:addDays(today,55),lowRecovery:!!p?.low_recovery,basePlanId:p?.id??null});
const titles={dashboard:'AI Coach',plan:'Training Plan',builder:'Build training plan',archive:'Training Plan History',chat:'Coach Chat',history:'Chat History',archived:'Past plan details'};
function scheduleEventTime(start,minutes){const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(start);if(!m)throw Error('Use HH:MM in 24-hour time');const end=Number(m[1])*60+Number(m[2])+minutes;if(end>=1440)throw Error('Choose an earlier start time');return String(Math.floor(end/60)).padStart(2,'0')+':'+String(end%60).padStart(2,'0')}
export default function CoachExperience({initial='Coach',registerBack,exit,token,user,activities,today,onRecord,nav}){
 const owner=user.id,api=(path,method='GET',data)=>request('/api/health/coach/'+path,token,method,data);
 const [trail,Trail]=useState(initial==='PlanBuilder'?['dashboard','builder']:initial==='AirCoach'?['dashboard','chat']:['dashboard']),page=trail.at(-1);
 const [plan,Plan]=useState(()=>read(owner,'coach-plan',null)),[archives,Archives]=useState(()=>read(owner,'coach-archives',[])),[threads,Threads]=useState(()=>read(owner,'coach-threads',[])),[loaded,Loaded]=useState(false),[error,ErrorText]=useState(''),[busy,Busy]=useState(false),[providers,Providers]=useState([]),[provider,Provider]=useState(''),[shareTraining,ShareTraining]=useState(false);
 const [form,Form]=useState(()=>initialForm(plan,today)),[preview,Preview]=useState(null),[week,Week]=useState(()=>weekOf(plan,today)),[archived,Archived]=useState(null),[selected,Selected]=useState(null),[clock,Clock]=useState('06:30'),[reminder,Reminder]=useState('15');
 const [thread,Thread]=useState(null),[items,Items]=useState([]),[query,Query]=useState(''),[draft,Draft]=useState(''),[rename,Rename]=useState(null),[dismissed,Dismissed]=useState(false),[pendingId,PendingId]=useState(null),[retryDraft,RetryDraft]=useState(null),[chatLoading,ChatLoading]=useState(false);
 const [readReplies,ReadReplies]=useState(false),[voiceListening,VoiceListening]=useState(false),[voiceLanguage,VoiceLanguage]=useState('en');
 const mounted=useRef(true),lock=useRef(false),activeThread=useRef(null),scroll=useRef(null),chatScroll=useRef(null),chatSeq=useRef(0),planSeq=useRef(0);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;chatSeq.current++;planSeq.current++}},[]);
 const cache=(key,value)=>{if(mounted.current)remember(owner,key,value)};
 const go=p=>{ErrorText('');Trail(old=>old.at(-1)===p?old:[...old,p])};
 const back=()=>{if(rename){Rename(null);return true}if(selected){Selected(null);return true}if(trail.length>1){Trail(t=>t.slice(0,-1));ErrorText('');return true}return false};
 useEffect(()=>registerBack?.(back),[trail,selected,rename,registerBack]);
 useEffect(()=>{scroll.current?.scrollTo({y:0,animated:false});if(page!=='chat')VoiceListening(false);return()=>stopAirSpeech();},[page]);
 const run=async action=>{if(lock.current)return;lock.current=true;Busy(true);ErrorText('');try{return await action()}catch(e){if(mounted.current)ErrorText(e.message||'Request failed')}finally{lock.current=false;if(mounted.current)Busy(false)}};
 async function refreshPlan(){const seq=++planSeq.current;const r=await api('plan');if(mounted.current&&seq===planSeq.current){Plan(r.plan);cache('coach-plan',r.plan);Week(weekOf(r.plan,today));Loaded(true)}return r.plan}
 async function refreshArchives(){const r=await api('history');if(mounted.current){Archives(r.items);cache('coach-archives',r.items)}}
 async function refreshThreads(){const r=await api('conversations');if(mounted.current){Threads(old=>{for(const x of old)if(!r.items.some(t=>t.id===x.id))forget(owner,'coach-thread:'+x.id);return r.items});cache('coach-threads',r.items)}}
 async function refreshProviders(){const r=await request('/api/ai/providers',token);if(mounted.current){const available=r.filter(x=>x.available&&x.id==='veylqon'&&x.chatAvailable);Providers(available);Provider(old=>available.some(p=>p.id===old)?old:available[0]?.id||'')}}
 useEffect(()=>{refreshPlan().then(p=>{if(mounted.current&&initial==='PlanBuilder')Form(initialForm(p,today))}).catch(e=>mounted.current&&ErrorText('Offline · '+e.message));refreshProviders().catch(()=>{});refreshThreads().catch(()=>{});},[token]);
 useEffect(()=>{if(page==='archive')refreshArchives().catch(e=>mounted.current&&ErrorText(e.message));if(page==='history')refreshThreads().catch(e=>mounted.current&&ErrorText(e.message));if(page==='chat')refreshProviders().catch(()=>{});},[page]);
 const updateThread=(t,turns)=>{if(!mounted.current||activeThread.current!==t.id)return;Thread(t);Items(turns);cache('coach-thread:'+t.id,{thread:t,items:turns.slice(-30)});Threads(old=>{const next=[t,...old.filter(v=>v.id!==t.id)].slice(0,100);cache('coach-threads',next);return next})};
 async function openThread(t){
  if(lock.current)return;
  const seq=++chatSeq.current;activeThread.current=t.id;Thread(t);Draft('');RetryDraft(null);
  const saved=read(owner,'coach-thread:'+t.id,null);Items(saved?.items||[]);ChatLoading(true);go('chat');
  try{const r=await api('conversations/'+t.id);if(mounted.current&&seq===chatSeq.current)updateThread(r.thread,r.items)}
  catch(e){if(seq===chatSeq.current&&mounted.current){if(e.status===404){forget(owner,'coach-thread:'+t.id);Items([]);activeThread.current=null;Thread(null);refreshThreads().catch(()=>{})}ErrorText(e.message)}}
  finally{if(seq===chatSeq.current&&mounted.current)ChatLoading(false)}
 }
 function newChat(){if(lock.current)return;++chatSeq.current;activeThread.current=null;Thread(null);Items([]);Draft('');RetryDraft(null);ChatLoading(false);go('chat')}
 function openChat(){if(!activeThread.current&&threads.length)openThread(threads[0]);else go('chat')}
 function confirmSend(question,id,existingProvider){
  const q=question.trim();
  if(!q||lock.current||chatLoading)return;
  const p=existingProvider&&providers.some(x=>x.id===existingProvider)?existingProvider:provider;
  if(!p){ErrorText('The VEYLQON AIR model is not connected. Use Offline Coach or refresh after configuration.');return}
  const cid=thread?.id||(id&&retryDraft?.id===id?retryDraft.threadId:null)||Crypto.randomUUID(),qid=id||Crypto.randomUUID();
  Alert.alert('Send to '+p+'?','Your question and recent messages in this conversation will be sent to this AI provider.'+(shareTraining?' Your active plan and recent activity totals will also be shared.':' Your training records will not be shared.'),[{text:'Cancel',style:'cancel'},{text:'Send',onPress:()=>run(async()=>{
   // Preserve retry id even if network times out before the thread is created.
   RetryDraft({id:qid,question:q,provider:p,threadId:cid});activeThread.current=cid;PendingId(qid);
   try{
   if(!thread){const r=await api('conversations','POST',{id:cid});if(mounted.current){Thread(r.thread);cache('coach-thread:'+cid,{thread:r.thread,items:[]})}}
   if(!mounted.current)return;
   Draft('');
   Items(old=>old.some(x=>x.id===qid)?old.map(x=>x.id===qid?{...x,status:'pending'}:x):[...old,{id:qid,question:q,created:new Date().toISOString(),provider:p,status:'pending'}]);
   const r=await api('conversations/'+cid+'/turns','POST',{id:qid,question:q,provider:p,consent:true,shareTraining});updateThread(r.thread,r.items);if(mounted.current){RetryDraft(null);if(readReplies&&activeThread.current===cid)speakAir(r.items.find(x=>x.id===qid)?.reply);}}
   catch(e){
    try{const r=await api('conversations/'+cid);updateThread(r.thread,r.items);if(r.items.some(x=>x.id===qid&&x.status==='complete')){RetryDraft(null);return}}
    catch{}
    if(mounted.current)Items(old=>old.map(x=>x.id===qid&&x.status==='pending'?{...x,status:'failed'}:x));throw e;
   }finally{if(mounted.current)PendingId(null)}
  })}]);
 }
 function editPlan(p=plan,proposal=null){Form({...initialForm(p,today),...(proposal?{minutes:String(proposal.minutes),lowRecovery:true}:{} )});Preview(null);go('builder')}
 function doPreview(){
  try{const v={...form,today,startDate:today,days:form.weekdays.length,minutes:Number(form.minutes),targetKm:Number(form.targetKm)};
   if(v.goal==='Backyard Ultra'&&(!Number.isFinite(v.targetKm)||v.targetKm<=0||v.targetKm>1000))throw Error('Enter a valid target distance');
   Preview({input:v,plan:buildSchedule(v,today)});ErrorText('');
  }catch(e){ErrorText(e.message);Preview(null)}
 }
 function savePlan(){
  if(!preview||busy)return;
  Alert.alert(plan?'Replace current plan?':'Save training plan?',plan?'Your current plan will be kept in Training Plan History.':'Your new plan will become active.',[{text:'Cancel',style:'cancel'},{text:'Confirm',onPress:()=>run(async()=>{
   const result=await api('plan','PUT',{...preview.input,confirmed:true});
   ++planSeq.current;Plan(result.plan);cache('coach-plan',result.plan);Week(weekOf(result.plan,today));Preview(null);Trail(['dashboard','plan']);refreshArchives().catch(()=>{});
  })}]);
 }
 const change=(k,v)=>{Form(old=>({...old,[k]:v}));Preview(null)};
 const progress=planProgress(plan,today,activities),currentWeek=weekOf(plan,today),sessions=sessionsForWeek(plan,today,currentWeek),todaySession=sessions.find(s=>s.date===today&&!s.outside);
 const weekStart=addDays(today,-((new Date(today+'T00:00:00Z').getUTCDay()+6)%7)),weekKm=activities.filter(a=>a.date>=weekStart&&a.date<=today).reduce((n,a)=>n+Number(a.distance||0),0);
 const proposal=dismissed?null:adjustmentFor(plan);
 const openSession=s=>{if(s.outside||!s.minutes)return;Selected(s);Clock('06:30');Reminder('15')};
 async function addToCalendar(){
  if(!selected)return;const s=selected,offset=Number(reminder),end=scheduleEventTime(clock,s.minutes);
  const result=await request('/api/health/calendar',token,'POST',{title:s.title,date:s.date,start:clock,end,sport:s.sport||'Run',repeat:'None',notes:'VEYLQON Coach · '+(plan?.goal||''),reminder:offset});
  forget(owner,s.date.slice(0,7));Selected(null);
  if(offset>0){try{if(Platform.OS!=='android'||!NativeModules.NovaReminder)throw Error('Local reminders are not supported on this device');if(Platform.Version>=33&&await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS')!=='granted')throw Error('Allow notifications in Android settings');const at=+new Date(s.date+'T'+clock+':00')-offset*60000;if(at<=Date.now())throw Error('Reminder time has passed');await NativeModules.NovaReminder.event(result.id,at,false)}catch(e){Alert.alert('Event saved · reminder unavailable',e.message);return}}
  Alert.alert('Added to calendar','View or edit the session in Training Calendar.',[{text:'Done'},{text:'Open calendar',onPress:()=>nav('Calendar')}]);
 }
 function deleteThread(t){Alert.alert('Delete conversation?','This removes the conversation from your account and this device.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>run(async()=>{await api('conversations/'+t.id,'DELETE');forget(owner,'coach-thread:'+t.id);const next=threads.filter(x=>x.id!==t.id);Threads(next);cache('coach-threads',next);if(activeThread.current===t.id){++chatSeq.current;activeThread.current=null;Thread(null);Items([]);Draft('');RetryDraft(null)}await refreshThreads()})}])}
 function threadMenu(t){Alert.alert(t.title,'Manage conversation',[{text:'Cancel',style:'cancel'},{text:'Rename',onPress:()=>Rename({id:t.id,title:t.title})},{text:'Delete',style:'destructive',onPress:()=>deleteThread(t)}])}
 const renderedPlan=page==='archived'?archived?.plan:plan;
 const current=page==='archived'?0:week;
 const header=<View style={{...row,paddingHorizontal:12,paddingTop:5,paddingBottom:8,borderBottomWidth:1,borderColor:mineralPaint("#163439","border"),backgroundColor:base()}}><IconButton name="chevron-back" label="Back" onPress={()=>{if(!back())exit()}}/><Image source={brandImage()} style={{width:36,height:36}} resizeMode="contain"/><View style={{flex:1}}><T bold size={17}>VEYLQON <T color={cyan()} bold size={17}>Health</T></T></View>{page==='chat'?<><IconButton name="time-outline" label="Conversation history" onPress={()=>go('history')} disabled={busy}/><IconButton name="add" label="New conversation" onPress={newChat} disabled={busy}/></>:<IconButton name="refresh-outline" label="Refresh" disabled={busy} onPress={()=>run(async()=>{await refreshPlan();if(page==='history')await refreshThreads();if(page==='archive')await refreshArchives()})}/>}</View>;
 const errorBlock=error?<Card style={{borderColor:mineralPaint("#A46445","border")}}><T color={mineralPaint("#FFBE9C","color")} size={13}>{error}</T></Card>:null;
 return <KeyboardAvoidingView style={{flex:1,backgroundColor:base()}} behavior={Platform.OS==='ios'?'padding':undefined}>{header}
 {page==='chat'?<>
 <View style={{padding:12,gap:7}}><H>{titles.chat}</H><M>{thread?.title||'New conversation'}</M>{errorBlock}<Line title="Switch to Offline Coach" icon="cloud-offline-outline" go={()=>nav('OfflineCoach')}/>
 {providers.length>0?<View style={row}><M>Provider</M><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}}>{providers.map(p=><Choice key={p.id} name={p.id} selected={provider===p.id} go={()=>Provider(p.id)}/>)}</ScrollView></View>:<Line icon="cloud-offline-outline" title="AI provider unavailable" sub="Refresh after configuring your server." go={()=>run(refreshProviders)}/>}
 <View style={{...row,justifyContent:'space-between'}}><M>Share training summary with AI</M><Switch value={shareTraining} onValueChange={ShareTraining} trackColor={{true:mineralPaint("#66AA00","color")}}/></View></View>
 <ScrollView ref={chatScroll} style={{flex:1}} contentContainerStyle={{padding:12,gap:14,flexGrow:1}} keyboardShouldPersistTaps="handled" onContentSizeChange={()=>chatScroll.current?.scrollToEnd({animated:false})} onScroll={()=>notifyChromeScroll()} scrollEventThrottle={100}>
 {chatLoading&&<ActivityIndicator color={cyan()}/>}
 {!items.length&&!chatLoading&&<View style={{alignItems:'center',paddingVertical:25,gap:12}}><Orbit large/><H>Your training companion</H><M>Ask about pacing, recovery or your training plan.</M>{['How can I pace my next run?','How should I recover after a long run?','Review my training schedule'].map(q=><Button key={q} secondary title={q} go={()=>Draft(q)}/>)}</View>}
 {items.map(x=><View key={x.id} style={{gap:10}}>
 <View style={{...card(),alignSelf:'flex-end',maxWidth:'88%',backgroundColor:mineralTheme().selected,borderColor:mineralPaint("#2A8692","border"),borderBottomRightRadius:5}}><T>{x.question}</T><T size={11} color={muted()} style={{textAlign:'right'}}>{new Date(x.created).toLocaleDateString()} · {timeLabel(x.created)}</T></View>
 {x.reply?<View style={{...row,alignItems:'flex-start'}}><View style={{borderWidth:1,borderColor:cyan(),borderRadius:18,padding:6,backgroundColor:mineralPaint("#06363D","background")}}><Icon name="sparkles-outline" size={20}/></View><View style={{...card(),flex:1,borderTopLeftRadius:5}}><T>{x.reply}</T><M>{x.provider} · {timeLabel(x.updated)}</M>{airVoiceSupported&&<Button secondary title="Hear reply" disabled={voiceListening} icon="volume-medium-outline" go={()=>speakAir(x.reply)}/>}</View></View>:x.id===pendingId?<View style={row}><ActivityIndicator color={cyan()}/><M>Coach is responding…</M></View>:<Button secondary title="Retry reply" disabled={busy||chatLoading} icon="refresh" go={()=>confirmSend(x.question,x.id,x.provider)}/>}
 </View>)}
 {proposal&&<Card><View style={row}><Icon name="leaf-outline" color={lime()}/><H>Recovery adjustment</H></View><M>Optional local preview. Plan stays unchanged until you confirm.</M><T bold>{plan.minutes} min → up to {proposal.minutes} min/session</T><Button title="Preview change" disabled={!loaded} go={()=>editPlan(plan,proposal)}/><Button secondary title="Keep plan" go={()=>Dismissed(true)}/></Card>}
 </ScrollView>
 {retryDraft&&!items.some(x=>x.id===retryDraft.id)&&<View style={{paddingHorizontal:12}}><Button secondary title="Retry unsent question" disabled={busy} go={()=>confirmSend(retryDraft.question,retryDraft.id,retryDraft.provider)}/></View>}
 {airVoiceSupported&&<View style={{paddingHorizontal:12,gap:6}}><View style={row}><M>AIR · Read new replies aloud</M><Switch accessibilityLabel="Read AIR coach replies aloud" value={readReplies} onValueChange={on=>{ReadReplies(on);if(!on)stopAirSpeech();}}/></View><View style={{...row,flexWrap:'wrap'}}>{Object.entries({en:'English / mixed',kn:'ಕನ್ನಡ',hi:'हिन्दी'}).map(([k,label])=><Choice key={k} name={label} selected={voiceLanguage===k} go={()=>{if(!voiceListening)VoiceLanguage(k);}}/>)}</View><AirMic language={voiceLanguage} beforeListen={async()=>{const key=wakeAccountKey(origin,owner),profile=await ownerVoicePolicy(key);return {offlineOnly:true,...(profile.enabled?{ownerAccount:key}:{})}}} label="Ask AIR by voice" disabled={busy||chatLoading} onListening={VoiceListening} onTranscript={q=>Draft(q.slice(0,4000))}/><M>Review the transcript before sending. Voice uses your enrolled owner filter when required; otherwise Android’s installed offline speech model. If unavailable, type or manage AIR permissions.</M></View>}
 <View style={{...row,margin:10,padding:4,borderRadius:22,borderColor:cyan(),borderWidth:1,backgroundColor:mineralPaint("#0B2429","background")}}><TextInput style={{flex:1,color:white(),padding:9,maxHeight:110}} placeholder="Ask VEYLQON Coach…" placeholderTextColor={muted()} multiline maxLength={4000} value={draft} onChangeText={Draft}/><IconButton name="send" label="Send question" disabled={busy||chatLoading||voiceListening||!draft.trim()||!provider} onPress={()=>confirmSend(draft)}/></View>
 </>:<ScrollView ref={scroll} style={{flex:1}} contentContainerStyle={{padding:12,gap:11,paddingBottom:20}} keyboardShouldPersistTaps="handled" onScroll={()=>notifyChromeScroll()} scrollEventThrottle={100}>
 {page!=='dashboard'&&<H>{titles[page]}</H>}{errorBlock}
 {page==='dashboard'&&<>
 <View style={{overflow:'hidden',gap:11,padding:7,paddingBottom:17}}><ChromeArc/><View style={row}><Orbit/><H>AI Coach</H></View><H>Good {new Date().getHours()<12?'morning':new Date().getHours()<17?'afternoon':'evening'}, {String(user.name||'Athlete').split(' ')[0]}</H></View>
 {plan?<><Line title={plan.goal+' Training'} icon="fitness-outline" sub={plan.startDate?'Week '+(currentWeek+1)+' of '+plan.weeks:'Saved weekly plan'} go={()=>{Week(currentWeek);go('plan')}}/><Card><View style={{...row,justifyContent:'space-between'}}><M>Training progress</M><Counter value={progress.percent+'%'} style={{color:lime(),fontWeight:'900',fontSize:19}}/></View><LiquidProgress value={progress.done} target={progress.total||1}/><M>{progress.done} / {progress.total} planned training days with matching saved workouts</M></Card></>:<Card><H>{loaded?'Your next milestone':'Loading saved plan…'}</H><M>{loaded?'Build a training plan around your schedule.':'Plan unavailable until the server responds.'}</M><Button title="Build training plan" disabled={!loaded} go={()=>editPlan(null)}/></Card>}
 <Card><View style={row}><Icon name="calendar-outline"/><View style={{flex:1}}><M>Today's session</M><T bold size={19}>{todaySession?todaySession.title:'No scheduled session'}</T>{todaySession?.minutes>0&&<M>{todaySession.minutes} min · {todaySession.sport||'Training'}</M>}</View></View>{todaySession?.minutes>0&&<><Button title="Start workout" icon="play" go={()=>onRecord(todaySession.sport||'Run')}/><Button secondary title="Schedule reminder" icon="alarm-outline" go={()=>openSession(todaySession)}/></>}</Card>
 <View style={row}><Card style={{flex:1}}><M>This week</M><Counter value={weekKm.toFixed(1)+' km'} style={{color:lime(),fontSize:23,fontWeight:'900'}}/></Card><Card style={{flex:1}}><M>Training days</M><View style={row}><Counter value={String(progress.weekDone)} style={{color:white(),fontSize:21,fontWeight:'900'}}/><T bold size={21}>/ {progress.weekTotal}</T></View></Card></View>
 <Line title="View plan" icon="calendar-outline" disabled={!plan} go={()=>{Week(currentWeek);go('plan')}}/>
 <Line title="Build / Replace plan" icon="swap-horizontal-outline" disabled={!loaded} go={()=>editPlan()}/>
 <Line title="Past plans" icon="time-outline" go={()=>go('archive')}/>
 <Line title="Chat with coach" icon="chatbubbles-outline" go={openChat}/>
 <Line title="Chat history" icon="file-tray-full-outline" go={()=>go('history')}/>
 <Line title="Offline AI & model packs" sub="Download a model · chat locally without an API" icon="hardware-chip-outline" go={()=>nav('OfflineCoach')}/>
 <Line title="Training calendar" icon="calendar" go={()=>nav('Calendar')}/>
 </>}
 {(page==='plan'||page==='archived')&&renderedPlan&&<>
 <Hero plan={renderedPlan} onPress={()=>page==='plan'&&editPlan()}/>
 {page==='plan'&&<View style={{...row,justifyContent:'space-between'}}><IconButton name="chevron-back" label="Previous week" disabled={week<=0} onPress={()=>Week(w=>Math.max(0,w-1))}/><T bold color={lime()}>Week {week+1} of {renderedPlan.weeks||1}</T><IconButton name="chevron-forward" label="Next week" disabled={week>=(renderedPlan.weeks||1)-1} onPress={()=>Week(w=>w+1)}/></View>}
 {page==='archived'&&<M>Archived {new Date(archived.archived).toLocaleDateString()} · first week of the saved template</M>}
 {sessionsForWeek(renderedPlan,today,current).map(s=>{const done=page==='plan'&&activities.some(a=>activityMatches(s,a))&&s.date<=today;return <Line key={s.date} title={s.label+' · '+s.title} sub={pretty(s.date)+(s.minutes?' · '+s.minutes+' min':' · Rest')} icon={s.outside?'remove-circle-outline':s.minutes?'fitness-outline':'moon-outline'} disabled={page==='archived'||s.outside||!s.minutes} go={()=>openSession(s)} right={s.outside?<M>Outside plan</M>:done?<Icon name="checkmark-circle" color={lime()}/>:page==='plan'&&s.date===today?<T color={lime()} bold size={12}>Today</T>:<Icon name="chevron-forward" size={16}/>}/>})}
 <M>Completion means a matching saved activity on that day, not verified completion of the exact prescribed workout. The schedule is a conservative repeatable template.</M>
 {page==='plan'&&<><Button title="Change plan" secondary icon="swap-horizontal" go={()=>editPlan()}/><Button title="Plan history" secondary icon="time-outline" go={()=>go('archive')}/></>}
 </>}
 {page==='builder'&&<>
 <Card><M>Goal</M><View style={wrap}>{goals.map(x=><Choice key={x} name={x} selected={x===form.goal} go={()=>change('goal',x)}/>)}</View></Card>
 {form.goal==='Backyard Ultra'&&<Card><M>Target distance (km)</M><TextInput style={field()} keyboardType="decimal-pad" value={form.targetKm} onChangeText={v=>change('targetKm',v)}/></Card>}
 <Card><M>Target date</M><DatePicker value={form.targetDate} today={today} onChange={v=>change('targetDate',v)}/><M>1–52 weeks from today</M></Card>
 <Card><M>Experience</M><View style={wrap}>{experiences.map(x=><Choice key={x} name={x} selected={form.experience===x} go={()=>change('experience',x)}/>)}</View></Card>
 <Card><M>Training days · choose 2–6</M><View style={wrap}>{weekdays.map((x,i)=><Choice key={x} name={x} selected={form.weekdays.includes(i)} go={()=>change('weekdays',form.weekdays.includes(i)?form.weekdays.filter(d=>d!==i):[...form.weekdays,i])}/>)}</View></Card>
 <Card><M>Available minutes per session (10–180)</M><TextInput style={field()} keyboardType="number-pad" value={form.minutes} onChangeText={v=>change('minutes',v)} maxLength={3}/></Card>
 <Card><M>Recovery preference</M><View style={wrap}>{['Balanced','Gentle recovery'].map((x,i)=><Choice key={x} name={x} selected={form.lowRecovery===!!i} go={()=>change('lowRecovery',!!i)}/>)}</View></Card>
 <Button title="Preview plan" icon="eye-outline" go={doPreview} disabled={!loaded||busy}/>
 {preview&&<Card><H>{preview.plan.goal} · {preview.plan.weeks} weeks</H><M>{preview.plan.startDate} – {preview.plan.targetDate}</M>{preview.plan.backyard&&<M>{preview.plan.backyard.loops} full 6.706 km loops · {preview.plan.backyard.distanceKm} km · {preview.plan.backyard.hours} hourly starts minimum. Race-format calculation, not a performance prediction.</M>}{preview.plan.schedule.map(s=><T key={s.weekday}>{weekdays[s.weekday]} · {s.title} {s.minutes?'· '+s.minutes+' min':''}</T>)}<M>{preview.plan.warning} Each week repeats this template; progress does not automatically increase intensity.</M><Button title="Confirm and save plan" disabled={busy} go={savePlan}/></Card>}
 <Button title="Cancel" secondary go={()=>back()}/>{plan&&<M>Your current plan will be archived only after you confirm a replacement.</M>}
 </>}
 {page==='archive'&&<>
 {plan&&<><Hero plan={plan} onPress={()=>{Week(currentWeek);go('plan')}}/><T color={lime()} bold>Active plan</T></>}
 <H>Past plans</H>{archives.length?archives.map(x=><Line key={x.id} title={x.plan.goal} sub={'Replaced '+new Date(x.archived).toLocaleDateString()+' · '+x.plan.days+' training days/week'} icon="calendar-outline" go={()=>{Archived(x);go('archived')}}/>):<M>No archived plans yet.</M>}
 </>}
 {page==='history'&&<>
 <Button title="New conversation" icon="add" disabled={busy} go={newChat}/>
 <TextInput style={field()} placeholder="Search conversations" placeholderTextColor={muted()} value={query} onChangeText={Query}/>
 {['Today','Previous'].map(group=>{const list=threads.filter(t=>t.title.toLowerCase().includes(query.trim().toLowerCase())&&((new Date(t.updated).toLocaleDateString()===new Date().toLocaleDateString())===(group==='Today')));return list.length?<View key={group} style={{gap:8}}><H>{group}</H>{list.map(t=><Card key={t.id} style={{...row,padding:7}}><Pressable style={{...row,flex:1,paddingVertical:9}} disabled={busy} onPress={()=>openThread(t)}><Icon name="chatbubble-outline"/><View style={{flex:1}}><T bold>{t.title}</T><M>{new Date(t.updated).toLocaleDateString()} · {timeLabel(t.updated)}</M></View></Pressable><IconButton name="ellipsis-vertical" label={'Manage '+t.title} onPress={()=>threadMenu(t)} disabled={busy}/></Card>)}</View>:null})}
 {!threads.filter(t=>t.title.toLowerCase().includes(query.toLowerCase())).length&&<M>{threads.length?'No matching conversations.':'No saved conversations yet.'}</M>}
 </>}
 {busy&&<ActivityIndicator color={cyan()}/>}
 </ScrollView>}
 <Modal visible={!!selected} transparent animationType="slide" onRequestClose={()=>Selected(null)}><View style={{flex:1,backgroundColor:'#0009',justifyContent:'flex-end'}}><Card style={{padding:18,paddingBottom:30}}><H>{selected?.title||'Workout'}</H><M>{selected?.date} · {selected?.minutes} min</M>{selected?.date===today&&<Button title="Start workout" icon="play" go={()=>{const s=selected;Selected(null);onRecord(s.sport||'Run')}}/>}<M>Calendar start time (HH:MM)</M><TextInput style={field()} value={clock} onChangeText={Clock} maxLength={5}/><M>Reminder before workout</M><View style={wrap}>{['0','5','15','30','60'].map(x=><Choice key={x} name={x==='0'?'Off':x+' min'} selected={reminder===x} go={()=>Reminder(x)}/>)}</View><Button title="Add to training calendar" disabled={busy} go={()=>run(addToCalendar)}/>{error&&<T color={mineralPaint("#FFBE9C","color")}>{error}</T>}<Button title="Close" secondary go={()=>Selected(null)}/></Card></View></Modal>
 <Modal visible={!!rename} transparent animationType="fade" onRequestClose={()=>Rename(null)}><View style={{flex:1,justifyContent:'center',padding:24,backgroundColor:'#000A'}}><Card><H>Rename conversation</H><TextInput style={field()} maxLength={100} value={rename?.title||''} onChangeText={title=>Rename(old=>({...old,title}))}/><Button title="Save name" disabled={busy||!rename?.title?.trim()} go={()=>run(async()=>{const r=await api('conversations/'+rename.id,'PATCH',{title:rename.title.trim()});if(thread?.id===r.thread.id)updateThread(r.thread,items);Rename(null);await refreshThreads()})}/>{error&&<T color={mineralPaint("#FFBE9C","color")}>{error}</T>}<Button secondary title="Cancel" go={()=>Rename(null)}/></Card></View></Modal>
 </KeyboardAvoidingView>
}
