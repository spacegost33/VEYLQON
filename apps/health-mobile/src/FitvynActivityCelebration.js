import React,{useEffect,useRef,useState} from 'react';
import {Animated,AppState,Easing,Modal,Pressable,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {mineralTheme} from './theme.mjs';
import {useReducedMotion} from './micro-motion';
import FitvynAthleteMotion from './fitvyn-athlete-motion';
function formatTime(minutes){const seconds=Math.max(0,Math.round(minutes*60));return `${Math.floor(seconds/60)}m ${String(seconds%60).padStart(2,'0')}s`}
export default function FitvynActivityCelebration({receipt,onClose,onView}){
 const p=mineralTheme(),reduce=useReducedMotion(),[foreground,F]=useState(AppState.currentState==='active'),phase=useRef(new Animated.Value(1)).current;
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>F(s==='active'));return()=>sub.remove()},[]);
 useEffect(()=>{phase.stopAnimation();if(!receipt||reduce||!foreground){phase.setValue(1);return}phase.setValue(0);const a=Animated.timing(phase,{toValue:1,duration:690,easing:Easing.out(Easing.cubic),useNativeDriver:true,isInteraction:false});a.start();return()=>a.stop()},[receipt?.sessionId,receipt?.quote,reduce,foreground,phase]);
 if(!receipt)return null;
 return <Modal visible animationType={reduce?'none':'fade'} transparent onRequestClose={onClose} statusBarTranslucent><View style={{flex:1,backgroundColor:'#0A1714B8',alignItems:'center',justifyContent:'center',padding:22}} accessibilityViewIsModal><Animated.View style={{width:'100%',maxWidth:440,backgroundColor:p.card,borderRadius:29,borderWidth:1,borderColor:p.subtleLine,padding:22,gap:16,alignItems:'center',opacity:phase.interpolate({inputRange:[0,1],outputRange:[.75,1]}),transform:[{scale:phase.interpolate({inputRange:[0,1],outputRange:[.90,1]})},{translateY:phase.interpolate({inputRange:[0,1],outputRange:[18,0]})}]}}>
 <View style={{width:'100%',alignItems:'center',paddingTop:5}}><FitvynAthleteMotion sport={receipt.sport} active={false} size={150} celebration/><Animated.View pointerEvents="none" style={{position:'absolute',right:10,top:0,backgroundColor:p.green,borderRadius:23,width:46,height:46,alignItems:'center',justifyContent:'center',transform:[{scale:phase.interpolate({inputRange:[0,.6,1],outputRange:[.3,1.13,1]})}]}}><Ionicons name="checkmark" size={29} color={p.onAccent}/></Animated.View></View>
 <Text accessibilityRole="header" style={{color:p.text,fontWeight:'900',fontSize:27,textAlign:'center',letterSpacing:-.7}}>Activity saved!</Text><Text style={{color:p.cyan,fontWeight:'800',fontSize:18,lineHeight:25,textAlign:'center'}}>“{receipt.quote}”</Text><Text style={{color:p.muted,fontSize:13,textAlign:'center'}} numberOfLines={2}>{receipt.title}</Text>
 <View style={{flexDirection:'row',width:'100%',gap:9}}>{[[receipt.distanceKm.toFixed(2)+' km','Distance'],[formatTime(receipt.minutes),'Time']].map(([value,label])=><View key={label} style={{flex:1,backgroundColor:p.surface,padding:12,borderRadius:13,alignItems:'center',gap:4}}><Text style={{color:p.text,fontSize:20,fontWeight:'900'}}>{value}</Text><Text style={{color:p.muted,fontSize:12}}>{label}</Text></View>)}</View>
 <Text accessibilityLiveRegion="polite" style={{color:p.muted,fontSize:13,textAlign:'center',lineHeight:18}}>{receipt.synced?'Saved and synced to your Fitvyn account.':'Saved on this device. Sync will finish when the connection is available.'}</Text>
 <Pressable accessibilityRole="button" onPress={onView} style={{backgroundColor:p.cyan,borderRadius:25,minHeight:48,width:'100%',alignItems:'center',justifyContent:'center'}}><Text style={{color:p.onAccent,fontWeight:'900',fontSize:15}}>{receipt.synced?'View my activities':'View sync queue'}</Text></Pressable><Pressable accessibilityRole="button" onPress={onClose} style={{minHeight:44,justifyContent:'center'}}><Text style={{color:p.cyan,fontWeight:'800',fontSize:14}}>Keep moving</Text></Pressable>
 </Animated.View></View></Modal>
}
