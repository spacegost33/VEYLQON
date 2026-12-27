import React,{useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,AppState,Easing,View,Text} from 'react-native';
import {mineralTheme} from './theme.mjs';
import {rhythmGeometry,shouldAnimateRhythm} from './fitvyn-living-motion.mjs';

// Native-driver, bounded animations only. No GPU-intensive WebView, new dependency,
// idle background loop, motion sensor access, or impact on the GPS recording service.
function useMotionAllowed(visible=true){
 const [reduce,setReduce]=useState(true),[active,setActive]=useState(AppState.currentState==='active');
 useEffect(()=>{let current=true;AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(current)setReduce(v)}).catch(()=>{});const rm=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduce),as=AppState.addEventListener('change',s=>setActive(s==='active'));return()=>{current=false;rm.remove();as.remove()}},[]);
 return shouldAnimateRhythm({reduceMotion:reduce,appActive:active,visible});
}
export function DataReveal({changeKey,children,style,visible=true}){
 const allowed=useMotionAllowed(visible),t=useRef(new Animated.Value(1)).current;
 useEffect(()=>{t.stopAnimation();if(!allowed){t.setValue(1);return}t.setValue(0);const a=Animated.timing(t,{toValue:1,duration:390,easing:Easing.out(Easing.cubic),useNativeDriver:true,isInteraction:false});a.start();return()=>a.stop()},[changeKey,allowed,t]);
 return <Animated.View style={[style,{opacity:t.interpolate({inputRange:[0,1],outputRange:[.63,1]}),transform:[{translateY:t.interpolate({inputRange:[0,1],outputRange:[6,0]})}]}]}>{children}</Animated.View>
}
export function LivingRhythm({days,size=112,visible=true}){
 const p=mineralTheme(),g=rhythmGeometry(days,size),allowed=useMotionAllowed(visible),motion=useRef(new Animated.Value(1)).current,signature=g.marks.map(x=>x.active?'1':'0').join('');
 useEffect(()=>{motion.stopAnimation();if(!allowed){motion.setValue(1);return}motion.setValue(0);const a=Animated.timing(motion,{toValue:1,duration:780,easing:Easing.out(Easing.cubic),useNativeDriver:true,isInteraction:false});a.start();return()=>a.stop()},[allowed,motion,signature]);
 const d=g.size,inner=d*.68,border=d*.075,dot=d*.12;
 return <View accessible accessibilityLabel={`${g.activeCount} active days out of seven this week`} accessibilityRole="image" style={{width:d,height:d*.88,alignItems:'center',justifyContent:'center'}}>
  <Animated.View pointerEvents="none" style={{width:d,height:d,position:'absolute',alignItems:'center',justifyContent:'center',opacity:motion.interpolate({inputRange:[0,1],outputRange:[.68,1]}),transform:[{perspective:480},{rotateX:motion.interpolate({inputRange:[0,1],outputRange:['56deg','38deg']})},{rotateZ:motion.interpolate({inputRange:[0,1],outputRange:['-12deg','0deg']})},{scale:motion.interpolate({inputRange:[0,1],outputRange:[.92,1]})}]}}>
   {/* Layered rings are true native perspective transforms, not a static photo. */}
   {[5,4,3,2,1,0].map((layer)=><View key={layer} style={{position:'absolute',width:inner+border*2,height:inner+border*2,borderRadius:(inner+border*2)/2,borderWidth:border,borderColor:layer===0?p.subtleLine:p.track,backgroundColor:layer===0?p.surface:'transparent',transform:[{translateY:layer*1.6}],opacity:layer===0?1:.72}}/>)}
   {g.marks.map((m,i)=><View key={i} style={{position:'absolute',left:m.x-dot/2,top:m.y-dot/2,width:dot,height:dot,borderRadius:dot/2,backgroundColor:m.active?p.cyan:p.bg,borderColor:m.active?p.green:p.subtleLine,borderWidth:1.5,shadowColor:p.cyan,shadowOpacity:m.active?.35:0,shadowRadius:4,elevation:m.active?4:0}}/>)}
   <View style={{position:'absolute',width:d*.38,height:d*.38,borderRadius:d*.19,backgroundColor:p.selected,borderWidth:1,borderColor:p.subtleLine}}/>
  </Animated.View>
  <View pointerEvents="none" style={{width:d*.52,alignItems:'center',justifyContent:'center',marginTop:-3}}><Text style={{fontSize:d*.20,fontWeight:'900',letterSpacing:-1,color:p.text}}>{g.activeCount}<Text style={{fontSize:d*.10,letterSpacing:0,color:p.muted}}> / 7</Text></Text><Text style={{fontSize:10,color:p.muted,fontWeight:'700'}}>active days</Text></View>
 </View>
}
