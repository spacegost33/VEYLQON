import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {origin} from './api';

const timeText=n=>n===1440?'24:00':String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const toMinute=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value)?Number(value.slice(0,2))*60+Number(value.slice(3)):NaN;
function validDay(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+'T00:00:00Z');return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value;
}
function defaults(timezone){
 let parts;try{parts=new Intl.DateTimeFormat('en',{timeZone:timezone||'UTC',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());}catch{parts=new Intl.DateTimeFormat('en',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());}
 const p=Object.fromEntries(parts.map(({type,value})=>[type,value])),day=p.year+'-'+p.month+'-'+p.day;
 const next=Math.max(9*60,Math.ceil((Number(p.hour)*60+Number(p.minute)+1)/15)*15);
 if(next>=23*60){const tomorrow=new Date(day+'T00:00:00Z');tomorrow.setUTCDate(tomorrow.getUTCDate()+1);return {day:tomorrow.toISOString().slice(0,10),start:'09:00',end:'18:00'};}
 return {day,start:timeText(next),end:timeText(Math.min(1439,Math.max(18*60,next+60)))};
}
const overlaps=(a,b)=>a.start<b.end&&b.start<a.end;

export default function AirDayPlanner({visible,user,token,isCurrent,onClose,onSaved,light=false}){
 const [fields,setFields]=useState(()=>defaults(user?.timezone)),[consent,consentToRead]=useState(false),[draft,setDraft]=useState(null),[confirming,setConfirming]=useState(false),[working,setWorking]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const latest=useRef(null),inFlight=useRef(null),alive=useRef(false);
 latest.current={visible,user,token,isCurrent};
 const colors=light?{bg:'#F5F7FF',card:'#FFFFFF',text:'#16272B',muted:'#506168',line:'#D4DFDF',input:'#EEF3F3',accent:'#346B68',error:'#BA2744'}:{bg:'#151B20',card:'#1E272D',text:'#F5F7FF',muted:'#A8B5BB',line:'#35434B',input:'#172126',accent:'#88BCB8',error:'#FF9DAA'};
 function isValid(t,id){const c=latest.current;return alive.current&&c?.visible&&!!t&&c.token===t&&c.user?.id===id&&typeof c.isCurrent==='function'&&c.isCurrent(t,id);}
 useEffect(()=>{
  alive.current=true;setFields(defaults(user?.timezone));consentToRead(false);setDraft(null);setConfirming(false);setWorking('');setNotice('');setError('');
  return()=>{alive.current=false;inFlight.current?.abort();inFlight.current=null;};
 },[visible,token,user?.id]);
 function resetDraft(){setDraft(null);setConfirming(false);setNotice('');setError('');}
 function update(key,value){if(inFlight.current||confirming)return;setFields(prev=>({...prev,[key]:value}));resetDraft();}
 async function api(path,data,label){
  const t=token,id=user?.id;if(!isValid(t,id)||inFlight.current)return null;
  const controller=new AbortController();inFlight.current=controller;setWorking(label);setError('');
  const timeout=setTimeout(()=>controller.abort(),45000);
  // Cancel queued or in-flight work if the parent session ref changes before
  // React gets a chance to rerender/unmount this dialog.
  const guard=setInterval(()=>{if(!isValid(t,id))controller.abort();},100);
  try{
   if(!isValid(t,id))return null;
   const res=await fetch(origin+path,{method:'POST',credentials:'omit',headers:{Accept:'application/json',Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify(data),signal:controller.signal});
   let value;try{value=await res.json();}catch{throw Error('Server returned an invalid response');}
   if(!isValid(t,id)||controller.signal.aborted)return null;
   if(!res.ok)throw Error(typeof value?.error==='string'?value.error:'Request failed.');
   return value;
  }catch(e){
   if(isValid(t,id))setError(controller.signal.aborted?'Request cancelled or timed out. Refresh the planner before retrying.':(e.message||'Request failed.'));
   return null;
  }finally{
   clearTimeout(timeout);clearInterval(guard);
   if(inFlight.current===controller){inFlight.current=null;if(isValid(t,id))setWorking('');}
  }
 }
 async function generate(){
  if(!consent||inFlight.current||!isValid(token,user?.id))return;
  if(!validDay(fields.day)||!(toMinute(fields.end)>toMinute(fields.start))){setError('Enter a valid date and time window (YYYY-MM-DD, HH:MM).');return;}
  resetDraft();const value=await api('/api/life/air-day-draft',{...fields,consent:true},'Checking your tasks and calendar…');
  if(!value||!isValid(token,user?.id))return;
  if(!Array.isArray(value.proposed)||!Array.isArray(value.busy)){setError('Invalid draft response. Try again.');return;}
  setDraft({...value,window:{...fields},proposed:value.proposed.map(p=>({...p,minutes:String(p.minutes),include:true}))});
  setNotice(value.proposed.length?'Review the suggestions below. Nothing has been saved.':'No eligible tasks fit those hours.');
 }
 function edit(index,key,value){if(inFlight.current||confirming)return;setError('');setDraft(old=>old?{...old,proposed:old.proposed.map((p,i)=>i===index?{...p,[key]:value}:p)}:null);}
 function selectedBlocks(){
  if(!draft)return [];
  const blocks=draft.proposed.filter(p=>p.include).map(({task,title,start,minutes})=>({task,title,start,minutes:Number(minutes)}));
  if(!blocks.length)throw Error('Select at least one block before reviewing.');
  const occupied=[...draft.busy],start=toMinute(fields.start),end=toMinute(fields.end);
  for(const b of blocks){const from=toMinute(b.start),to=from+b.minutes;
   if(!Number.isInteger(b.minutes)||b.minutes<1||!Number.isFinite(from)||from<start||to>end)throw Error('Each selected block must fit within your work hours.');
   if(occupied.some(x=>overlaps({start:from,end:to},x)))throw Error('One or more blocks overlap. Adjust the start or duration.');
   occupied.push({start:from,end:to});
  }return blocks;
 }
 function review(){if(!isValid(token,user?.id)||!consent||inFlight.current)return;try{selectedBlocks();setError('');setConfirming(true);}catch(e){setError(e.message);}}
 async function save(){
  if(!confirming||!consent||!isValid(token,user?.id)||inFlight.current)return;
  let blocks;try{blocks=selectedBlocks();}catch(e){setError(e.message);setConfirming(false);return;}
  const result=await api('/api/life/air-day-save',{...draft.window,blocks,confirm:true},'Saving selected time blocks…');
  if(!result||!isValid(token,user?.id)){if(isValid(token,user?.id)){setConfirming(false);setDraft(null);setNotice('Generate again to refresh your latest schedule before retrying.');}return;}
  setDraft(null);setConfirming(false);setNotice('Saved '+result.saved+' planner block(s). Existing commitments were not changed.');consentToRead(false);
  if(isValid(token,user?.id))try{await onSaved?.();}catch{}
 }
 const busy=!!working;
 const textStyle={color:colors.text},muted={color:colors.muted,fontSize:13,lineHeight:20};
 const card=[styles.card,{backgroundColor:colors.card,borderColor:colors.line}];
 const button=(title,run,disabled=false,secondary=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={run} style={[styles.button,secondary?{borderColor:colors.line,borderWidth:1}:{backgroundColor:'#346B68'},disabled&&{opacity:.5}]}><Text style={{color:secondary?colors.accent:'#FFF',fontWeight:'700',textAlign:'center'}}>{title}</Text></Pressable>;
 const field=(label,value,change,disabled=busy||confirming,keyboard='default')=><View style={{flex:1,minWidth:80,gap:6}}><Text style={[muted,{fontWeight:'600'}]}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={change} editable={!disabled} keyboardType={keyboard} autoCapitalize="none" autoCorrect={false} style={[styles.input,{color:colors.text,backgroundColor:colors.input,borderColor:colors.line},disabled&&{opacity:.7}]}/></View>;
 if(!visible||!token||!user?.id)return null;
 return <Modal visible animationType="slide" onRequestClose={()=>{if(!busy)onClose?.();}}><SafeAreaView style={{flex:1,backgroundColor:colors.bg}}>
 <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1}}>
 <View style={[styles.top,{borderColor:colors.line}]}><View style={{flex:1}}><Text style={[textStyle,{fontSize:24,fontWeight:'800'}]}>✦ AIR · Plan my day</Text><Text style={muted}>VEYLQON Life OS</Text></View>{button('Close',()=>onClose?.(),busy,true)}</View>
 <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
 <View style={card}><Text style={[textStyle,styles.title]}>Choose your hours</Text><Text style={muted}>Create a flexible schedule from your existing tasks, calendar and time blocks. Planning data stays inside Life OS; no external AI provider receives these records.</Text>
 {field('Date · YYYY-MM-DD',fields.day,v=>update('day',v))}
 <View style={styles.row}>{field('Earliest start · HH:MM',fields.start,v=>update('start',v))}{field('Latest finish · HH:MM',fields.end,v=>update('end',v))}</View>
 <View style={styles.row}><Text style={[muted,{flex:1}]}>Allow AIR to read tasks, calendar and time blocks for this session</Text><Switch accessibilityLabel="Allow AIR to read Life OS planning records" value={consent} disabled={busy||confirming} onValueChange={v=>{consentToRead(v);resetDraft();}} trackColor={{true:'#346B68'}}/></View>
 {button('Generate draft',generate,busy||confirming||!consent)}
 </View>
 {!!working&&<View style={styles.row}><ActivityIndicator color={colors.accent}/><Text accessibilityLiveRegion="polite" style={muted}>{working}</Text></View>}
 {!!error&&<Text accessibilityLiveRegion="polite" style={{color:colors.error,lineHeight:20}}>{error}</Text>}
 {!!notice&&<Text accessibilityLiveRegion="polite" style={muted}>{notice}</Text>}
 {draft&&<><View style={card}><Text style={[textStyle,styles.title]}>Existing commitments</Text><Text style={muted}>These will stay exactly as they are.</Text>{draft.busy.length?draft.busy.map((b,i)=><Text key={i} style={muted}>{timeText(b.start)} – {timeText(b.end)} · {b.title}</Text>):<Text style={muted}>No existing commitments in this schedule.</Text>}</View>
 {draft.proposed.length>0&&<View style={card}><Text style={[textStyle,styles.title]}>Suggested time blocks</Text>{draft.proposed.map((p,i)=><View key={p.task} style={[styles.block,{borderColor:colors.line}]}><View style={styles.row}><Text style={[textStyle,{flex:1,fontWeight:'600'}]}>{p.title}</Text><Switch accessibilityLabel={'Include '+p.title} disabled={busy||confirming} value={p.include} onValueChange={v=>edit(i,'include',v)} trackColor={{true:'#346B68'}}/></View>{p.include&&<View style={styles.row}>{field('Start · '+p.title,p.start,v=>edit(i,'start',v))}{field('Minutes · '+p.title,p.minutes,v=>edit(i,'minutes',v),busy||confirming,'numeric')}</View>}</View>)}
 {draft.unplacedCount>0&&<Text style={muted}>{draft.unplacedCount} task(s) could not fit: {(draft.unplaced||[]).join(', ')}</Text>}
 {!confirming?button('Review selected blocks',review,busy||!consent):<View style={{gap:10}}><Text style={[textStyle,{fontWeight:'700'}]}>Confirm {draft.proposed.filter(p=>p.include).length} new planner block(s) for {fields.day}?</Text><Text style={muted}>AIR will create only the selected blocks. Your existing tasks and commitments will not be changed.</Text>{button('Confirm & save',save,busy||!consent)}{button('Back to editing',()=>setConfirming(false),busy,true)}</View>}</View>}</>}
 </ScrollView></KeyboardAvoidingView></SafeAreaView></Modal>;
}
const styles=StyleSheet.create({top:{padding:16,borderBottomWidth:1,flexDirection:'row',gap:10,alignItems:'center'},content:{padding:16,paddingBottom:40,gap:14},card:{padding:16,borderRadius:20,borderWidth:1,gap:14},title:{fontSize:18,fontWeight:'700'},row:{flexDirection:'row',alignItems:'center',gap:10},input:{borderRadius:12,borderWidth:1,minHeight:44,paddingHorizontal:10,fontSize:14},button:{borderRadius:12,paddingHorizontal:14,paddingVertical:14,justifyContent:'center'},block:{gap:10,borderBottomWidth:1,paddingVertical:12}});
