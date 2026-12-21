import {Reveal,Skeleton,Empty,SwipeAction,SelectionStack,PasswordFeedback} from './micro-motion';
import {Bubble,LiquidTab,LiquidProgress} from './motion';
import {read,remember} from './local';
import React,{useEffect,useState} from 'react';
import {Alert,View,Text,Pressable,TextInput,Image,ScrollView,Share,Switch,ActivityIndicator} from 'react-native';
import * as Picker from 'expo-image-picker';
import * as Manip from 'expo-image-manipulator';
import {Ionicons} from '@expo/vector-icons';
import {request} from './api';
import {WorkoutMap} from './maps-workouts';

const green='#ABFF00',cyan='#00F5FF',gray='#A2B6BA',line='#254047';
const stack={gap:12,padding:12,backgroundColor:'#000'},row={flexDirection:'row',alignItems:'center',gap:8},card={backgroundColor:'#061012',borderWidth:1,borderColor:line,borderRadius:16,padding:14,gap:9};
const T=({children,c='#FFF',size=15,b=false,style})=><Text style={[{color:c,fontSize:size,fontWeight:b?'800':'500'},style]}>{children}</Text>;
const H=({children})=><T b size={21}>{children}</T>;
const M=({children})=><T c={gray} size={13}>{children}</T>;
const B=({children,go,alt=false,icon})=><Bubble onPress={go} style={({pressed})=>[row,{opacity:pressed?.65:1,justifyContent:'center',backgroundColor:alt?'#021113':green,borderColor:alt?cyan:green,borderWidth:1,borderRadius:24,minHeight:42,paddingHorizontal:13,shadowColor:alt?cyan:green,elevation:4}]}>{icon&&<Ionicons name={icon} size={17} color={alt?cyan:'#000'}/>}<T size={13} b c={alt?cyan:'#000'}>{children}</T></Bubble>;
function Tabs({list,value,set}){return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:12}}>{list.map(x=><LiquidTab key={x} selected={x===value} onPress={()=>set(x)}><T b c={x===value?green:'#fff'}>{x}</T></LiquidTab>)}</ScrollView>}
function Fields({d,set,fields}){return Object.entries(fields).map(([k,label])=><View key={k} style={[card,{paddingVertical:7}]}><M>{label}</M><TextInput style={{color:'#fff',fontSize:16,paddingVertical:5}} autoCapitalize="none" value={String(d[k]??'')} multiline={['bio','description','details'].includes(k)} onChangeText={v=>set({...d,[k]:v})}/></View>)}
function Hero({d,set,club=false}){
 const key=club?'logo':'avatar';
 async function pick(k){
  try{
   const r=await Picker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:true,aspect:k==='cover'?[3,1]:[1,1]});
   if(r.canceled)return;
   const img=await Manip.manipulateAsync(r.assets[0].uri,[{resize:{width:k==='cover'?900:256}}],{compress:.65,format:Manip.SaveFormat.JPEG,base64:true});
   if(!img.base64||img.base64.length>(k==='cover'?650000:340000))throw Error('Choose a smaller picture');
   set(old=>({...old,[k]:'data:image/jpeg;base64,'+img.base64}));
  }catch(e){Alert.alert('Photo',e.message)}
 }
 return <View style={{borderRadius:24,borderColor:line,borderWidth:1,paddingBottom:16,backgroundColor:"#07181B",overflow:"hidden"}}><Image source={d.cover?{uri:d.cover}:require('../assets/launch-background.png')} style={{width:'100%',height:club?132:176,borderRadius:18}}/>
 <View style={[row,{marginTop:-46,paddingHorizontal:14}]}><Pressable disabled={!set} onPress={()=>pick(key)}><Image source={d[key]?{uri:d[key]}:require('../assets/nova-health-logo.png')} style={{width:100,height:100,borderRadius:50,borderWidth:2,borderColor:cyan,backgroundColor:'#001113'}}/>{set&&<T c={green}>Change {club?'logo':'photo'}</T>}</Pressable>
 <View style={{flex:1,paddingTop:50}}>{set?<B alt go={()=>pick('cover')} icon="camera-outline">Change cover</B>:<><H>{d.name}</H><M>{club?d.visibility:'@'+(d.username||'athlete')}</M></>}</View></View></View>
}
function MiniTrace({shape}){
 return <View style={{width:64,height:60,borderRadius:9,backgroundColor:'#052127'}}>{shape.slice(1).map((v,i)=>{
  if(v.segment)return null;
  const u=shape[i],dx=v.x-u.x,dy=v.y-u.y,len=48*Math.hypot(dx,dy);
  return <View key={i} style={{position:'absolute',left:8+24*(v.x+u.x)-len/2,top:5+24*(v.y+u.y),width:len+1,height:2,backgroundColor:green,transform:[{rotate:Math.atan2(dy,dx)+'rad'}]}}/>
 })}</View>
}
function Line({title,sub,go,right,shape}){
 return <Pressable disabled={!go} onPress={go} style={[card,row]}>{!!shape?.length&&<MiniTrace shape={shape}/>}<View style={{flex:1,gap:4}}><T b>{title}</T>{!!sub&&<M>{sub}</M>}</View><T c={cyan} b>{right|| (go?'›':'')}</T></Pressable>
}
function Metrics({data}){return <View style={[card,row]}>{data.map(([v,k])=><View key={k} style={{flex:1,alignItems:'center',gap:5}}><T size={17} b>{v}</T><T size={11} c={green}>{k}</T></View>)}</View>}
const clock=t=>[Math.floor(Math.round(t)/60),String(Math.round(t)%60).padStart(2,'0')].join(':');
function Chart({data,title}){
 if(!data.length)return null;
 const min=Math.min(...data),range=Math.max(...data)-min||1;
 return <View style={card}><T b>{title}</T><View style={[row,{gap:1,height:65,alignItems:'flex-end'}]}>{data.slice(0,100).map((v,i)=><View key={i} style={{flex:1,height:6+57*(v-min)/range,backgroundColor:cyan,borderRadius:3}}/>)}</View><M>{min.toFixed(1)} – {Math.max(...data).toFixed(1)}</M></View>
}
export function Performance({post,board,show}){
 const [metric,Metric]=useState('Pace');
 const p=post.performance,a=post.activity;
 if(board){
 const key={Pace:'pace',Distance:'distance',Time:'seconds'}[metric],v=p?.boards?.[key];
 return <View style={stack}><H>{a?.title||'Route ranking'}</H><Tabs list={['Pace','Distance','Time']} value={metric} set={Metric}/>
 <M>{metric==='Distance'?'Total distance on matching routes':'Best matching effort per athlete'} · Top 10</M>
 {v?v.items.map((x,i)=><Line key={i} title={(i+1)+'   '+x.name} right={metric==='Distance'?x.distance.toFixed(2)+' km':clock(x[key])+(metric==='Pace'?'/km':'')}/>):<M>No eligible GPS comparison. Other runners must share the activity and GPS publicly.</M>}
 {!!v?.place&&<Metrics data={[[v.place,'Your rank'],[v.percentile,'Percentile'],[clock(p.pb),'PB']]}/>}</View>
 }
 if(!p||!a)return null;
 return <View style={{gap:10}}><H>{a.title||a.type}</H><M>{a.date} · {post.author}</M>
 {!!p.points?.length&&<WorkoutMap points={p.points} mini height={220}/>}
 <Metrics data={[[clock(a.minutes*60),'Active'],[clock(p.elapsed),'Elapsed'],[(3600*a.distance/p.seconds||0).toFixed(1),'km/h']]}/>
 <Chart title="Pace · min/km" data={p.parts.map(x=>x.seconds/x.km/60)}/>
 <Chart title="Speed · km/h" data={p.parts.map(x=>3600*x.km/x.seconds)}/>
 <M>Peak speed {p.maxSpeed.toFixed(1)} km/h · Ascent {Math.round(p.gain)} m</M>
 <Chart title={'Elevation · m   ↑ '+Math.round(p.gain)+' m'} data={p.elevation}/>
 <H>Splits</H><M>Distance             Time               Pace             Speed</M>
 {p.parts.map((x,i)=><View key={i} style={row}>{[x.km===1?(i+1)+' km':x.km.toFixed(2)+' km',clock(x.seconds),clock(x.seconds/x.km)+'/km',(3600*x.km/x.seconds).toFixed(1)].map((v,j)=><T key={j} size={13} c={j===2?green:'#fff'} style={{flex:1}}>{v}</T>)}</View>)}
 <B alt icon="trophy" go={show}>Route Leaderboard ›</B>
 </View>
}
export function Athlete({registerBack,autoEdit,nav,today,token,id,own=false,updated,menu,message,saved,open,groups,xp}){
 const [limit,Limit]=useState(10),[p,P]=useState(()=>own?read(id,'me'):null),[d,D]=useState(null),[tab,S]=useState('Activities'),[busy,L]=useState(false),[error,E]=useState('');
 const api=(path,m,b)=>request('/api/health/'+path,token,m,b);
 const run=async f=>{if(busy)return;L(true);E('');try{await f()}catch(e){E(e.message);Alert.alert('Athlete',e.message)}finally{L(false)}};
 const load=async()=>{const x=(await api('social/profile/'+id+'?expanded=1')).profile;if(own)remember(id,'me',x);P(x)};
 useEffect(()=>{run(load)},[id]);
 useEffect(()=>registerBack?.(()=>{if(d){D(null);return true}return false}),[registerBack,d]);
 useEffect(()=>{if(autoEdit&&p&&!d){const t=setTimeout(()=>edit(),20);return()=>clearTimeout(t)}},[!!p]);
 if(!p||p.id!==id)return error?<Empty title="Profile unavailable" detail={error}><B go={()=>run(load)}>Retry profile</B></Empty>:<Skeleton profile/>;
 const list=p.activities||[],km=list.reduce((n,a)=>n+Number(a.distance||0),0),minutes=list.reduce((n,a)=>n+Number(a.minutes||0),0);
 const edit=()=>run(async()=>{const {settings}=await api('privacy'),{profile}=await api('athletes/me');D({...p,...profile,discoverable:settings.discoverable})});
 const save=()=>run(async()=>{
  await api('social/identity','PUT',{name:d.name,username:d.username,profile:{bio:d.bio,city:d.city,visibility:d.visibility,show_level:!!d.show_level},discoverable:true,avatar:d.avatar!==p.avatar?d.avatar:undefined,cover:d.cover!==p.cover?d.cover:undefined});
  updated?.({name:d.name.trim(),username:d.username.toLowerCase().replace(/^@/,''),avatar:d.avatar});
  await load();D(null);if(autoEdit)nav("Profile");
 });
 if(d)return <View style={stack}><T c={cyan} b size={12}>NOVA HEALTH   /   ATHLETE ID</T><H>Edit athlete profile</H><Hero d={d} set={D}/><Fields d={d} set={D} fields={{name:'Display name',username:'NOVA username · once every 30 days',bio:'Bio',city:'Location'}}/>
 <H>Account visibility</H><Tabs list={['Public','Private']} value={d.visibility==='Followers'?'Private':d.visibility} set={v=>D({...d,visibility:v==='Private'?'Followers':v})}/>
 <M>Private accounts approve new followers. Individual activity and GPS settings still apply.</M>
 <View style={row}><Switch disabled value={true} onValueChange={v=>D({...d,discoverable:v})}/><T>Appear in athlete search</T></View>
 <B go={save}>{busy?'Saving…':'Save changes'}</B><B alt go={()=>autoEdit?nav("Profile"):D(null)}>Cancel</B></View>;
 return <View style={[stack,{paddingHorizontal:3}]}>
 <Reveal style={{gap:12}}><View style={[row,{justifyContent:'space-between',paddingHorizontal:4}]}><View><T c={cyan} b size={11}>NOVA HEALTH / ATHLETE</T><T b size={27}>{own?'Your space':'Athlete profile'}</T></View>{own&&<Bubble accessibilityLabel="Settings" onPress={menu} style={{width:46,height:46,borderRadius:23,backgroundColor:'#14282B',borderWidth:1,borderColor:'#3C6268',alignItems:'center',justifyContent:'center',elevation:5}}><Ionicons name="settings-outline" color={cyan} size={23}/></Bubble>}</View>
 <View style={{backgroundColor:'#081416',borderRadius:25,borderWidth:1,borderTopColor:'#4A747B',borderColor:'#29454B',overflow:'hidden',elevation:7}}><Image source={p.cover?{uri:p.cover}:require('../assets/launch-background.png')} resizeMode="cover" style={{height:142,width:'100%',opacity:.85}}/><View style={{position:'absolute',right:14,top:15,backgroundColor:'#09171CDD',borderRadius:18,paddingHorizontal:10,paddingVertical:6}}><T c={cyan} size={11} b>{p.private?'PRIVATE':'ATHLETE ID'}</T></View><View style={{padding:15,paddingTop:0,gap:12}}><View style={[row,{marginTop:-38,alignItems:'flex-end'}]}><View style={{padding:4,borderRadius:48,backgroundColor:'#081416',borderWidth:1,borderColor:cyan,elevation:6}}><Image source={p.avatar?{uri:p.avatar}:require('../assets/nova-health-logo.png')} style={{width:76,height:76,borderRadius:38,backgroundColor:'#162C30'}}/></View><View style={{flex:1,paddingBottom:2}}><T b size={24}>{p.name}</T><M>@{p.username||'athlete'}</M></View></View>{!!p.city&&<T c={cyan} size={13}>⌖ {p.city}</T>}{!!p.bio&&<T>{p.bio}</T>}
 {p.allowed&&<View style={[row,{justifyContent:'space-around',paddingVertical:8,borderTopWidth:1,borderTopColor:line}]}>{[[list.length,'Activities','History'],[p.followers,'Followers','Network'],[p.follows,'Following','Network']].map(([v,l,dest])=><Pressable key={l} disabled={!own||!nav} onPress={()=>nav(dest)} style={{flex:1,alignItems:'center'}}><T b size={21}>{v??0}</T><M>{l}</M></Pressable>)}</View>}
 <View style={row}>{own?<><View style={{flex:1}}><B icon="pencil" go={edit}>Edit profile</B></View><View style={{flex:1}}><B alt icon="share-social" go={()=>Share.share({message:p.name+' on NOVA Health · Search @'+p.username})}>Share</B></View></>:<><View style={{flex:1}}><B go={()=>run(async()=>{await api('social/follow/'+id,p.following||p.pending?'DELETE':'POST');await load()})}>{p.following?'Following ✓':p.pending?'Cancel request':p.private?'Request to follow':'+ Follow'}</B></View><View style={{flex:1}}><B alt go={()=>message?.(id)}>Message</B></View></>}</View></View></View>
 {own&&Number.isFinite(xp)&&<View style={[card,{backgroundColor:'#14251A',borderTopColor:'#83B45B',elevation:5}]}><View style={row}><View style={{width:49,height:49,borderRadius:15,backgroundColor:'#2A4320',borderWidth:1,borderColor:'#88C04C',alignItems:'center',justifyContent:'center'}}><Ionicons name="shield-checkmark" color={green} size={29}/></View><View style={{flex:1}}><T c={green} size={11} b>ATHLETE PROGRESSION</T><T size={21} b>Level {1+Math.floor(xp/500)}</T></View><T b c={green}>{xp} XP</T></View><LiquidProgress value={xp%500} target={500}/><M>{500-xp%500} XP to next level</M></View>}
 {p.allowed&&<View style={[card,{backgroundColor:'#0A1B20',borderTopColor:'#426F76',elevation:5}]}><View style={[row,{justifyContent:'space-between'}]}><T c={cyan} b size={12}>PERFORMANCE / VISIBLE WORKOUTS</T><Ionicons name="pulse" color={cyan} size={22}/></View><T b size={36}>{km.toFixed(1)} <T c={cyan} size={17}>km</T></T><View style={[row,{height:42,alignItems:'flex-end',gap:4}]}>{list.slice(0,14).reverse().map(a=><View key={a.id} style={{flex:1,maxWidth:30,borderRadius:4,backgroundColor:cyan,height:Math.max(3,42*(+a.minutes||0)/Math.max(1,...list.slice(0,14).map(x=>+x.minutes||0)))}}/>)}</View><M>{Math.floor(minutes/60)} h {Math.floor(minutes%60)} min · latest {Math.min(14,list.length)} workouts shown in chart</M></View>}</Reveal>
 {!p.allowed?<Line title="Private account" sub="Follow this athlete to see shared activities."/>:<>
 {own&&nav&&[['Training',[['History','Activities','pulse'],['Analytics','Analytics','stats-chart'],['Routes','Saved routes','map'],['Calendar','Calendar','calendar'],['Goals','Daily goals','flag'],['Streaks','Streaks','flame']]],['Community & progress',[['Groups','Clubs','people'],['Network','Connections','git-network'],['Badges','Badges','medal'],['Levels','Level & XP','trophy']]],['Tools & privacy',[['Safety','Live safety','shield'],['Devices','Devices','watch'],['Imports','Import activities','download'],['Sync','Sync & storage','sync'],['Queue','Pending workouts','time'],['Settings','Settings','settings']]]].map(([title,entries])=><View key={title} style={{gap:9}}><T b size={18}>{title}</T><View style={{flexDirection:'row',flexWrap:'wrap',gap:9}}>{entries.map(([k,v,icon])=><View key={k} style={{width:'48.5%'}}><Bubble accessibilityRole="button" onPress={k==='Routes'?saved:k==='Groups'?groups:()=>nav(k)} style={[card,{minHeight:84,backgroundColor:'#0C1D21',borderTopColor:'#41666D',elevation:4}]}><View style={[row,{justifyContent:'space-between'}]}><View style={{width:34,height:34,borderRadius:11,backgroundColor:'#12363B',borderWidth:1,borderColor:'#32626B',alignItems:'center',justifyContent:'center'}}><Ionicons name={icon} size={20} color={cyan}/></View><Ionicons name="chevron-forward" color={green} size={16}/></View><T b size={14}>{v}</T></Bubble></View>)}</View></View>)}
 <H>{own?'Activity archive':'Athlete activity'}</H><Tabs value={tab} set={S} list={['Activities','Stats','Routes','Clubs','Badges']}/>
 {tab==='Activities'&&(list.length?list.slice(0,limit).map(a=><Line key={a.id} shape={a.shape} title={a.title||a.type} sub={a.date+' · '+clock(a.minutes*60)} right={Number(a.distance).toFixed(2)+' km'} go={a.post?()=>open(a.post):undefined}/>):<Empty title="No visible activities yet" detail="Your shared workouts will appear here." icon="fitness-outline"/>)}
 {tab==='Activities'&&limit<list.length&&<B alt go={()=>Limit(limit+10)}>More activities</B>}
 {tab==='Stats'&&<HistoryChart list={list} today={today||new Date().toISOString().slice(0,10)}/>}{tab==='Stats'&&<Metrics data={[[km.toFixed(2),'Kilometres'],[(minutes/60).toFixed(1),'Hours'],[Math.max(0,...list.map(a=>+a.distance||0)).toFixed(2),'Longest km']]}/>}
 {tab==='Routes'&&(own?<B go={saved}>Saved routes</B>:<>{p.routes?.map(r=><Line key={r.id} title={r.title} sub={r.sport} right={Number(r.distance).toFixed(2)+' km'}/>)}{!p.routes?.length&&<M>No public routes.</M>}</>)}
 {tab==='Clubs'&&<>{p.clubs?.map((c,i)=><Line key={i} title={c.name}/>)}{!p.clubs?.length&&<M>No visible clubs.</M>}{own&&<B go={groups}>Explore groups</B>}</>}
 {tab==='Badges'&&[1,5,10,21.1,42.2].map(n=><Line key={n} title={n+' km in one workout'} right={list.some(a=>a.distance>=n)?'★ Earned':'Locked'}/>)}
 </>}</View>
}

