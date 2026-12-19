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
const B=({children,go,alt=false,icon})=><Pressable onPress={go} style={({pressed})=>[row,{opacity:pressed?.65:1,justifyContent:'center',backgroundColor:alt?'#021113':green,borderColor:alt?cyan:green,borderWidth:1,borderRadius:24,minHeight:42,paddingHorizontal:13,shadowColor:alt?cyan:green,elevation:4}]}>{icon&&<Ionicons name={icon} size={17} color={alt?cyan:'#000'}/>}<T size={13} b c={alt?cyan:'#000'}>{children}</T></Pressable>;
function Tabs({list,value,set}){return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:17}}>{list.map(x=><Pressable key={x} onPress={()=>set(x)} style={{paddingVertical:11,borderBottomWidth:2,borderColor:x===value?green:'transparent'}}><T b c={x===value?green:'#fff'}>{x}</T></Pressable>)}</ScrollView>}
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
 return <View><Image source={d.cover?{uri:d.cover}:require('../assets/launch-background.png')} style={{width:'100%',height:132,borderRadius:16}}/>
 <View style={[row,{marginTop:-32,paddingHorizontal:10}]}><Pressable disabled={!set} onPress={()=>pick(key)}><Image source={d[key]?{uri:d[key]}:require('../assets/nova-health-logo.png')} style={{width:88,height:88,borderRadius:44,borderWidth:2,borderColor:cyan,backgroundColor:'#001113'}}/>{set&&<T c={green}>Change {club?'logo':'photo'}</T>}</Pressable>
 <View style={{flex:1,paddingTop:36}}>{set?<B alt go={()=>pick('cover')} icon="camera-outline">Change cover</B>:<><H>{d.name}</H><M>{club?d.visibility:'@'+(d.username||'athlete')}</M></>}</View></View></View>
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
export function Performance({post}){
 const p=post.performance,a=post.activity;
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
 <H>Route top 10</H>{p.leaders?<><M>{p.total} athletes · Best GPS time per athlete</M>{p.leaders.map((v,i)=><Line key={i} title={(i+1)+'   '+v.name} right={clock(v.seconds)}/>)}{!!p.rank&&<T c={green}>You  #{p.rank}  ·  PB {clock(p.pb)}  ·  Percentile {p.percentile}</T>}</>:<M>No eligible route comparison. Other athletes must share GPS publicly.</M>}
 </View>
}
export function Athlete({token,id,own=false,updated,menu,message,saved,open,groups}){
 const [limit,Limit]=useState(10),[p,P]=useState(null),[d,D]=useState(null),[tab,S]=useState('Activities'),[busy,L]=useState(false),[error,E]=useState('');
 const api=(path,m,b)=>request('/api/health/'+path,token,m,b);
 const run=async f=>{if(busy)return;L(true);E('');try{await f()}catch(e){E(e.message);Alert.alert('Athlete',e.message)}finally{L(false)}};
 const load=async()=>P((await api('social/profile/'+id+'?expanded=1')).profile);
 useEffect(()=>{run(load)},[id]);
 if(!p)return error?<B go={()=>run(load)}>Retry profile</B>:<ActivityIndicator color={cyan}/>;
 const list=p.activities||[],km=list.reduce((n,a)=>n+Number(a.distance||0),0),minutes=list.reduce((n,a)=>n+Number(a.minutes||0),0);
 const edit=()=>run(async()=>{const {settings}=await api('privacy'),{profile}=await api('athletes/me');D({...p,...profile,discoverable:settings.discoverable})});
 const save=()=>run(async()=>{
  await api('social/identity','PUT',{name:d.name,username:d.username,profile:{bio:d.bio,city:d.city,visibility:d.visibility,show_level:!!d.show_level},discoverable:!!d.discoverable,avatar:d.avatar!==p.avatar?d.avatar:undefined,cover:d.cover!==p.cover?d.cover:undefined});
  updated?.({name:d.name.trim(),username:d.username.toLowerCase().replace(/^@/,''),avatar:d.avatar});
  await load();D(null);
 });
 if(d)return <View style={stack}><H>Edit athlete profile</H><Hero d={d} set={D}/><Fields d={d} set={D} fields={{name:'Display name',username:'NOVA username · once every 30 days',bio:'Bio',city:'Location'}}/>
 <H>Account visibility</H><Tabs list={['Public','Private','Only Me']} value={d.visibility==='Followers'?'Private':d.visibility} set={v=>D({...d,visibility:v==='Private'?'Followers':v})}/>
 <M>Private accounts approve new followers. Individual activity and GPS settings still apply.</M>
 <View style={row}><Switch value={!!d.discoverable} onValueChange={v=>D({...d,discoverable:v})}/><T>Appear in athlete search</T></View>
 <B go={save}>{busy?'Saving…':'Save changes'}</B><B alt go={()=>D(null)}>Cancel</B></View>;
 return <View style={stack}>{own&&<View style={[row,{justifyContent:'space-between'}]}><H>My athlete profile</H><B alt icon="settings-outline" go={menu}>Menu</B></View>}
 <Hero d={p}/>{!!p.city&&<T c={cyan}>⌖ {p.city}</T>}{!!p.bio&&<T>{p.bio}</T>}
 {p.allowed&&<Metrics data={[[list.length,'Activities'],[km.toFixed(1),'Km'],[p.followers,'Followers'],[p.follows,'Following']]}/>}
 <View style={row}>{own?<><B icon="pencil" go={edit}>Edit profile</B><B alt icon="share-social" go={()=>Share.share({message:p.name+' on NOVA Health · Search @'+p.username})}>Share profile</B></>:<><B go={()=>run(async()=>{await api('social/follow/'+id,p.following||p.pending?'DELETE':'POST');await load()})}>{p.following?'Following ✓':p.pending?'Cancel request':p.private?'Request to follow':'+ Follow'}</B><B alt go={()=>p.mutual?message(id):Alert.alert('Messages','Both athletes must follow each other.')}>Message</B></>}</View>
 {!p.allowed?<Line title="Private account" sub="Follow this athlete to see shared activities."/>:<>
 <Tabs value={tab} set={S} list={['Activities','Stats','Routes','Clubs','Badges']}/>
 {tab==='Activities'&&(list.length?list.slice(0,limit).map(a=><Line key={a.id} shape={a.shape} title={a.title||a.type} sub={a.date+' · '+clock(a.minutes*60)} right={Number(a.distance).toFixed(2)+' km'} go={a.post?()=>open(a.post):undefined}/>):<M>No visible activities yet.</M>)}
 {tab==='Activities'&&limit<list.length&&<B alt go={()=>Limit(limit+10)}>More activities</B>}
 {tab==='Stats'&&<Metrics data={[[km.toFixed(2),'Kilometres'],[(minutes/60).toFixed(1),'Hours'],[Math.max(0,...list.map(a=>+a.distance||0)).toFixed(2),'Longest km']]}/>}
 {tab==='Routes'&&(own?<B go={saved}>Saved routes</B>:<>{p.routes?.map(r=><Line key={r.id} title={r.title} sub={r.sport} right={Number(r.distance).toFixed(2)+' km'}/>)}{!p.routes?.length&&<M>No public routes.</M>}</>)}
 {tab==='Clubs'&&<>{p.clubs?.map((c,i)=><Line key={i} title={c.name}/>)}{!p.clubs?.length&&<M>No visible clubs.</M>}{own&&<B go={groups}>Explore groups</B>}</>}
 {tab==='Badges'&&[1,5,10,21.1,42.2].map(n=><Line key={n} title={n+' km in one workout'} right={list.some(a=>a.distance>=n)?'★ Earned':'Locked'}/>)}
 </>}</View>
}

const when=s=>new Date(s).toLocaleString();
const phase=e=>Date.parse(e.ends||e.starts)<Date.now()?'Completed':Date.parse(e.starts)>Date.now()?'Upcoming':'Active';
function Scores({items=[]}){return <><H>Leaderboard</H><M>Public distance plus your own workouts</M>{items.map((x,i)=><Line key={i} title={(i+1)+'   '+x.name+(x.me?' · You':'')} right={x.km.toFixed(2)+' km'}/>)}{!items.length&&<M>No participants yet.</M>}</>}
export function Groups({token,user}){
 const [page,G]=useState('Groups'),[mine,Mine]=useState([]),[all,All]=useState([]),[events,Events]=useState([]),[club,C]=useState(null),[work,W]=useState({}),[tab,S]=useState('Posts'),[d,D]=useState({}),[q,Q]=useState(''),[draft,F]=useState(''),[busy,L]=useState(false),[eid,EV]=useState(null),[filter,A]=useState('All');
 const api=(path='',m,b)=>request('/api/health/clubs'+path,token,m,b);
 const run=async fn=>{if(busy)return;L(true);try{await fn()}catch(e){Alert.alert('Groups',e.message)}finally{L(false)}};
 const load=async()=>{
  const [a,b,c]=await Promise.all([api('?scope=mine'),api(),api('/community')]);
  Mine(a.items);All(b.items);Events(c.items);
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
 const back=()=>{if(eid)EV(null);else if(page==='Schedule'||(page==='Manage club'&&d.id))G('Club');else hub()};
 const refresh=()=>run(async()=>{if(page==='Club')await view(club.id);await load()});
 const eventCard=x=><Line key={x.id} title={x.title} sub={x.name+' · '+when(x.starts)} right={x.registered?'Joined':x.goal?x.goal+' km':phase(x)} go={()=>EV(x.id)}/>;
 return <View style={stack}>
 <View style={row}>{page!=='Groups'&&<B alt go={back}>‹</B>}<View style={{flex:1}}><H>{page==='Club'?club.name:page}</H></View>{busy?<ActivityIndicator color={cyan}/>:<B alt go={refresh}>Refresh</B>}</View>
 {page==='Groups'&&<>
 <View style={[card,{overflow:'hidden',height:125,justifyContent:'flex-end'}]}><Image source={require('../assets/launch-background.png')} style={{position:'absolute',width:'100%',height:125,right:0,opacity:.65}}/><T b size={24}>Find your crew</T><T c={cyan}>Clubs · Challenges · Events</T></View>
 <View style={row}>{[['My clubs',mine.length,'people-outline'],['Challenges',events.filter(x=>x.goal&&x.registered).length,'trophy-outline'],['Events',events.filter(x=>!x.goal&&x.registered).length,'calendar-outline']].map(([x,n,i])=><Pressable key={x} onPress={()=>go(x)} style={[card,{flex:1,padding:8,alignItems:'center'}]}><Ionicons name={i} color={x==='Events'?cyan:green} size={24}/><T size={12}>{x}</T><H>{n}</H></Pressable>)}</View>
 <H>My clubs</H>{clubs(mine)}<B go={()=>go('Discover clubs')} icon="search">Discover clubs</B><B alt go={()=>{D({visibility:'Public'});G('Create club')}}>＋ Create club</B>
 <H>Upcoming events</H>{events.filter(x=>!x.goal&&phase(x)==='Upcoming').reverse().slice(0,3).map(eventCard)}{!events.some(x=>!x.goal&&phase(x)==='Upcoming')&&<M>Club admins can schedule events from their workspace.</M>}</>}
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
