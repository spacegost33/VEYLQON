import React,{useState} from 'react';
import {Text,View,Pressable} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {mineralTheme} from './theme.mjs';
import {recentTraining} from './mineral-model.mjs';
import {questSummary} from './fitness-model';
import {chromeCard} from './chrome';
function Duration({minutes}){const n=Math.round(minutes);return n>=60?Math.floor(n/60)+'h '+n%60+'m':n+'m'}
function Metric({icon,label,value,p}){return <View style={[chromeCard(),{flex:1,minWidth:0,minHeight:100,padding:11,gap:6}]}><Ionicons name={icon} color={p.cyan} size={20}/><Text style={{color:p.muted,fontSize:12}}>{label}</Text><Text adjustsFontSizeToFit numberOfLines={1} style={{fontWeight:'800',fontSize:21,color:p.text}}>{value}</Text></View>}
function Trend({days,p}){
 const [width,W]=useState(0),height=83,max=Math.max(1,...days.map(d=>d.km)),scale=(width-24)/Math.max(1,days.length-1);
 const point=(d,i)=>({x:12+i*scale,y:height-8-d.km/max*(height-18)});
 return <View style={{gap:7}} accessible accessibilityLabel={'Daily distances for the last seven days: '+days.map(d=>d.date+', '+d.km.toFixed(1)+' kilometres').join('; ')}>
  <View onLayout={e=>W(e.nativeEvent.layout.width)} style={{height,position:'relative'}}>
  {[0,.25,.5,.75,1].map(n=><View key={n} style={{position:'absolute',left:0,right:0,top:n*(height-1),borderTopWidth:1,borderColor:p.subtleLine}}/>)}
  {width>24&&days.slice(1).map((d,i)=>{const a=point(days[i],i),b=point(d,i+1),dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);return <View key={d.date} style={{position:'absolute',left:(a.x+b.x-len)/2,top:(a.y+b.y-2)/2,width:len,height:2,backgroundColor:p.cyan,borderRadius:2,transform:[{rotate:Math.atan2(dy,dx)+'rad'}]}}/>})}
  {width>24&&days.map((d,i)=>{const a=point(d,i);return <View key={d.date} style={{position:'absolute',left:a.x-4,top:a.y-4,width:8,height:8,borderRadius:4,borderColor:p.cyan,borderWidth:2,backgroundColor:p.card}}/>})}
  </View><View style={{flexDirection:'row',justifyContent:'space-between',paddingHorizontal:8}}>{days.map(d=><Text key={d.date} style={{color:p.muted,fontSize:12}}>{d.label}</Text>)}</View>
 </View>
}
function Shortcut({title,subtitle,icon,onPress,p}){return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({pressed})=>[chromeCard(),{minHeight:66,padding:12,flexDirection:'row',alignItems:'center',gap:10,backgroundColor:pressed?p.selected:p.card}]}><View style={{width:38,height:38,borderRadius:19,backgroundColor:p.selected,alignItems:'center',justifyContent:'center'}}><Ionicons name={icon} color={p.cyan} size={22}/></View><View style={{flex:1,minWidth:0}}><Text style={{fontSize:15,fontWeight:'800',color:p.text}}>{title}</Text><Text style={{fontSize:12,lineHeight:18,color:p.muted}}>{subtitle}</Text></View><Ionicons name="chevron-forward" color={p.muted} size={19}/></Pressable>}
export default function MineralToday({activities,today,quests,logs,workouts,record,train,coach,history}){
 const p=mineralTheme(),data=recentTraining(activities,today),q=quests.find(x=>!questSummary(x,logs,today,activities,workouts).rest);
 const progress=q?questSummary(q,logs,today,activities,workouts):null;
 return <View style={{paddingHorizontal:15,paddingTop:5,gap:14}}>
  <View style={{gap:4}}><Text style={{fontSize:29,fontWeight:'800',letterSpacing:-.8,color:p.text}}>Move with purpose.</Text><Text style={{fontSize:14,lineHeight:20,color:p.muted}}>Train, progress and feel stronger, day by day.</Text></View>
  <Text style={{fontSize:17,fontWeight:'800',color:p.text}}>Last 7 days · Training overview</Text>
  <View style={{flexDirection:'row',gap:7}}><Metric icon="navigate-outline" label="Distance" value={data.distance.toFixed(1)+' km'} p={p}/><Metric icon="time-outline" label="Time" value={<Duration minutes={data.minutes}/>} p={p}/><Metric icon="layers-outline" label="Activities" value={data.count} p={p}/></View>
  <Pressable accessibilityRole="button" accessibilityLabel="Open activity history" onPress={history} style={({pressed})=>[chromeCard(),{padding:13,gap:8,backgroundColor:pressed?p.selected:p.card}]}><View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Text style={{color:p.text,fontWeight:'800',fontSize:15}}>Distance trend</Text><Text style={{color:p.muted,fontSize:12}}>Last 7 days ›</Text></View><Trend days={data.days} p={p}/>{data.count===0&&<Text style={{fontSize:12,color:p.muted}}>Your saved activities will appear here.</Text>}</Pressable>
  <Pressable accessibilityRole="button" onPress={record} style={({pressed})=>({backgroundColor:pressed?p.green:p.cyan,minHeight:52,borderRadius:16,paddingHorizontal:16,flexDirection:'row',alignItems:'center',gap:11})}><Ionicons name="walk-outline" color={p.onAccent} size={23}/><Text style={{flex:1,fontWeight:'800',fontSize:16,color:p.onAccent}}>Record activity</Text><Ionicons name="chevron-forward" color={p.onAccent} size={20}/></Pressable>
  <Shortcut title={q?q.title||q.exercise:'Training & daily quests'} subtitle={progress?progress.actual+' / '+progress.target+' '+progress.unit+' today':'Plan workouts and manage your goals.'} icon="fitness-outline" onPress={train} p={p}/>
  <Shortcut title="AIR Coach" subtitle="Training guidance, workouts and recovery." icon="sparkles-outline" onPress={coach} p={p}/>
 </View>
}