const when=s=>new Date(s).toLocaleString();
const phase=e=>Date.parse(e.ends||e.starts)<Date.now()?'Completed':Date.parse(e.starts)>Date.now()?'Upcoming':'Active';
function Scores({items=[]}){return <><H>Leaderboard</H><M>Public distance plus your own workouts</M>{items.map((x,i)=><Line key={i} title={(i+1)+'   '+x.name+(x.me?' · You':'')} right={x.km.toFixed(2)+' km'}/>)}{!items.length&&<M>No participants yet.</M>}</>}
export function Groups({registerBack,token,user}){
 const [page,G]=useState('Groups'),[mine,Mine]=useState(()=>read(user.id,'mine',[])),[all,All]=useState(()=>read(user.id,'clubs',[])),[events,Events]=useState(()=>read(user.id,'events',[])),[club,C]=useState(null),[work,W]=useState({}),[tab,S]=useState('Posts'),[d,D]=useState({}),[q,Q]=useState(''),[draft,F]=useState(''),[busy,L]=useState(false),[eid,EV]=useState(null),[filter,A]=useState('All'),[global,Global]=useState({items:[],admin:false}),[selectedGlobal,SelectGlobal]=useState(null),[globalForm,GlobalForm]=useState({kind:'Challenge',sport:'Run'});
 const api=(path='',m,b)=>request('/api/health/clubs'+path,token,m,b);
 const run=async fn=>{if(busy)return;L(true);try{await fn()}catch(e){Alert.alert('Groups',e.message)}finally{L(false)}};
 const load=async()=>{
  const [a,b,c,g]=await Promise.all([api('?scope=mine'),api(),api('/community'),request('/api/health/global',token)]);Global(g);
  Mine(a.items);All(b.items);Events(c.items);remember(user.id,'mine',a.items);remember(user.id,'clubs',b.items);remember(user.id,'events',c.items);
 };
 useEffect(()=>{run(load)},[]);
 useEffect(()=>{
  if(page!=='Club'||!club?.joined||tab!=='Chat'||busy)return;
  let alive=true,fetching=false;
  const timer=setInterval(async()=>{
   if(fetching)return;
   fetching=true;
   try{
    const {items}=await api('/'+club.id+'/workspace?messages=1');
    if(alive)W(old=>({...old,items}));
   }catch{}finally{fetching=false}
  },8000);
  return ()=>{alive=false;clearInterval(timer)};
 },[page,club?.id,tab,busy]);
 const view=async id=>{
  const c=await api('/'+id);
  let w={};
  if(c.joined){
   w=await api('/'+id+'/workspace');
   w.members=(await api('/'+id+'/members')).items;
   if(w.admin)w.requests=(await api('/'+id+'/requests')).items;
  }
  W(w);C(c);G('Club');
 };
 const hub=()=>{G('Groups');EV(null);Q('');run(load)};
 const go=x=>{A('All');EV(null);G(x)};
 const modify=(path,m='POST',data)=>run(async()=>{await api('/'+club.id+'/'+path,m,data);await view(club.id);await load()});
 const event=events.find(x=>x.id===eid);
 const challenge=page==='Challenges';
 const items=events.filter(x=>!!x.goal===challenge&&(filter==='All'||(filter==='Joined'?x.registered:phase(x)===filter)));
 const clubs=xs=>xs.length?xs.map(c=><Line key={c.id} title={c.name} sub={c.member_count+' members · '+c.visibility} right={c.pending?'Requested':c.joined?'Open ›':'View ›'} go={()=>{S('Posts');F('');run(()=>view(c.id))}}/>):<M>No clubs here yet.</M>;
 const saveClub=()=>run(async()=>{
  const v={name:d.name,description:d.description,visibility:d.visibility,logo:d.logo,cover:d.cover};
  const id=d.id||(await api('','POST',v)).id;
  if(d.id)await api('/'+id,'PATCH',v);
  S('Posts');await view(id);await load();
 });
 const submit=()=>run(async()=>{
  const stamp=s=>{const t=Date.parse(String(s).trim().replace(' ','T'));if(!Number.isFinite(t))throw Error('Enter local date and time as YYYY-MM-DD HH:mm');return new Date(t).toISOString()};
  const data={title:d.title,details:d.details,starts:stamp(d.starts)};
  if(d.challenge&&!(Number(d.goal)>0))throw Error('Enter a distance goal');
  if(d.challenge)Object.assign(data,{goal:Number(d.goal),ends:stamp(d.ends)});
  await api('/'+club.id+'/events','POST',data);await load();go(d.challenge?'Challenges':'Events');
 });
 const back=()=>{if(selectedGlobal){SelectGlobal(null);return;}if(eid)EV(null);else if(page==='Schedule'||(page==='Manage club'&&d.id))G('Club');else hub()};
 useEffect(()=>registerBack?.(()=>{if(page==='Groups'&&!selectedGlobal&&!eid)return false;back();return true}),[registerBack,page,selectedGlobal,eid,club,d.id]);
 const refresh=()=>run(async()=>{if(page==='Club')await view(club.id);await load()});
 const eventCard=x=><Line key={x.id} title={x.title} sub={x.name+' · '+when(x.starts)} right={x.registered?'Joined':x.goal?x.goal+' km':phase(x)} go={()=>EV(x.id)}/>;
 return <View style={stack}>
 <View style={row}>{page!=='Groups'&&<B alt go={back}>‹</B>}<View style={{flex:1}}><H>{page==='Club'?club.name:page}</H></View>{busy?<ActivityIndicator color={cyan}/>:<B alt go={refresh}>Refresh</B>}</View>
 {page==='Groups'&&<>
 <View style={[card,{overflow:'hidden',height:125,justifyContent:'flex-end'}]}><Image source={require('../assets/launch-background.png')} style={{position:'absolute',width:'100%',height:125,right:0,opacity:.65}}/><T b size={24}>Find your crew</T><T c={cyan}>Clubs · Challenges · Events</T></View>
 <View style={row}>{[['My clubs',mine.length,'people-outline'],['Challenges',events.filter(x=>x.goal&&x.registered).length,'trophy-outline'],['Events',events.filter(x=>!x.goal&&x.registered).length,'calendar-outline']].map(([x,n,i])=><Pressable key={x} onPress={()=>go(x)} style={[card,{flex:1,padding:8,alignItems:'center'}]}><Ionicons name={i} color={x==='Events'?cyan:green} size={24}/><T size={12}>{x}</T><H>{n}</H></Pressable>)}</View>
 <H>Universal community</H><B icon="trophy-outline" go={()=>go('Global challenges')}>Global challenges</B><B alt icon="calendar-outline" go={()=>go('Global events')}>Global events</B><H>My clubs</H>{clubs(mine)}<B go={()=>go('Discover clubs')} icon="search">Discover clubs</B><B alt go={()=>{D({visibility:'Public'});G('Create club')}}>＋ Create club</B>
 <H>Upcoming events</H>{events.filter(x=>!x.goal&&phase(x)==='Upcoming').reverse().slice(0,3).map(eventCard)}{!events.some(x=>!x.goal&&phase(x)==='Upcoming')&&<M>Club admins can schedule events from their workspace.</M>}</>}
 {['Global challenges','Global events'].includes(page)&&<>
 <View style={[card,{borderTopColor:cyan,elevation:5}]}><T c={cyan} b>EVERY ATHLETE · EVERYWHERE</T><H>{page==='Global challenges'?'Train together':'Community events'}</H><M>Join without a club. Challenge progress uses eligible GPS workouts recorded after joining. Joining shares aggregate distance on the leaderboard if your profile is public.</M></View>
 {selectedGlobal?<><View style={card}><H>{selectedGlobal.event.title}</H><T>{selectedGlobal.event.details}</T><M>{selectedGlobal.event.sport} · {when(selectedGlobal.event.starts)} – {when(selectedGlobal.event.ends)}</M>{selectedGlobal.event.kind==='Challenge'&&<><Metrics data={[[selectedGlobal.km+' km','Your progress'],[selectedGlobal.event.goal+' km','Goal']]}/><View style={{height:10,backgroundColor:line,borderRadius:10}}><View style={{height:10,width:Math.min(100,100*selectedGlobal.km/selectedGlobal.event.goal)+'%',backgroundColor:green,borderRadius:10}}/></View>{selectedGlobal.progressLimited&&<M>Progress could not be fully calculated; your incomplete result is not ranked. Try again after syncing.</M>}{selectedGlobal.earned&&<T c={green} b>🏅 Challenge completed</T>}</>}</View>{selectedGlobal.event.kind==='Challenge'&&<Scores items={selectedGlobal.scores}/>}<M>Top 50 refreshed scores. Open this challenge after syncing to refresh your score. GPS checks do not prove authenticity.</M>{Date.parse(selectedGlobal.event.ends)>Date.now()&&<B go={()=>run(async()=>{const id=selectedGlobal.event.id;await request('/api/health/global/'+id+'/join',token,selectedGlobal.joined?'DELETE':'POST');SelectGlobal(await request('/api/health/global/'+id,token));await load()})}>{selectedGlobal.joined?'Leave':selectedGlobal.event.kind==='Challenge'?'Join challenge':'Register'}</B>}<B alt go={()=>SelectGlobal(null)}>Back to community</B></>:<>{global.items.filter(e=>e.kind===(page==='Global challenges'?'Challenge':'Event')).map(e=><Line key={e.id} title={e.title} sub={e.sport+' · '+when(e.starts)+' · '+e.entrants+' participants'} right={e.joined?'Joined':phase(e)} go={()=>run(async()=>SelectGlobal(await request('/api/health/global/'+e.id,token)))}/>)}{!global.items.some(e=>e.kind===(page==='Global challenges'?'Challenge':'Event'))&&<M>No official entries published yet.</M>}{global.admin&&<B go={()=>{GlobalForm({kind:page==='Global challenges'?'Challenge':'Event',sport:'Run'});G('Publish global')}}>＋ Publish official entry</B>}</>}
 </>}
 {page==='Publish global'&&global.admin&&<><H>Official community entry</H><Tabs list={['Challenge','Event']} value={globalForm.kind} set={kind=>GlobalForm({...globalForm,kind})}/><Tabs list={['Run','Walk','Cycle','Hike']} value={globalForm.sport} set={sport=>GlobalForm({...globalForm,sport})}/><Fields d={globalForm} set={GlobalForm} fields={{title:'Title',details:'Description / venue',starts:'Start date · YYYY-MM-DD HH:mm',ends:'End date · YYYY-MM-DD HH:mm',...(globalForm.kind==='Challenge'?{goal:'Target kilometres'}:{})}}/><B go={()=>run(async()=>{const date=x=>new Date(String(x).replace(' ','T')).toISOString();await request('/api/health/global',token,'POST',{...globalForm,starts:date(globalForm.starts),ends:date(globalForm.ends)});await load();G(globalForm.kind==='Challenge'?'Global challenges':'Global events')})}>Publish</B></>}
 {page==='My clubs'&&clubs(mine)}
 {page==='Discover clubs'&&<><TextInput style={[card,{color:'white'}]} placeholder="Search clubs or locations" placeholderTextColor={gray} value={q} onChangeText={Q}/>{clubs(all.filter(x=>(x.name+' '+x.description).toLowerCase().includes(q.toLowerCase())))}
 <B alt go={()=>run(async()=>{await api('/'+q.trim()+'/request','POST');Alert.alert('Membership requested')})}>Request private club by ID</B></>}
 {(page==='Create club'||page==='Manage club')&&<><Hero d={d} set={D} club/><Fields d={d} set={D} fields={{name:'Club name',description:'Community, sport and location'}}/><Tabs list={['Public','Private']} value={d.visibility} set={v=>D({...d,visibility:v})}/><M>Admins approve members. Private clubs require a club ID. Join up to 3 clubs. Reach 15 members in 14 days to keep your club.</M><B go={saveClub}>Save club</B></>}
 {page==='Club'&&club&&<>
 <Hero d={club} club/><T>{club.description}</T><M>{club.member_count} members · {club.qualified?'Established':club.founding_needed+' needed by '+when(club.founding_deadline)}</M>
 {!club.joined?(club.pending?<B alt go={()=>modify('requests/'+user.id,'DELETE')}>Cancel request</B>:<B go={()=>modify('request')}>Request to join</B>):<>
 <View style={[row,{flexWrap:'wrap'}]}>{work.admin&&<B go={()=>{D(club);G('Manage club')}}>Manage</B>}<B alt go={()=>Share.share({message:club.name+' · NOVA Health club ID '+club.id})}>Invite</B>{work.admin&&<B alt go={()=>{D({challenge:false});G('Schedule')}}>＋ Schedule</B>}</View>
 <Tabs list={['Posts','Chat','Leaderboard','Members']} value={tab} set={x=>{S(x);F('')}}/>
 {['Posts','Chat'].includes(tab)&&<><TextInput multiline style={[card,{color:'white'}]} placeholder={tab==='Chat'?'Message your club':'Share a club update'} placeholderTextColor={gray} value={draft} onChangeText={F}/><B go={()=>run(async()=>{await api('/'+club.id+'/workspace','POST',{channel:tab,text:draft});F('');await view(club.id)})}>{tab==='Chat'?'Send':'Publish'}</B>
 {work.items.filter(x=>x.channel===tab).map(x=><View key={x.id} style={card}><T c={cyan} b>{x.name}</T><M>{when(x.created)}</M><T>{x.content}</T></View>)}{!work.items.some(x=>x.channel===tab)&&<M>Start the conversation.</M>}</>}
 {tab==='Leaderboard'&&<Scores items={work.scores}/>}
 {tab==='Members'&&<>{work.requests?.map(x=><View key={x.owner} style={card}><T>{x.name}</T><View style={row}><B go={()=>modify('requests/'+x.owner)}>Approve</B><B alt go={()=>modify('requests/'+x.owner,'DELETE')}>Decline</B></View></View>)}
 {work.members.map(x=><View key={x.owner} style={card}><T>{x.name} · {x.role}</T>{work.role==='Owner'&&x.owner!==user.id&&<B alt go={()=>modify('members/'+x.owner,'PATCH',{role:x.role==='Member'?'Admin':'Member'})}>{x.role==='Member'?'Make admin':'Remove admin role'}</B>}</View>)}
 <B alt go={()=>Alert.alert(work.role==='Owner'?'Delete club?':'Leave club?',club.name,[{text:'Cancel'},{text:'Confirm',onPress:()=>run(async()=>{await api('/'+club.id+(work.role==='Owner'?'':'/leave'),work.role==='Owner'?'DELETE':'POST');await load();G('Groups')})}])}>{work.role==='Owner'?'Delete club':'Leave club'}</B></>}
 </>}</>}
 {page==='Schedule'&&<><Tabs list={['Event','Challenge']} value={d.challenge?'Challenge':'Event'} set={v=>D({...d,challenge:v==='Challenge'})}/><Fields d={d} set={D} fields={{title:'Title',details:'Venue and details',starts:'Local start · YYYY-MM-DD HH:mm',...(d.challenge?{goal:'Goal in km',ends:'Local end · YYYY-MM-DD HH:mm'}:{})}}/><B go={submit}>Publish</B></>}
 {(challenge||page==='Events')&&(event?<><View style={card}><T c={green}>{phase(event)} · {event.name}</T><H>{event.title}</H><T>{event.details}</T><T c={cyan}>{when(event.starts)}</T>{event.ends&&<M>Until {when(event.ends)}</M>}<M>{event.entrants} participants</M></View>
 {challenge&&<><Metrics data={[[event.goal,'Target km'],[(event.scores.find(x=>x.me)?.km||0).toFixed(2),'Your km']]}/><Scores items={event.scores}/></>}
 {phase(event)!=='Completed'&&<B go={()=>run(async()=>{await api('/'+event.club+'/register/'+event.id,event.registered?'DELETE':'POST');await load()})}>{event.registered?'Cancel registration':challenge?'Join challenge':'Register now'}</B>}</>:<>
 <Tabs list={challenge?['All','Active','Upcoming','Completed','Joined']:['All','Upcoming','Joined','Completed']} value={filter} set={A}/>{items.map(eventCard)}{!items.length&&<M>No entries yet. Club admins can add one using Schedule.</M>}</>)}
 </View>
}

