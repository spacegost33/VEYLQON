import {mineralPaint,mineralObject,mineralTheme} from './theme.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Text,TextInput,View} from 'react-native';
export const sanitizeOtp=value=>String(value??'').replace(/\D/g,'').slice(0,6);
export async function otpVerifiedPause(){let reduced=true;try{reduced=await AccessibilityInfo.isReduceMotionEnabled()}catch{}if(!reduced)await new Promise(resolve=>setTimeout(resolve,340));}
export default function OtpFusion({value,onChangeText,label,accessibilityLabel,status='idle',disabled=false}){
 const [focused,focus]=useState(false),[cursor,select]=useState(0);
 const merge=useRef(new Animated.Value(0)).current;
 useEffect(()=>{let live=true;AccessibilityInfo.isReduceMotionEnabled().then(reduced=>{if(!live)return;if(reduced)merge.setValue(status==='verified'?1:0);else Animated.timing(merge,{toValue:status==='verified'?1:0,duration:300,useNativeDriver:true}).start()}).catch(()=>{if(live)merge.setValue(status==='verified'?1:0)});return()=>{live=false;merge.stopAnimation()};},[status,merge]);
 const p=mineralTheme(),verified=status==='verified',pending=status==='pending',error=status==='error';
 return <View style={{marginVertical:15,gap:8}}>
 <View style={{position:'relative',height:57}}>
 <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{height:'100%',flexDirection:'row'}}>
 {Array.from({length:6},(_,i)=><Animated.View key={i} style={{flex:1,marginHorizontal:3,height:57,alignItems:'center',justifyContent:'center',borderRadius:verified?3:13,backgroundColor:verified?p.selected:pending?p.surface:p.card,borderWidth:focused&&cursor===i&&!disabled?2:1,borderTopColor:mineralPaint("#D2DEE0","border"),borderColor:error?mineralPaint("#C89492","border"):pending||verified||focused&&cursor===i?mineralPaint("#8FCAC4","border"):mineralPaint("#74858A","border"),transform:[{translateX:merge.interpolate({inputRange:[0,1],outputRange:[0,(2.5-i)*1.2]})}]}}><Text style={{color:p.text,fontWeight:'700',fontSize:23}}>{verified?'':value[i]??'·'}</Text></Animated.View>)}
 </View>
 {!verified&&<TextInput style={{position:'absolute',top:0,left:0,right:0,bottom:0,opacity:.02,fontSize:16}} accessibilityLabel={accessibilityLabel||label||'Six-digit verification code'} accessibilityState={{disabled:!!disabled||pending}} editable={!disabled&&!pending} autoComplete="sms-otp" textContentType="oneTimeCode" keyboardType="number-pad" maxLength={12} value={value} onChangeText={v=>onChangeText(sanitizeOtp(v))} onFocus={()=>focus(true)} onBlur={()=>focus(false)} onSelectionChange={e=>select(Math.min(5,e.nativeEvent.selection.start))}/>}
 {verified&&<Animated.View accessible={false} pointerEvents="none" style={{position:'absolute',top:0,left:3,right:3,bottom:0,alignItems:'center',justifyContent:'center',opacity:merge}}><Text style={{color:p.green,fontWeight:'800',fontSize:17}}>✓  Verified</Text></Animated.View>}
 </View>
 {(pending||error||verified)&&<Text accessibilityLiveRegion="polite" style={{color:error?p.errorText:p.green,fontSize:13}}>{pending?'Checking code…':error?'Not verified. Check the message below.':'Code verified successfully.'}</Text>}
 </View>;
}
