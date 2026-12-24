import {mineralPaint,mineralObject} from './theme.mjs';
import {Counter,chromeCard} from './chrome';
import React,{useState,useEffect,useRef} from 'react';
import {Animated,View,Text,TextInput,Pressable,Alert,Share,Modal,NativeModules,Linking,Platform,PermissionsAndroid,AppState} from 'react-native';
import * as Location from 'expo-location';
import {Pedometer} from 'expo-sensors';
import {request} from './api';
import {WorkoutMap} from './maps-workouts';
import {routeStats,routePoints,durationText,paceText} from './activity-model';
import {activityCsv} from './activity-export';
import {monthFromOffset} from './month-analytics';
import * as local from './local';
const titles={Calendar:'Training Calendar',Event:'Create / Edit event',Analytics:'Analytics Dashboard',Reports:'Detailed charts & reports',Safety:'Live sharing & SOS',Live:'Live safety dashboard',Contacts:'Contacts & safety history',Devices:'Connected devices',Sensors:'Health Connect & sensors',Imports:'Activity import & sync history',Recover:'Interrupted workout',Sync:'Sync status & recovery',Queue:'Offline & pending activities'};
export const pages=Object.keys(titles);
const cyan=()=>mineralPaint("#00F5FF","accent"),green=()=>mineralPaint("#ADFF00","success"),red=()=>mineralPaint("#FF706A","color"),white=()=>mineralPaint("#F5FFFF","text"),muted=()=>mineralPaint("#A3B5B9","muted");
const row={flexDirection:'row',alignItems:'center',gap:6,flexWrap:'wrap'},panel=mineralObject(()=>({...chromeCard(),padding:14,gap:12}));
const T=({children,c=white(),n=16})=><Text style={{fontSize:n,color:c,fontWeight:n>=18?'800':'500'}}>{children}</Text>;
function B({children,go,primary,danger,hold,disabled}){
 const v=useRef(new Animated.Value(1)).current;
 const move=toValue=>Animated.spring(v,{toValue,useNativeDriver:true,speed:28,bounciness:9}).start();
 return <Animated.View style={{transform:[{scale:v}],opacity:disabled?.55:1}}><Pressable accessibilityRole="button" disabled={disabled} onPressIn={()=>move(.94)} onPressOut={()=>move(1)} onPress={hold?undefined:go} onLongPress={hold?go:undefined} delayLongPress={1400} style={{alignItems:'center',padding:12,borderWidth:1,borderColor:danger?red():primary?green():cyan(),backgroundColor:danger?red():primary?green():mineralPaint("#021014","background"),borderRadius:28}}><T c={primary||danger?mineralPaint("#000","color"):cyan()}>{children}</T></Pressable></Animated.View>
}
const chips=(options,v,set)=><View style={row}>{options.map(x=><B key={x} primary={x===v} go={()=>set(x)}>{x}</B>)}</View>;
const field=(label,value,set,multi=false)=><View key={label}><T c={muted()}>{label}</T><TextInput multiline={multi} value={value||''} onChangeText={set} style={{padding:11,borderBottomWidth:1,borderColor:mineralPaint("#266269","border"),fontSize:17,color:white()}}/></View>;
export function LinkCard({link,cancel,go}){return <Modal transparent onRequestClose={cancel}><View style={{flex:1,justifyContent:'flex-end',backgroundColor:'#000A'}}><View style={panel()}><T n={23}>Open {link.id?'shared activity':(link.page==='HealthHome'?'Health':titles[link.page])||link.page}?</T><T>Access uses your signed-in account.</T><B primary go={go}>Open</B><B go={cancel}>Cancel</B></View></View></Modal>}
const date=d=>d.toISOString().slice(0,10);
export function Tools(props){
 const {tab,nav,token,user}=props;
 const [busy,L]=useState(false),[error,E]=useState('');
 const run=async fn=>{if(busy)return;L(true);E('');try{await fn()}catch(e){E(e.message)}finally{L(false)}};
 const api=(path,body,method)=>request('/api/health/'+path,token,method||(body?'POST':'GET'),body);
 const Screen=({Calendar:Calendar,Analytics:Stats,Reports:Stats,Safety:Safety,Contacts:Safety,Live:Safety,Devices:Devices,Sensors:Devices,Imports:Imports,Sync:Sync,Queue:Sync,Recover:Recovery})[tab];
 const back=({Reports:'Analytics',Contacts:'Safety',Live:'Safety',Sensors:'Devices',Imports:'Devices',Queue:'Sync'})[tab]||'Profile';
 return <View style={{backgroundColor:mineralPaint("#000","background"),gap:13,padding:10}}>
 <Pressable onPress={()=>nav(back)}><T c={cyan()}>‹  {titles[back]||back}</T></Pressable>
 <T n={27}>{titles[tab]}</T>{!!error&&<T c={red()}>{error}</T>}{busy&&<T c={cyan()}>Updating…</T>}
 {Screen&&<Screen {...props} api={api} run={run} owner={user.id}/>}</View>
}
function Calendar({today,activities,owner,api,run}){
 const [offset,O]=useState(0),[day,D]=useState(today),[mode,M]=useState('Month'),[form,F]=useState(null);
 const month=monthFromOffset(today,offset),[items,I]=useState(()=>local.read(owner,month,[]));
 const load=async()=>{const {items}=await api('calendar?month='+month);local.remember(owner,month,items);I(items)};
 useEffect(()=>{let alive=true;I(local.read(owner,month,[]));api('calendar?month='+month).then(r=>{if(alive){I(r.items);local.remember(owner,month,r.items)}}).catch(()=>{if(alive)Alert.alert('Offline','Showing available calendar data')});return()=>{alive=false}},[month]);
 const shift=n=>{O(offset+n);D(monthFromOffset(today,offset+n)+'-01')};
 const first=new Date(month+'-01T12:00Z').getUTCDay(),start=mode==='Month'?0:7*Math.floor((first+Number(day.slice(-2))-1)/7);
 const save=async confirmConflict=>{try{const r=await api('calendar',{...form,confirmConflict});F(null);
 try{
 const when=+new Date(form.date+'T'+form.start+':00')-Number(form.reminder||0)*60000;
 if(Number(form.reminder)>0&&Platform.Version>=33&&await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS')!=='granted')throw Error('Allow notifications');
 await NativeModules.NovaReminder.event(r.id,Number(form.reminder)>0?when:0,form.repeat==='Weekly')
 }catch(e){Alert.alert('Event saved · reminder unavailable',e.message)}
 await load()}catch(e){if(e.status!==409)throw e;Alert.alert('Time conflict','Save overlapping event?',[{text:'Cancel'},{text:'Save',onPress:()=>run(()=>save(true))}])}};
 if(form)return <View style={panel()}><T n={22}>{form.id?'Edit event':'Create event'}</T>
 {field('Event name',form.title,title=>F({...form,title}))}
 {chips(['Run','Walk','Cycle','Hike','Swim','Strength','Recovery','Other'],form.sport,sport=>F({...form,sport}))}
 {Object.entries({date:'Date · YYYY-MM-DD',start:'Start · HH:MM',end:'End · HH:MM',notes:'Training notes'}).map(([k,l])=>field(l,form[k],v=>F({...form,[k]:v}),k==='notes'))}
 {field('Target distance · km (optional)',String(form.target||''),target=>F({...form,target}))}
 <T>Reminder · minutes before (0 = off)</T>{chips(['0','5','15','30','60'],String(form.reminder||0),reminder=>F({...form,reminder}))}
 <T>Repeat</T>{chips(['None','Weekly'],form.repeat,repeat=>F({...form,repeat}))}
 <B primary go={()=>run(()=>save(false))}>Save event</B><B go={()=>F(null)}>Cancel</B>
 {form.id&&<B danger go={()=>Alert.alert('Delete event?','Weekly events remove the entire series.',[{text:'Cancel'},{text:'Delete',onPress:()=>run(async()=>{await api('calendar/'+form.id,null,'DELETE');F(null);await NativeModules.NovaReminder.event(form.id,0,false);await load()})}])}>Delete</B>}</View>;
 return <>{chips(['Month','Week'],mode,M)}<View style={panel()}><View style={{...row,justifyContent:'space-between'}}><B go={()=>shift(-1)}>‹</B><T n={22}>{month}</T><B go={()=>shift(1)}>›</B></View>
 <View style={{flexDirection:'row',flexWrap:'wrap'}}>{'SMTWTFS'.split('').map((v,i)=><View key={i} style={{width:'14.28%',alignItems:'center'}}><T c={muted()}>{v}</T></View>)}{Array.from({length:mode==='Month'?42:7},(_,i)=>{
 const time=new Date(month+'-01T12:00Z');time.setUTCDate(1+start+i-first);const key=date(time),done=activities.some(a=>a.date===key),planned=items.some(x=>x.date===key);
 return <Pressable key={key} disabled={!key.startsWith(month)} onPress={()=>D(key)} style={{width:'14.28%',paddingVertical:6,alignItems:'center',borderRadius:12,backgroundColor:key===day?mineralPaint("#135358","background"):'transparent'}}><T c={key.startsWith(month)?white():mineralPaint("#455","color")}>{time.getUTCDate()}</T><T n={11} c={done?green():planned?cyan():mineralPaint("#465458","color")}>●</T></Pressable>})}</View>
 <T c={green()}>● Completed    <T c={cyan()}>● Planned</T></T></View>
 <T n={20}>{day}</T>{items.filter(i=>i.date===day).map(i=><Pressable key={i.id} style={panel()} onPress={()=>F(items.find(x=>x.id===i.id&&!x.occurrence)||{...i,date:i.original||i.date})}><T n={19}>{i.title}   ›</T><T c={cyan()}>{i.start} – {i.end} · {i.sport} · {i.repeat} {+i.target>0?i.target+' km':''}</T><T>{i.notes}</T></Pressable>)}
 {activities.filter(a=>a.date===day).map(a=><T key={a.id} c={green()}>✓ {a.title} · {a.distance} km</T>)}
 <B primary go={()=>F({date:day,start:'06:30',end:'07:15',sport:'Run',repeat:'None'})}>＋ Add event</B></>
}
function Stats({activities,today,nav,tab}){
 const [period,P]=useState('7 days'),[sport,S]=useState('All'),[metric,M]=useState('Distance');
 const n=period==='7 days'?7:period==='Month'?30:365;
 const end=Date.parse(today),cut=i=>date(new Date(end-i*86400000)),all=activities.filter(a=>(sport==='All'||a.type===sport)&&a.date<=today);
 const list=all.filter(a=>a.date>=cut(n-1)),prev=all.filter(a=>a.date<cut(n-1)&&a.date>=cut(2*n-1));
 const sum=(arr,k)=>arr.reduce((t,a)=>t+(+a[k]||0),0),km=sum(list,'distance'),min=sum(list,'minutes');
 const bins=Array.from({length:n===365?12:n===30?10:7},(_,i)=>{const count=n===365?12:n===30?10:7,from=cut(n-1-Math.floor(i*n/count)),to=cut(n-Math.floor((i+1)*n/count)),a=list.filter(x=>x.date>=from&&x.date<=to);return {from,v:metric==='Distance'?sum(a,'distance'):metric==='Pace'?sum(a,'minutes')/(sum(a,'distance')||Infinity):a.reduce((t,x)=>t+routeStats(routePoints(x.route)).gain,0)}});
 const max=Math.max(1,...bins.map(x=>x.v));
 return <>{chips(['7 days','Month','Year'],period,P)}<T c={muted()}>{cut(n-1)} – {today}</T>{chips(['All','Run','Walk','Cycle','Hike'],sport,S)}
 <View style={panel()}><Counter value={km.toFixed(2)+' km'} style={{color:green(),fontSize:36,fontWeight:'900'}}/><T>Previous {n} days · {sum(prev,'distance').toFixed(2)} km</T><T n={20}>{list.length} workouts   ·   {durationText(min*60000)}</T><T c={cyan()}>Average pace   {paceText(min,km)}</T></View>
 {chips(['Distance','Pace','Elevation'],metric,M)}
 <View style={panel()}><T>{metric} · {metric==='Distance'?'km':metric==='Pace'?'min/km':'GPS metres'}</T>
 {bins.map(({from,v},i)=><View key={from} style={row}><T n={13}>{from.slice(5)}</T><View style={{flex:1}}><View style={{height:11,width:100*v/max+'%',backgroundColor:i%2?cyan():green(),borderRadius:7}}/></View><T>{metric==='Pace'?paceText(v,1):v.toFixed(1)}</T></View>)}</View>
 {tab==='Analytics'?<B primary go={()=>nav('Reports')}>Detailed charts & reports</B>:<><B go={()=>Share.share({message:activityCsv(list)})}>Share CSV</B>{list.map(a=><View style={panel()} key={a.id}><T>{a.date} · {a.title}</T><T c={cyan()}>{a.distance} km · {paceText(a.minutes,a.distance)}</T></View>)}</>}</>
}
function Safety({tab,nav,api,run}){
 const [data,D]=useState({}),[name,N]=useState(''),[contact,C]=useState(''),[ids,I]=useState([]),[minutes,M]=useState('60'),[status,S]=useState('');
 const current=data.sessions?.find(x=>x.active),url='safety/sessions/'+current?.id+'/';
 const load=async()=>D(await api('safety'));
 useEffect(()=>{let alive=true;const poll=async()=>{try{const r=await api('safety');if(alive)D(r)}catch{if(alive)S('Offline · location may be stale')}};poll();const t=setInterval(poll,15000);return()=>{alive=false;clearInterval(t)}},[]);
 const start=async()=>{if(!(await Location.requestForegroundPermissionsAsync()).granted)throw Error('Location permission required');await api('safety/sessions',{minutes:+minutes,contacts:ids});nav('Live')};
 const act=async a=>{const r=await api(url+a,{});if(a==='sos')Alert.alert('In-app SOS',r.inboxCount+' VEYLQON inboxes selected. Receipt is unconfirmed. Call emergency services directly if needed.');await load();if(a==='stop')nav('Safety')};
 return <>
 <View style={panel()}><T c={red()}>Foreground sharing only. Keep VEYLQON open. SOS uses VEYLQON inboxes only. No SMS or emergency dispatch.</T>{!!status&&<T>{status}</T>}</View>
 {data.incoming?.map(s=><View style={panel()} key={s.id}><T c={s.sos_at?red():cyan()}>{s.sos_at?'SOS · ':''}@{s.username}</T>{s.stamp?<><WorkoutMap fix={s} height={210}/><T>Last received {new Date(s.stamp).toLocaleString()}</T></>:<T>Waiting for location</T>}</View>)}
 {tab==='Contacts'?<>
 <View style={panel()}>{field('Name',name,N)}{field('Mutual follower · @username',contact,C)}
 <B primary go={()=>run(async()=>{if(!contact.startsWith('@'))throw Error('Enter @username');await api('safety/contacts',{name,contact});N('');C('');await load()})}>Add contact</B></View>
 {data.contacts?.map(c=><View key={c.id} style={panel()}><T>{c.name} · {c.contact}</T><B go={()=>run(async()=>{await api('safety/contacts/'+c.id,null,'DELETE');await load()})}>Remove access</B></View>)}
 <T n={21}>Safety history</T>{data.sessions?.map(s=><View key={s.id} style={panel()}><T>{new Date(s.started_at).toLocaleString()}</T><T c={cyan()}>{s.active?'Active':s.stopped_at?'Stopped':'Expired'} {s.sos_at?' · SOS':''}</T></View>)}</>:<>
 {current?<><View style={panel()}><T>{current.sharing?'Recipients · '+current.sharing:'No recipients · stop this session'}</T><T c={green()}>Sharing session · expires {new Date(current.expires_at).toLocaleTimeString()}</T>
 {data.sent?<><WorkoutMap height={260} fix={data.sent}/><T>Last received {new Date(data.sent.stamp).toLocaleTimeString()}</T></>:<T>Waiting for GPS and server confirmation</T>}</View>
 <B go={()=>run(()=>act('extend'))}>Extend 60 minutes</B><B go={()=>run(()=>act('stop'))}>Stop sharing</B><B hold danger go={()=>run(()=>act('sos'))}>Hold for SOS · 1.4 s</B></>:<>
 <T n={19}>Share precise location with</T>
 {data.contacts?.filter(c=>c.recipient).map(c=><B key={c.id} primary={ids.includes(c.id)} go={()=>I(ids.includes(c.id)?ids.filter(i=>i!==c.id):[...ids,c.id])}>{c.name} · {c.contact}</B>)}
 <T>Automatically stop after (minutes)</T>{chips(['15','30','60','120'],minutes,M)}
 <B primary disabled={!ids.length} go={()=>run(start)}>Start sharing</B></>}
 <B go={()=>nav('Contacts')}>Emergency contacts & history</B></>}
 </>
}
export function useSharing(token,owner,tab){
 const [session,A]=useState(null);
 useEffect(()=>{let alive=true;A(null);if(!token||!owner)return;
 const check=()=>request('/api/health/safety',token).then(r=>{if(alive)A(r.sessions.find(s=>s.active)||null)}).catch(()=>{});
 check();const t=setInterval(check,60000);return()=>{alive=false;clearInterval(t)}},[token,owner,tab==='Live',tab==='Safety']);
 useEffect(()=>{if(!session||!session.sharing)return;let alive=true,waiting=false;
 const send=async()=>{if(!alive||waiting||AppState.currentState!=='active'||Date.now()>=Date.parse(session.expires_at))return;
 waiting=true;try{if(!(await Location.getForegroundPermissionsAsync()).granted)return;
 const {coords,timestamp}=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High});
 if(alive&&AppState.currentState==='active'&&Date.now()-timestamp<20000)await request('/api/health/safety/sessions/'+session.id+'/position',token,'POST',{lat:coords.latitude,lon:coords.longitude})}catch{}finally{waiting=false}};
 send();const interval=setInterval(send,15000);return()=>{alive=false;clearInterval(interval)}},[session?.id,session?.sharing,session?.expires_at,token]);
}
function Sync({owner,token,tab,nav,run,retry}){
 const [,refresh]=useState(0),rows=local.pending(owner),auto=local.auto(owner);
 useEffect(()=>{const t=setInterval(()=>refresh(v=>v+1),3000);return()=>clearInterval(t)},[]);
 return <><View style={panel()}><T c={cyan()} n={26}>{rows.length} waiting to sync</T><T>Last confirmed upload · {local.read(owner,'last','—')}</T><T>Failed uploads · {rows.filter(r=>r.error).length}</T><T c={muted()}>Workouts remain on this device until the server confirms each save.</T></View>
 <B primary go={()=>run(async()=>{await retry();refresh(v=>v+1)})}>Retry now</B><B go={()=>{local.remember(owner,'auto',!auto);refresh(v=>v+1)}}>Automatic retry · {auto?'On':'Off'}</B>
 {tab==='Sync'?<><B go={()=>nav('Queue')}>View upload queue</B><View style={panel()}><T n={20}>Storage & downloads</T><B go={()=>nav('ModelPacks')}>Manage offline AI packs</B><T>Dashboard data · {(local.size(owner)/1048576).toFixed(2)} MB</T>
 <B go={()=>run(async()=>{const month=new Date().toISOString().slice(0,7);
 const pack=await Promise.all(['calendar?month='+month,'routes','clubs?scope=mine','clubs','clubs/community','social/feed?filter=Following','social/feed?filter=Discover'].map(k=>request('/api/health/'+k,token)));
 pack.forEach((x,i)=>local.remember(owner,[month,'routes','mine','clubs','events','feedFollowing','feedDiscover'][i],x.items||[]));refresh(v=>v+1);Alert.alert('Offline refresh','Calendar, routes, clubs and feeds refreshed. Maps require a connection.')})}>Download dashboard data</B>
 <B go={()=>{local.clear(owner);refresh(v=>v+1)}}>Clear dashboard cache</B></View></>:rows.map(r=>{const a=JSON.parse(r.v).data;return <View key={r.id} style={panel()}><T n={20}>{a.title}</T><T>{a.date} · {a.distance.toFixed(2)} km</T><WorkoutMap points={routePoints(a.route)} mini height={145}/><T c={r.error?red():green()}>{r.error||'Pending'}</T></View>})}</>
}
function Recovery({draft,nav,resume,finish,discardWorkout}){
 if(!draft)return <B go={()=>nav('Track')}>Return to Record</B>;
 return <><WorkoutMap height={280} points={draft.points}/><View style={panel()}><T n={24}>{draft.type} · {routeStats(draft.points).distance.toFixed(2)} km</T><T>{durationText(draft.elapsed)} · Saved on device</T><T c={cyan()}>Resuming starts a new GPS segment.</T></View>
 {!draft.submitted&&!draft.limit&&<B primary go={resume}>Resume workout</B>}
 <B go={()=>{nav('Track');finish()}}>Finish & review</B>{!draft.submitted&&<B danger go={discardWorkout}>Discard draft</B>}</>
}
function Imports({run,api,nav}){
 const [xml,X]=useState(''),[preview,P]=useState(null),[items,I]=useState([]),[result,R]=useState('');
 const load=async()=>I((await api('imports')).items);
 useEffect(()=>{run(load)},[]);
 return <><View style={panel()}><T>GPX / TCX · Private import history</T><T c={muted()}>Unverified metadata only. Excluded from workouts, XP and rankings.</T>
 <B go={()=>run(async()=>{const v=await NativeModules.NovaReminder.pickTrack();X(v);P((await api('imports/preview',{xml:v})).preview)})}>Choose GPX / TCX file</B>
 {field('Or paste XML',xml.length>1000?xml.slice(0,1000):xml,v=>{X(v);P(null)},true)}
 <B go={()=>run(async()=>P((await api('imports/preview',{xml})).preview))}>Preview</B>
 {preview&&<><T>{preview.format} · {preview.points} points · {preview.elapsedSeconds}s</T><B primary go={()=>run(async()=>{const r=await api('imports',{xml,confirm:true});R(r.duplicate?'Duplicate skipped':'Imported');X('');P(null);await load()})}>Confirm import</B></>}
 <T c={cyan()}>{result}</T></View>
 <B go={()=>nav('Queue')}>Pending workouts</B>{items.map(i=><View style={panel()} key={i.id}><T>{i.format} · {i.points} points</T><T c={green()}>Synced · {i.started}</T></View>)}</>
}
function Devices({run,tab,nav}){
 const [info,I]=useState({}),[list,L]=useState([]),[bpm,Bpm]=useState(0);
 const native=NativeModules.NovaReminder;
 useEffect(()=>{Location.hasServicesEnabledAsync().then(gps=>I(x=>({...x,GPS:gps?'Enabled':'Off'}))).catch(()=>{});const t=setInterval(()=>native?.heart?.().then(Bpm).catch(()=>{}),1800);return()=>clearInterval(t)},[]);
 const paired=async()=>{if(Platform.Version>=31&&await PermissionsAndroid.request('android.permission.BLUETOOTH_CONNECT')!=='granted')throw Error('Allow nearby devices');const devices=await native.paired();L(devices);if(!devices.length)throw Error('No paired devices found')};
 const read=async kind=>{if(Platform.Version<34)throw Error('Health Connect reading requires Android 14 or newer');if(await PermissionsAndroid.request('android.permission.health.READ_'+kind)!=='granted')throw Error('Read access unavailable. Check Health Connect permissions.');const v=await native.health(kind);I(x=>({...x,[kind]:v}))};
 return <><View style={panel()}><T c={green()}>Phone GPS · {info.GPS||'Checking'}</T><T n={23}>♥ {bpm||'—'} bpm</T><T c={muted()}>Live readings require a paired Bluetooth LE heart rate sensor.</T></View>
 {tab==='Devices'?<>
 <B primary go={()=>run(paired)}>List paired devices</B>
 {list.map(d=><B key={d.id} go={()=>run(async()=>{await native.connectHeart(d.id);Alert.alert('Connecting','Wait for a live reading before recording.')})}>{d.name} · {d.id.slice(-5)}</B>)}
 <B go={()=>run(()=>native.connectHeart(''))}>Disconnect sensor</B>
 <B go={()=>run(()=>Linking.sendIntent('android.settings.BLUETOOTH_SETTINGS'))}>Pair in Android settings</B>
 <B go={()=>nav('Sensors')}>Health Connect & sensor setup</B><B go={()=>nav('Imports')}>Import & sync history</B></>:<>
 <T n={20}>Health Connect · Android 14+</T><T c={muted()}>Read the latest sample from the last 24 hours on this device. These samples stay on your phone.</T>
 {['STEPS','HEART_RATE','DISTANCE','EXERCISE'].map(k=><B key={k} go={()=>run(()=>read(k))}>{k.replace('_',' ')} · {info[k]||'Read'}</B>)}
 <B primary go={()=>run(async()=>{if(!(await Pedometer.requestPermissionsAsync()).granted)throw Error('Motion permission required');const steps=await Pedometer.isAvailableAsync();I(x=>({...x,steps:steps?'Available':'Not detected'}))})}>Check motion sensor</B>
 <T>{info.steps}</T><B go={()=>Linking.openSettings()}>Manage app permissions</B></>}</>
}
