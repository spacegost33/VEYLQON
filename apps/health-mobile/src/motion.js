import {progressFraction} from './micro-model.mjs';
import React,{useRef,useEffect,useState} from 'react';
import {View,Animated,Text,TextInput,Pressable,AccessibilityInfo} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
const aqua='#00F5FF',lime='#ADFF00';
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
const tabs=[['Home','Home','home-outline'],['Maps','Maps','map-outline'],['Track','Record','radio-button-on-outline'],['Groups','Groups','people-outline'],['Profile','Profile','person-outline']];
export function Dock({tab,go}){
 const [width,W]=useState(0);
 const index=tabs.findIndex(([k])=>k===tab);
 const x=spring((Math.max(0,index)+.5)*width/5-20);
 return <View onLayout={e=>W(e.nativeEvent.layout.width)} style={{marginHorizontal:9,marginVertical:6,flexDirection:'row',backgroundColor:'#0B2025',borderRadius:32,borderWidth:1,borderColor:'#487881',borderTopColor:'#91C7CC',borderBottomColor:aqua,shadowColor:aqua,shadowOpacity:.32,shadowRadius:12,elevation:8}}>
 {tabs.map(([k,label,icon],i)=><Pressable key={k} accessibilityRole="tab" accessibilityState={{selected:i===index}} onPress={()=>go(k)} style={({pressed})=>({flex:1,height:64,justifyContent:'center',alignItems:'center',gap:3,borderRadius:29,backgroundColor:i===index?'#183D36':'transparent',transform:[{scale:pressed?.88:1}]})}>
 <Ionicons name={icon} size={i===2?28:23} color={i===index?lime:i===2?aqua:'white'}/><Text style={{fontSize:11,color:i===index?lime:'white'}}>{label}</Text></Pressable>)}
 {width>0&&index>=0&&<Animated.View pointerEvents="none" style={{position:'absolute',bottom:0,width:40,height:3,borderRadius:6,backgroundColor:aqua,shadowColor:aqua,elevation:9,transform:[{translateX:x}]}}><View style={{backgroundColor:'#00FFFF25',height:10,top:-6,borderRadius:10}}/></Animated.View>}
 </View>
}
export function Fusion({value,onChangeText,label,accessibilityLabel}){
 const gap=spring(value.length===6?0:3);
 return <View style={{marginVertical:15}}>
 <View pointerEvents="none" accessible={false} style={{flexDirection:'row'}}>
 {Array.from({length:6},(_,i)=><Animated.View key={i} style={{flex:1,marginHorizontal:3,transform:[{translateX:gap.interpolate({inputRange:[0,3],outputRange:[(2.5-i)*6,0]})}],backgroundColor:'#072024',borderRadius:value.length===6?4:15,height:54,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:value.length===6?lime:i===value.length?aqua:'#275053'}}><Text style={{color:'white',fontWeight:'800',fontSize:24}}>{value[i]}</Text></Animated.View>)}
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
 return <View accessibilityRole="progressbar" accessibilityValue={{min:0,max:100,now:Math.round(fraction*100)}} onLayout={e=>W(e.nativeEvent.layout.width)} style={{height:12,backgroundColor:'#123035',borderColor:'#37626A',borderWidth:1,borderRadius:12,overflow:'hidden'}}><Animated.View style={{position:'absolute',width,height:10,borderRadius:12,backgroundColor:lime,transform:[{translateX:v.interpolate({inputRange:[0,1],outputRange:[-width,0]})}]}}><View style={{height:3,marginHorizontal:4,backgroundColor:'#B5FFFF',borderRadius:4}}/></Animated.View></View>
}
export function LiquidTab({selected,children,onPress}){
 const scale=spring(selected?1:.96);
 return <Animated.View style={{transform:[{scale}]}}><Pressable accessibilityRole="tab" accessibilityState={{selected}} onPress={onPress} style={{paddingVertical:10,paddingHorizontal:13,borderRadius:24,borderWidth:1,backgroundColor:selected?'#244635':'#0C2025',borderColor:selected?lime:'#3C6066',borderTopColor:selected?'#E0FFAA':'#75A6AB',shadowColor:selected?lime:aqua,elevation:selected?6:2}}>{children}{selected&&<View style={{height:2,borderRadius:3,backgroundColor:aqua,marginTop:5}}/>}</Pressable></Animated.View>
}
