import React,{useCallback,useEffect,useState,useRef} from 'react';
import {AppState,Alert,NativeModules,View,Text,TextInput,Switch,Pressable,StyleSheet} from 'react-native';
import {formalNotificationDraft} from './air-notification-intent.mjs';
const bridge=NativeModules.AirNotifications;
const apps=[['com.whatsapp','WhatsApp'],['com.whatsapp.w4b','WhatsApp Business'],['org.telegram.messenger','Telegram'],['com.instagram.android','Instagram']];
const style=StyleSheet.create({panel:{gap:10,padding:15,backgroundColor:'#1E272D',borderRadius:18,borderWidth:1,borderColor:'#35434B'},title:{fontSize:18,fontWeight:'700',color:'#E9EDF1'},text:{fontSize:15,color:'#E9EDF1'},muted:{fontSize:13,lineHeight:19,color:'#A8B5BB'},row:{flexDirection:'row',alignItems:'center',gap:8},button:{minHeight:46,justifyContent:'center',padding:13,borderRadius:12,backgroundColor:'#BA2C3D'},label:{fontWeight:'700',color:'#FFFFFF',textAlign:'center'},input:{padding:12,minHeight:55,borderRadius:12,borderColor:'#52616A',borderWidth:1,color:'#fff',backgroundColor:'#151B20'}});
const Btn=({title,onPress,disabled=false})=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[style.button,{opacity:disabled ? .55 : 1}]}><Text style={style.label}>{title}</Text></Pressable>;
const agree=(title,message)=>new Promise(resolve=>Alert.alert(title,message,[{text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:'Allow',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));
export default function AirNotifications({account,active,initial,onClearInitial}){
 const [status,setStatus]=useState({}),[rows,setRows]=useState([]),[selected,setSelected]=useState(''),[body,setBody]=useState(''),[notice,setNotice]=useState(''),[working,setWorking]=useState(false);
 const latest=useRef({account,active});latest.current={account,active};
 const live=()=>latest.current.account===account&&latest.current.active&&AppState.currentState==='active';
 const refresh=useCallback(async()=>{if(!bridge||!account||!active||AppState.currentState!=='active')return;try{const next=await bridge.status(account);if(latest.current.account===account&&latest.current.active&&AppState.currentState==='active')setStatus(next)}catch{if(latest.current.active)setStatus({})}},[account,active]);
 const clear=()=>{setRows([]);setSelected('');setBody('');setNotice('');};
 useEffect(()=>{clear();setStatus({});if(active){if(initial?.body)setBody(initial.body);onClearInitial?.();refresh()}
  const sub=AppState.addEventListener('change',s=>{if(s==='active')refresh();else{clear();setStatus({});onClearInitial?.()}});
  return()=>sub.remove();
 },[account,active,refresh]);
 useEffect(()=>{if(active&&initial){setBody(initial.body||'');setRows([]);setSelected('');onClearInitial?.();}},[active,initial]);
 async function run(callback){if(!live()||working)return;setWorking(true);setNotice('');try{await callback()}catch(e){if(live())setNotice(e?.message||'Notification action unavailable.')}finally{setWorking(false)}}
 const selectedRow=rows.find(x=>x.id===selected);
 if(!bridge)return <View style={style.panel}><Text style={style.title}>Notifications</Text><Text style={style.muted}>Notification access is not included in the standard APK. Android restricts notification-listener permissions in internet-sideloaded apps. Use a separately approved notification-enabled distribution after review.</Text></View>;
 return <View style={style.panel}>
  <Text style={style.title}>Notification assistant</Text>
  <Text style={style.muted}>Optional. Android Notification access is a broad OS grant, but AIR limits it to the messaging apps you select. No message bodies are read, saved, or shared with an AI model. All options default off for your account. Android may restrict notification access for sideloaded apps; do not disable security protection.</Text>
  <Text style={style.text}>Android access: {status.granted?(status.connected?'Connected':'Granted · waiting for Android'):'Not granted'}</Text>
  <Btn title="Manage Android Notification access" disabled={working} onPress={()=>run(async()=>{if(status.granted||await agree('Notification access','Android can expose all notifications to AIR. AIR processes only selected app message metadata while signed in and unlocked. Allow this optional access in Android Settings?')){if(live())await bridge.openSettings(account)}})}/>
  <Btn title="Refresh permission status" disabled={working} onPress={refresh}/>
  {apps.map(([pkg,name])=><View key={pkg} style={style.row}><Text style={[style.text,{flex:1}]}>{name}</Text><Switch disabled={working||!status.granted} value={!!status.apps?.[pkg]} onValueChange={v=>run(async()=>{if(v&&!await agree(name,'Allow AIR to notice messages and offer an explicitly reviewed direct Reply where Android supports it?'))return;if(!live())return;await bridge.enableApp(account,pkg,v);clear();await refresh()})}/></View>)}
  <View style={style.row}><Text style={[style.text,{flex:1}]}>Speak generic app-name announcements</Text><Switch disabled={working||!status.granted} value={!!status.spoken} onValueChange={v=>run(async()=>{if(v&&!await agree('Speak notification announcements','AIR will say only which selected app has a message, while wake is already enabled and idle, the phone is unlocked and not in silent or Do Not Disturb mode. Others nearby may hear the app name. Enable?'))return;if(live()){await bridge.enableSpeech(account,v);await refresh()}})}/></View>
  <Text style={style.muted}>No announcement while locked, during a conversation, or when AIR’s wake service is off. Bursts and duplicate notifications are skipped. Reply is only available for a current Android direct-reply action and requires an unlocked on-screen confirmation every time.</Text>
  <Btn title="Find current replyable notifications" disabled={working||!status.granted||!status.connected} onPress={()=>run(async()=>{const found=await bridge.listReplies(account);if(!live())return;setRows(found);setSelected('');setNotice(found.length?'Select the exact conversation below.':'No supported active notification has an unambiguous direct Reply action. Open the messaging app instead.')})}/>
  {rows.map(row=><Pressable key={row.id} accessibilityRole="button" accessibilityState={{selected:selected===row.id}} onPress={()=>setSelected(row.id)} style={[style.panel,{padding:10,borderColor:selected===row.id?'#FF8992':'#35434B'}]}><Text style={style.text}>{row.app} — {row.title}</Text><Text style={style.muted}>{new Date(row.postedAt).toLocaleTimeString()} · Android notification title</Text></Pressable>)}
  <TextInput multiline maxLength={500} style={style.input} value={body} onChangeText={setBody} placeholder="Type the exact reply you want to send" placeholderTextColor="#A8B5BB"/>
  <Btn title="Polish formal greeting" disabled={working||!body.trim()} onPress={()=>setBody(formalNotificationDraft(body))}/>
  <Text style={style.muted}>Edit wording before reviewing; AIR never uploads notification details or draft text. It does not infer recipient or send automatically.</Text>
  <Btn title="Review exact reply" disabled={working||!selectedRow||!body.trim()} onPress={()=>run(async()=>{const sent=await bridge.reviewReply(account,selectedRow.id,body);if(!live())return;clear();setNotice(sent?'Android accepted the reply handoff. Verify delivery in the messaging app.':'No reply sent. Refresh to review another notification.')})}/>
  {!!notice&&<Text style={style.muted}>{notice}</Text>}
 </View>;
}