import {shiftDate,streakSummary} from './consistency-model';
import {NativeModules,PermissionsAndroid,Platform} from 'react-native';
import * as Location from 'expo-location';
import * as Files from 'expo-file-system/legacy';
function Shield({index,size}){
 return <View style={{width:size,height:size,overflow:'hidden',borderRadius:12}}><Image resizeMode="stretch" source={require('../assets/ranks.png')} style={{position:'absolute',width:size*3,height:size*2,left:-(index%3)*size,top:-Math.floor(index/3)*size}}/></View>
}
const tiers=['Rookie','Pacer','Strider','Vanguard','Elite','Legend'];
const colors=['#eba660','#cbdce7',green,cyan,'#d57cff','#ffcf53'];
function HistoryChart({list,today}){
 const [span,Span]=useState('7 days');
 const keys=Array.from({length:span==='Year'?12:span==='Month'?30:7},(_,i)=>span==='Year'?new Date(Date.UTC(+today.slice(0,4),+today.slice(5,7)-12+i,1)).toISOString().slice(0,7):shiftDate(today,i-(span==='Month'?29:6)));
 const data=keys.map(k=>list.reduce((n,a)=>n+(a.date?.startsWith(k)?Number(a.distance||0):0),0));
 return <View style={card}><H>Performance</H><Tabs value={span} set={Span} list={['7 days','Month','Year']}/><T c={green} b size={24}>{data.reduce((x,y)=>x+y,0).toFixed(2)} km</T>
 <View style={[row,{alignItems:'flex-end',height:110,gap:3}]}>{data.map((n,i)=><View key={i} style={{flex:1,height:Math.max(2,n/Math.max(.01,...data)*105),borderRadius:4,backgroundColor:i===data.length-1?cyan:green}}/>)}</View><M>{keys[0]}   —   {keys.at(-1)}</M></View>
}
export function Hub({registerBack,initial,initialPeer,token,user,nav,open,activities,today,xp,defs,unlocked,logout,plan,loadPlan,week,month,targets}){
 const [history,Hist]=useState(initialPeer?[initial,'Conversation']:[initial]),page=history.at(-1);
 const [data,Data]=useState({}),[q,Q]=useState(''),[f,F]=useState({}),[form,Form]=useState({}),[prefs,Prefs]=useState({}),[mode,Mode]=useState('All'),[peer,Peer]=useState(initialPeer||null),[members,Members]=useState([]),[text,TextValue]=useState(''),[err,Err]=useState(''),[answer,Answer]=useState(''),[proposal,Proposal]=useState(null),[busy,Busy]=useState(false);
 const api=(k,m,b)=>request(k.startsWith('/')?k:'/api/health/'+k,token,m,b);
 const hub='social/hub/';
 const go=x=>{Mode('All');Err('');Hist(h=>[...h,x])};
 const back=()=>{Pass('');Next('');Otp('');Replacement('');Mode('All');Err('');history.length>1?Hist(h=>h.slice(0,-1)):nav(['Messages','Search','Notifications','Coach'].includes(initial)?'Home':'Profile')};
 useEffect(()=>registerBack?.(()=>{if(history.length<=1)return false;back();return true}),[registerBack,history.length]);
 const run=async fn=>{if(busy)return;Busy(true);Err('');try{await fn()}catch(e){Err(e.message);Alert.alert('NOVA Health',e.message)}finally{Busy(false)}};
 const room=peer?.room?hub+'rooms/'+peer.id:'inbox/threads/'+peer?.id;
 const paths={Messages:{chats:'inbox/conversations',rooms:hub+'rooms',messageRequests:'inbox/requests'},Network:{people:hub+'network'},'Create group':{people:hub+'network'},Conversation:{messages:room},'Plan history':{past:'coach/history'},Notifications:{notes:'inbox/notifications',requests:'social/follow-requests'},Social:{notes:'inbox/notifications',requests:'social/follow-requests'},Privacy:{privacy:'privacy',sessions:'/api/account/sessions',blocked:'/api/connect/block',me:'athletes/me'},Recovery:{deletion:'privacy/deletion'},Saved:{saved:'social/bookmarks'},Search:{clubs:'clubs',events:'clubs/community',routes:hub+'routes'}};
 const fetchPage=async()=>Object.fromEntries(await Promise.all(Object.entries(paths[page]||{}).map(async([k,path])=>{try{const r=await api(path);return [k,r.items??r]}catch(e){if(k==='messages'&&e.status===403&&String(e.message).includes('accepted request'))return ['requestRequired',true];throw e}})));
 const reload=async()=>Data(await fetchPage());
 useEffect(()=>{let alive=true;api(hub+'prefs').then(v=>{if(alive)Prefs(v)}).catch(e=>Err(e.message));return()=>{alive=false}},[]);
 useEffect(()=>{
  let alive=true;Data({});
  const tick=()=>fetchPage().then(v=>{if(alive)Data(v)}).catch(e=>{if(alive)Err(e.message)});
  tick();const timer=['Conversation','Messages','Notifications'].includes(page)?setInterval(tick,7000):null;
  return()=>{alive=false;clearInterval(timer)}
 },[page,peer?.id]);
 const [results,Results]=useState([]);
 useEffect(()=>{let ok=true;Results([]);if(page!=='Search'||q.trim().replace(/^@/,'').length<2)return;
 const timer=setTimeout(()=>api('social/people?q='+encodeURIComponent(q.trim())).then(r=>{if(ok)Results(r.items)}).catch(e=>{if(ok)Err(e.message)}),260);return()=>{ok=false;clearTimeout(timer)}},[page,q]);
 const save=changes=>run(async()=>{const v={...prefs,...changes};await api(hub+'prefs','PUT',v);Prefs(v)});
 const chat=(id,name,room=false)=>{Peer({id,name,room});TextValue('');go('Conversation')};
 const person=x=>{Peer(x);go('Athlete')};
 const field=(value,set,hint,secure=false)=><TextInput value={value||''} onChangeText={set} secureTextEntry={secure} autoCapitalize="none" placeholder={hint} placeholderTextColor={gray} style={[card,{color:'#fff',flexGrow:1}]}/>;
 const toggle=(title,v,change)=><View key={title} style={[card,row]}><View style={{flex:1}}><T>{title}</T></View><Switch trackColor={{true:green}} value={!!v} onValueChange={change}/></View>;
 const link=(title,go,right,sub)=><Line key={title} title={title} go={go} right={right} sub={sub}/>;
 const items=k=>data[k]||[],matches=s=>String(s).toLowerCase().includes(q.trim().toLowerCase());
 const userRow=(x,select=()=>person(x),right)=> <Pressable key={x.id} style={[card,row]} onPress={select}><Image source={x.avatar?{uri:x.avatar}:require('../assets/nova-health-logo.png')} style={{width:49,height:49,borderRadius:18}}/><View style={{flex:1}}><T b>{x.name}</T><M>@{x.username||'athlete'} {x.mutual_count!=null?' · '+x.mutual_count+' mutual':''}</M></View><T c={green} b>{right||'›'}</T></Pressable>;
 const requests=items('requests').map(x=><View key={x.id} style={card}>{userRow(x)}<View style={row}>{['Approve','Decline'].map((a,i)=><B key={a} alt={!!i} go={()=>run(async()=>{await api('social/follow-requests/'+x.id,i?'DELETE':'POST');await reload()})}>{a}</B>)}</View></View>);
 const [pos,Pos]=useState(null);
 const nearby=r=>!pos||Math.hypot((r.start_lat-pos.latitude)*111,(r.start_lon-pos.longitude)*111*Math.cos(pos.latitude*Math.PI/180))<=Number(f.radius||50);
 const entries={Athletes:results.filter(x=>(!f.type||x.private===(f.type==='Private'))&&Number(x.mutual_count)>=Number(f.mutual||0)&&(!f.city||x.city?.toLowerCase().includes(f.city.toLowerCase()))),Clubs:items('clubs').filter(x=>matches(x.name+' '+x.description)),Events:items('events').filter(x=>matches(x.title+' '+x.details)&&(!f.date||Date.parse(x.starts)>=Date.parse(f.date))),Routes:items('routes').filter(x=>matches(x.title)&&(!f.sport||x.sport===f.sport)&&nearby(x))};
 const config=data.privacy?.settings||{},profile=data.me?.profile;
 const privacy=(key,v)=>run(async()=>{await api('privacy','PUT',{[key]:v,...(key==='activity_visibility'?{futureOnly:true}:{})});await reload()});
 const start=()=>nav('Track');
 const summary=streakSummary(activities,today),level=1+Math.floor(xp/500),tier=Math.min(5,Math.floor(level/10)),km=activities.filter(a=>a.date===today).reduce((n,a)=>n+Number(a.distance||0),0);
 const pct=(a,b)=><LiquidProgress value={a} target={+b||1}/>;
 const [day,Day]=useState((new Date().getDay()+6)%7);
 const session=plan?.schedule?.[day];
 const titles={Search:'Search & Results',Filters:'Advanced search filters',Messages:'Message inbox',Network:'Connections',Notifications:'Notification Center',Preferences:'Notification Preferences',Coach:'AI coach dashboard',Plan:'Training Plan Details',Adjust:'Coach chat and adjustment',Settings:'Settings Hub',Privacy:'Privacy and security',Recovery:'Deletion and recovery',Levels:'Athlete levels & XP',Badges:'Achievements & Badges',Goals:'Goals and Daily Missions',Streaks:'Consistency & Streaks',Social:'Social activity',Conversation:peer?.name};
 const [otp,Otp]=useState(''),[replacement,Replacement]=useState(''),[sent,Sent]=useState(0),[left,Left]=useState(0);
 useEffect(()=>{if(!sent)return;const tick=()=>Left(Math.max(0,Math.ceil((sent-Date.now())/1000)));tick();const id=setInterval(tick,1000);return()=>clearInterval(id)},[sent]);
 const [pass,Pass]=useState(''),[next,Next]=useState('');
 const schedule=()=>run(async()=>{
  const time=form.time||prefs.time||'07:00';
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Use HH:mm in 24-hour time');
  if(!NativeModules.NovaReminder)throw Error('Requires the new Android APK');
  if(+Platform.Version>=33&&(await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS'))!=='granted')throw Error('Allow notifications first');
  await NativeModules.NovaReminder.schedule(time);
  const updated={...prefs,time,Reminders:true};await api(hub+'prefs','PUT',updated);Prefs(updated);Alert.alert('Daily reminder set',time);
 });
 return <View style={stack}><View style={row}><B alt go={back}>‹</B><View style={{flex:1}}><H>{titles[page]||page}</H></View>{busy&&<ActivityIndicator color={cyan}/>}</View>
 {!!err&&<T c="#FF958C">{err}</T>}
 {page==='Search'&&<>
 <View style={row}><View style={{flex:1}}>{field(q,Q,'Name, @username, route or club')}</View><B alt icon="options" go={()=>go('Filters')}>Filters</B></View>
 <Tabs list={['All',...Object.keys(entries)]} value={mode} set={Mode}/>
 {q.trim().length<2&&<M>Type two letters to find athletes, including private accounts.</M>}
 {Object.entries(entries).map(([k,xs])=>mode==='All'||mode===k?<View key={k} style={{gap:8}}><T b c={cyan}>{k} · {xs.length}</T>{(f.sort==='Name'?xs.slice().sort((a,b)=>(a.name||a.title).localeCompare(b.name||b.title)):xs).slice(0,mode==='All'?4:100).map(x=>k==='Athletes'?userRow(x,()=>person(x),x.following?'Following':x.pending?'Requested':x.private?'Request':'Follow'):<Line key={x.id} title={k==='Clubs'?x.name:x.title} sub={k==='Routes'?x.sport+' · '+Number(x.distance).toFixed(2)+' km':x.details||x.description} go={()=>{Peer({...x,kind:k});go('Details')}}/>)}{mode==='All'&&xs.length>4&&<B alt go={()=>Mode(k)}>See all</B>}</View>:null)}
 </>}
 {page==='Details'&&<><H>{peer.title||peer.name}</H><T>{peer.details||peer.description||peer.sport}</T>{peer.starts&&<M>{when(peer.starts)}</M>}<B go={()=>nav(peer.kind==='Routes'?'Maps':'Groups')}>Open {peer.kind==='Routes'?'Maps':'Groups'}</B></>}
 {page==='Filters'&&<>
 <H>Route sport</H><Tabs list={['Run','Cycle','Walk','Hike']} value={f.sport} set={sport=>F({...f,sport})}/>
 <Fields d={f} set={F} fields={{city:'Athlete city',mutual:'Minimum mutual connections',date:'Events from YYYY-MM-DD'}}/>
 <H>Routes within {f.radius||50} km</H><Tabs list={['5','10','25','50','100']} value={f.radius||'50'} set={radius=>F({...f,radius})}/>
 <B alt go={()=>run(async()=>{if(!(await Location.requestForegroundPermissionsAsync()).granted)throw Error('Location permission required');Pos((await Location.getCurrentPositionAsync({})).coords)})}>{pos?'Location selected':'Use my location'}</B>
 <H>Profile type</H><Tabs list={['Public','Private']} value={f.type} set={type=>F({...f,type})}/><H>Sort by</H><Tabs list={['Relevance','Name']} value={f.sort||'Relevance'} set={sort=>F({...f,sort})}/><B alt go={()=>{F({});Pos(null)}}>Reset</B><B go={back}>Show results</B></>}
 {page==='Athlete'&&<Athlete key={peer.id} id={peer.id} own={peer.id===user.id} token={token} menu={()=>go('Settings')} saved={()=>nav('Maps')} groups={()=>nav('Groups')} message={id=>chat(id,peer.name)} open={open}/>}
 {page==='Network'&&<><Tabs list={['Followers','Following','Mutual']} value={mode==='All'?'Followers':mode} set={Mode}/>{field(q,Q,'Find a connection')}{items('people').filter(x=>(mode==='Mutual'?x.inbound&&x.outbound:mode==='Following'?x.outbound:x.inbound)&&matches(x.name+' '+x.username)).map(x=>userRow(x))}<B alt go={()=>go('Social')}>Social activity</B></>}
 {page==='Messages'&&<>{field(q,Q,'Search messages')}<Tabs list={['All','Chats','Groups','Requests']} value={mode} set={Mode}/>
 <B go={()=>{Q('');go('Create group')}}>＋ Create group conversation</B>
 {['All','Chats'].includes(mode)&&items('chats').filter(x=>matches(x.peer_name)).map(x=><Pressable key={x.peer} onPress={()=>chat(x.peer,x.peer_name)} style={[row,{paddingVertical:10,borderBottomWidth:1,borderColor:'#172C30'}]}><Image source={x.peer_avatar?{uri:x.peer_avatar}:require('../assets/nova-health-logo.png')} style={{width:52,height:52,borderRadius:26}}/><View style={{flex:1,gap:4}}><T b={x.unread}>{x.peer_name}</T><Text numberOfLines={1} style={{color:x.unread?'white':gray,fontSize:13}}>{x.sender===user.id?'You: ':''}{x.body}</Text></View><M>{new Date(x.created).toLocaleDateString()}</M>{x.unread&&<View style={{width:9,height:9,borderRadius:5,backgroundColor:cyan}}/>}</Pressable>)}
 {['All','Groups'].includes(mode)&&items('rooms').filter(x=>matches(x.name)).map(x=>link(x.name,()=>chat(x.id,x.name,true),'Group'))}
 {mode==='Requests'&&<><H>Message requests</H>{items('messageRequests').map(x=><View key={x.id} style={card}>{userRow(x)}<T>{x.body}</T><M>{when(x.created)}</M><View style={row}><B go={()=>run(async()=>{await api('inbox/requests/'+x.id,'PATCH');chat(x.id,x.name)})}>Accept</B><B alt go={()=>run(async()=>{await api('inbox/requests/'+x.id,'DELETE');await reload()})}>Decline</B></View></View>)}{!items('messageRequests').length&&<Empty title="No pending requests" detail="New message requests appear here."/>}</>}</>}
 {page==='Create group'&&<><Fields d={form} set={Form} fields={{group:'Group name'}}/>{field(q,Q,'Search mutual athletes')}{items('people').filter(x=>x.inbound&&x.outbound&&matches(x.name+' '+x.username)).map(x=>userRow(x,()=>Members(m=>m.includes(x.id)?m.filter(i=>i!==x.id):[...m,x.id]),members.includes(x.id)?'✓':'+'))}<SelectionStack items={items('people').filter(x=>members.includes(x.id)).map(x=>x.name)}/><B go={()=>run(async()=>{const r=await api(hub+'rooms','POST',{name:form.group,members});chat(r.id,form.group,true);Members([])})}>Create group · {members.length}</B></>}
 {page==='Conversation'&&<>{data.requestRequired&&<View style={card}><H>Message request</H><M>Send one introductory message. This athlete must approve before you can chat.</M></View>}{items('messages').map(x=><View key={x.id} style={[card,{alignSelf:x.sender===user.id?'flex-end':'flex-start',maxWidth:'87%',backgroundColor:x.sender===user.id?'#00535A':'#0B191A'}]}>{!!x.name&&<T c={green}>{x.name}</T>}<T>{x.body}</T><M>{when(x.created)}</M></View>)}<View style={row}><View style={{flex:1}}>{field(text,TextValue,'Message…')}</View><B go={()=>run(async()=>{if(data.requestRequired){await api('inbox/requests/'+peer.id,'POST',{body:text});TextValue('');Alert.alert('Request sent','The athlete must accept before you can chat.');back()}else{await api(room,'POST',{body:text});TextValue('');await reload()}})}>{data.requestRequired?'Request':'Send'}</B></View></>}
 {['Social','Notifications'].includes(page)&&<>
 <B alt go={()=>go('Preferences')}>Notification preferences</B><Tabs list={['All','Social','Training']} value={mode} set={Mode}/>
 {mode!=='Training'&&requests}<H>Recent activity</H>{['Today','Earlier'].map(group=>{const notes=items('notes').filter(x=>prefs[x.kind]!==false&&(mode==='All'||(mode==='Training')===['training','achievement'].includes(x.kind))&&((new Date(x.created).toDateString()===new Date().toDateString())===(group==='Today')));return notes.length?<View key={group} style={{gap:9}}><T b>{group}</T>{notes.map(x=><SwipeAction key={x.id} label={x.read_at?'Read':'Mark read'} onAction={()=>run(async()=>{await api('inbox/notifications/'+x.id,'PATCH');await reload()})}><Pressable style={[row,{paddingVertical:10,borderBottomWidth:1,borderColor:line}]} onPress={()=>run(async()=>{await api('inbox/notifications/'+x.id,'PATCH');if(x.kind==='safety')nav('Safety');else if(x.kind==='message_request'){go('Messages');Mode('Requests')}else if(x.kind==='message')chat(x.actor,x.actor_name||'Direct message');else if(x.kind==='group')chat(x.reference,'Group',true);else if(['like','comment'].includes(x.kind)&&x.reference)open(x.reference);else if(x.actor)person({id:x.actor,name:x.actor_name});else await reload()})}><Image source={x.actor_avatar?{uri:x.actor_avatar}:require('../assets/nova-health-logo.png')} style={{width:44,height:44,borderRadius:22}}/><View style={{flex:1}}>{!!x.actor_name&&<T b>{x.actor_name}</T>}<T>{x.body}</T><M>{when(x.created)}</M></View>{!x.read_at&&<View style={{width:8,height:8,borderRadius:5,backgroundColor:cyan}}/>}</Pressable></SwipeAction>)}</View>:null})}
 <B go={()=>run(async()=>{await api(hub+'read','POST');await reload()})}>Mark all read</B></>}
 {page==='Preferences'&&<><H>Android workout reminder</H>{field(form.time??prefs.time,v=>Form({...form,time:v}),'07:00')}<B go={schedule}>Schedule daily reminder</B><B alt go={()=>{NativeModules.NovaReminder?.cancel();save({Reminders:false})}}>Cancel reminder</B><H>In-app notifications</H>{['like','comment','follow','message','group'].map(k=>toggle(k,prefs[k]!==false,v=>save({[k]:v})))}</>}
 {page==='Coach'&&<>
 <View style={[card,{borderTopColor:cyan,elevation:8,padding:20}]}><T c={cyan} b size={12}>NOVA COACH / TRAINING COMMAND</T><Ionicons name="sparkles" color={green} size={38}/><H>{plan?.goal||'Your next milestone'}</H><M>{plan?plan.days+' training days per week':'Create a plan around your available time.'}</M><View style={[card,{borderColor:'#326167',backgroundColor:'#0B292D'}]}><T c={green} b> TODAY'S SESSION</T><H>{session?.title||'No plan selected'}</H><M>{session?session.minutes+' minutes · '+(session.minutes?'Training':'Recovery'):'Start with a preview'}</M>{!!session?.minutes&&<B go={start}>Record workout</B>}</View><B go={()=>nav('PlanBuilder')}>{plan?'Replace training plan':'Build training plan'}</B><B alt go={()=>go('Plan')}>View weekly schedule</B><B alt go={()=>go('Plan history')}>Past training plans</B></View><Metrics data={[[week.toFixed(1)+' km','This week'],[summary.current+' days','Streak']]}/><View style={card}><H>Coach conversation</H><M>Ask about training or preview a recovery adjustment. No plan changes without approval.</M><B alt go={()=>go('Adjust')}>Talk to coach</B></View></>}
 {page==='Plan history'&&<><M>Previously replaced plans, saved securely for this account.</M>{items('past').map(x=><View key={x.id} style={card}><H>{x.plan.goal}</H><M>Replaced {when(x.archived)} · {x.plan.days} days / week</M>{x.plan.schedule.map((d,i)=><M key={i}>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]} · {d.title} · {d.minutes} min</M>)}</View>)}{!items('past').length&&<M>No archived plans yet.</M>}</>}
 {page==='Plan'&&<><H>{plan?.goal||'No saved plan'}</H>{plan?.schedule?.map((x,i)=><Line key={i} title={['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]+' · '+x.title} sub={x.minutes+' min'} right={day===i?'✓':'›'} go={()=>Day(i)}/>)}<B go={start}>Start workout</B><B alt go={()=>nav('PlanBuilder')}>Edit training plan</B></>}
 {page==='Adjust'&&<>
 <M>Local adjustments use your saved plan. Ask AI sends only your question to the configured provider after confirmation.</M>
 {field(text,TextValue,'How are you feeling?')}
 <B go={()=>run(async()=>{
 if(!plan)throw Error('Save a plan first');if(!text.trim())throw Error('Describe a change first');
 const tired=/tired|rest|recover|fatigue|easy|easier|less|reduce|shorter/i.test(text);if(!tired&&!/increase|longer|more time/i.test(text))throw Error('Try a shorter or longer session, or ask AI for another question.');
 const v={goal:plan.goal,days:plan.days,minutes:Math.max(10,Math.min(180,plan.minutes+(tired?-5:5))),lowRecovery:tired,targetKm:plan.target_km,confirmed:true};
 Proposal(v);Answer((tired?'Recovery week':'Standard week')+' · '+plan.minutes+' → '+v.minutes+' minutes per session. This regenerates the weekly schedule.')
 })}>Preview plan adjustment</B>
 <B alt go={()=>run(async()=>{const provider=(await api('/api/ai/providers')).find(x=>x.available);if(!provider)throw Error('No AI provider configured on Render. Local adjustments remain available.');Alert.alert('Send question to '+provider.id+'?',text,[{text:'Cancel'},{text:'Send',onPress:async()=>{try{Proposal(null);Answer((await api('/api/ai/chat','POST',{consent:true,provider:provider.id,messages:[{role:'user',content:'As a running coach, answer briefly: '+text}]})).reply)}catch(e){Err(e.message)}}}])})}>Ask AI</B>
 {!!answer&&<View style={card}><T>{answer}</T></View>}{proposal&&<><B go={()=>run(async()=>{await api('coach/plan','PUT',proposal);await loadPlan();Proposal(null);go('Plan')})}>Apply change</B><B alt go={()=>{Proposal(null);Answer('Plan unchanged.')}}>Keep plan</B></>}</>}
 {page==='Goals'&&<><H>Today · {km.toFixed(2)} km</H>{[['Record an activity',summary.completedToday],['Reach 3 km',km>=3],['Reach 5 km',km>=5]].map(([k,v])=><Line key={k} title={k} right={v?'✓ +25 XP':'25 XP'}/>)}
 <H>Week · {week.toFixed(1)} / {targets[0]} km</H>{pct(week,targets[0])}<H>Month · {month.toFixed(1)} / {targets[1]} km</H>{pct(month,targets[1])}<B go={()=>nav('Targets')}>Edit goals</B></>}
 {page==='Streaks'&&<>
 <View style={[card,{alignItems:'center'}]}><Ionicons name="flame" size={85} color={green}/><T size={34} b>{summary.current} day streak</T><M>Best · {summary.longest} days</M></View>
 <H>Last 35 days</H><View style={{flexDirection:'row',flexWrap:'wrap'}}>{Array.from({length:35},(_,i)=>shiftDate(today,i-34)).map(k=><View key={k} style={{width:'14.28%',padding:3}}><View style={{backgroundColor:activities.some(x=>x.date===k)?'#316400':line,paddingVertical:10,borderRadius:8,alignItems:'center',borderWidth:1,borderColor:k===today?cyan:'#000'}}><T>{k.slice(-2)}</T></View></View>)}</View><B alt go={()=>nav('Consistency')}>Full streak history</B></>}
 {page==='Badges'&&<><H>{unlocked.length} / {defs.length} earned</H>{pct(unlocked.length,defs.length)}
 <View style={{flexDirection:'row',flexWrap:'wrap'}}>{defs.map(([id,title,n],i)=>{const yes=unlocked.some(a=>a[0]===id);return <View key={id} style={[card,{width:'49%',alignItems:'center'}]}><Ionicons name={yes?'medal':'lock-closed'} size={48} color={yes?colors[i%6]:gray}/><T b>{title}</T><M>{yes?'Earned':n+' km'}</M></View>})}</View><B go={()=>go('Levels')}>Athlete levels & XP</B></>}
 {page==='Levels'&&<><View style={[card,{alignItems:'center'}]}><Shield index={tier} size={200}/><Text style={{position:'absolute',top:85,color:'#fff',fontSize:42,fontWeight:'900'}}>{level}</Text><T size={26} b c={colors[tier]}>{tiers[tier].toUpperCase()}</T></View><H>{xp} XP · Level {level}</H>{pct(xp%500,500)}<M>{500-xp%500} XP to level {level+1}</M>
 {tiers.map((x,i)=><View key={x} style={[card,row,{borderColor:i===tier?green:line}]}><Shield index={i} size={46}/><T b>{i===5?'50+':(i*10||1)+' – '+(i*10+9)}     {x}</T></View>)}</>}
 {page==='Settings'&&<>
 <Hero d={user}/>{link('Edit profile',()=>nav('EditMe'))}
 {['Privacy','Notifications','Preferences','Network','Social','Saved','Goals','Streaks','Badges','Levels','Recovery'].map(k=>link(titles[k]||k,()=>go(k)))}
 {link('Activity defaults',()=>go('Privacy'),'›','Audience and GPS visibility')}
 {link('Storage & downloads',()=>nav('Sync'))}{link('Connected devices',()=>nav('Devices'))}{link('Appearance & wellness',()=>nav('More'))}{link('More settings & wellness',()=>nav('ProfileMenu'))}<B alt go={logout}>Log out</B></>}
 {page==='Saved'&&items('saved').map(x=><Line key={x.id} title={x.body||x.name} sub={x.name} go={()=>open(x.id)}/>)}
 {page==='Privacy'&&<>
 <H>Account visibility</H><M>Everyone can search for your profile. Private accounts approve followers.</M>
 {profile&&<Tabs list={['Public','Private']} value={profile.visibility==='Public'?'Public':'Private'} set={x=>run(async()=>{await api('athletes/me','PUT',{...profile,visibility:x==='Private'?'Followers':'Public',show_level:!!profile.show_level});await reload()})}/>}
 {['activity_visibility','gps_visibility'].map(k=><View key={k} style={card}><T>{k==='activity_visibility'?'Default for new activities':'GPS visibility'}</T><Tabs list={['Public','Followers','Only Me']} value={config[k]} set={v=>privacy(k,v)}/></View>)}
 <H>Blocked accounts</H>{items('blocked').map(x=>link(x.name,()=>run(async()=>{await api('/api/connect/block','POST',{identifier:'NX-'+x.id,unblock:true});await reload()}),'Unblock'))}
 <H>Signed-in devices</H>{items('sessions').map(x=><Line key={x.id} title={x.device||'Session'} sub={when(x.created)} right="Revoke" go={()=>run(async()=>{await api('/api/account/session/revoke','POST',{id:x.id});await reload()})}/>)}
 {field(pass,Pass,'Current password',true)}{field(next,Next,'New password · minimum 12 characters',true)}<PasswordFeedback value={next}/><B go={()=>run(async()=>{await api('/api/account/password','POST',{current:pass,password:next});logout()})}>Change password and sign out</B></>}
 {page==='Recovery'&&<>
 <B alt go={()=>run(async()=>{const saf=Files.StorageAccessFramework,folder=await saf.requestDirectoryPermissionsAsync();if(!folder.granted)return;const info=await api('/api/account/export');const uri=await saf.createFileAsync(folder.directoryUri,'NOVA-export-'+Date.now()+'.json','application/json');await Files.writeAsStringAsync(uri,JSON.stringify(info));Alert.alert('Account export saved','Keep this file private. It contains personal data.')})}>Export account data</B>
 <T>Health profile deletion requests can be cancelled within seven days. Automatic erasure is not enabled.</T>
 {field(pass,Pass,'Current password',true)}
 {data.deletion?.deletion&&Date.parse(data.deletion.deletion.expires_at)<=Date.now()?null:data.deletion?.deletion?<B go={()=>run(async()=>{await api('privacy/deletion/cancel','POST');await reload()})}>Cancel health deletion</B>:<B alt go={()=>Alert.alert('Request Health profile deletion?','This leaves your NOVA-X account intact.',[{text:'Cancel'},{text:'Request',onPress:()=>run(async()=>{await api('privacy/deletion','POST',{password:pass,confirm:'DELETE NOVA HEALTH'});await reload()})}])}>Request Health profile deletion</B>}
 {!!data.deletion?.deletion&&<View style={card}><M>Recovery deadline · {when(data.deletion.deletion.expires_at)}</M>
 {Date.parse(data.deletion.deletion.expires_at)<=Date.now()&&<>{field(form.erase,v=>Form({...form,erase:v}),'Type ERASE HEALTH')}<B alt go={()=>Alert.alert('Erase Health data permanently?','Deletes workouts, routes, Health messages and clubs you own, including shared club content. Your NOVA-X login remains.',[{text:'Cancel'},{text:'Erase',style:'destructive',onPress:()=>run(async()=>{await api('privacy/deletion/finish','POST',{password:pass,confirm:form.erase});logout()})}])}>Erase Health data</B></>}</View>}
 <H>Delete NOVA-X account</H><T c="#ff938a">Permanent across all services. A deleted account cannot be recovered.</T>
 {field(next,Next,'Type DELETE to confirm')}
 <B alt go={()=>Alert.alert('Permanently delete NOVA-X?','All services will lose this account.',[{text:'Cancel'},{text:'Delete forever',style:'destructive',onPress:()=>run(async()=>{await api('/api/account/delete','POST',{password:pass,confirm:next});logout()})}])}>Delete account permanently</B>
 <H>Recover access</H><M>Reset your password by email. This cannot restore permanently deleted data.</M>
 <B alt go={()=>run(async()=>{await api('/api/auth/recovery-code','POST',{email:user.email});Sent(Date.now()+300000)})}>Email verification code</B>
 {!!left&&<><T c={cyan}>Expires in {clock(left)}</T>{field(otp,Otp,'6-digit code')}{field(replacement,Replacement,'New password · 12+ characters',true)}<PasswordFeedback value={replacement}/>
 <B go={()=>run(async()=>{await api('/api/auth/reset-code','POST',{email:user.email,code:otp,password:replacement,confirmPassword:replacement});logout()})}>Reset password and sign out</B></>}<B alt go={logout}>Sign out</B></>}
 </View>
}
