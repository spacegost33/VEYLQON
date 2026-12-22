import {mineralPaint,mineralObject,mineralTheme} from './theme.mjs';
import {progressFraction} from './micro-model.mjs';
import React,{useRef,useEffect,useState} from 'react';
import {View,Animated,Text,TextInput,Pressable,AccessibilityInfo} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
const aqua=()=>mineralPaint("#00F5FF","accent"),lime=()=>mineralPaint("#ADFF00","success");
function spring(value){
 const n=useRef(new Animated.Value(value)).current;
 useEffect(()=>{
  let alive=true;
  AccessibilityInfo.isReduceMotionEnabled().then(reduce=>{
   if(!alive)return;
   if(reduce)n.setValue(value);
   else Animated.spring(n,{toValue:value,damping:16,stiffness:195,useNativeDriver:true}).start();
  });
  return ()=>{alive=false;n.stopAnimation()};
 },[value]);
 return n;
}
const tabs=[['Home','Home','home-outline'],['Maps','Map','map-outline'],['Track','Record','radio-button-on-outline'],['Groups','Social','people-outline'],['Profile','Profile','person-outline']];
export function Dock({tab,go}){
 const p=mineralTheme();
 return <View style={{flexDirection:'row',backgroundColor:p.nav,borderTopWidth:1,borderColor:p.subtleLine,paddingHorizontal:5,paddingVertical:5}}>
 {tabs.map(([k,label,icon])=><Pressable key={k} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected:k===tab}} onPress={()=>go(k)} style={({pressed})=>({flex:1,minHeight:58,justifyContent:'center',alignItems:'center',gap:3,borderRadius:13,backgroundColor:k===tab||pressed?p.selected:'transparent',opacity:pressed?.78:1})}><Ionicons name={icon} size={k==='Track'?26:22} color={k===tab||k==='Track'?p.cyan:p.text}/><Text style={{fontSize:11,fontWeight:k===tab?'800':'500',color:k===tab?p.cyan:p.text}}>{label}</Text></Pressable>)}
 </View>
}
export function Fusion({value,onChangeText,label,accessibilityLabel}){
 const gap=spring(value.length===6?0:3);
 return <View style={{marginVertical:15}}>
 <View pointerEvents="none" accessible={false} style={{flexDirection:'row'}}>
 {Array.from({length:6},(_,i)=><Animated.View key={i} style={{flex:1,marginHorizontal:3,transform:[{translateX:gap.interpolate({inputRange:[0,3],outputRange:[(2.5-i)*6,0]})}],backgroundColor:mineralPaint("#072024","background"),borderRadius:value.length===6?4:15,height:54,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:value.length===6?lime():i===value.length?aqua():mineralPaint("#275053","border")}}><Text style={{color:mineralPaint("#FFFFFF","color"),fontWeight:'800',fontSize:24}}>{value[i]}</Text></Animated.View>)}
 </View>
 <TextInput style={{position:'absolute',inset:0,opacity:.02}} accessibilityLabel={label||accessibilityLabel} caretHidden autoComplete="one-time-code" keyboardType="number-pad" maxLength={6} value={value} onChangeText={onChangeText}/>
 </View>
}
export function Bubble({children,...props}){
 const [held,H]=useState(false);
 const scale=spring(held?.94:1);
 return <Animated.View style={{transform:[{scale}]}}><Pressable {...props} onPressIn={()=>H(true)} onPressOut={()=>H(false)}>{children}</Pressable></Animated.View>
}

export function LiquidProgress({value,target=100}){
 const fraction=progressFraction(value,target),v=spring(fraction),[width,W]=useState(0);
 return <View accessibilityRole="progressbar" accessibilityValue={{min:0,max:100,now:Math.round(fraction*100)}} onLayout={e=>W(e.nativeEvent.layout.width)} style={{height:12,backgroundColor:mineralPaint("#123035","background"),borderColor:mineralPaint("#37626A","border"),borderWidth:1,borderRadius:12,overflow:'hidden'}}><Animated.View style={{position:'absolute',width,height:10,borderRadius:12,backgroundColor:lime(),transform:[{translateX:v.interpolate({inputRange:[0,1],outputRange:[-width,0]})}]}}><View style={{height:3,marginHorizontal:4,backgroundColor:mineralPaint("#B5FFFF","background"),borderRadius:4}}/></Animated.View></View>
}
export function LiquidTab({selected,children,onPress}){
 const scale=spring(selected?1:.96);
 return <Animated.View style={{transform:[{scale}]}}><Pressable accessibilityRole="tab" accessibilityState={{selected}} onPress={onPress} style={{paddingVertical:10,paddingHorizontal:13,borderRadius:24,borderWidth:1,backgroundColor:selected?mineralPaint("#244635","background"):mineralPaint("#0C2025","background"),borderColor:selected?lime():mineralPaint("#3C6066","border"),borderTopColor:selected?mineralPaint("#E0FFAA","border"):mineralPaint("#75A6AB","border"),shadowColor:selected?lime():aqua(),elevation:selected?6:2}}>{children}{selected&&<View style={{height:2,borderRadius:3,backgroundColor:aqua(),marginTop:5}}/>}</Pressable></Animated.View>
}
