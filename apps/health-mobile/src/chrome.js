import {mineralPaint,mineralObject,mineralTheme} from './theme.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Easing,Text,View,useWindowDimensions} from 'react-native';
import {counterParts,counterText} from './chrome-model.mjs';
export const chrome=mineralObject(()=>{const p=mineralTheme();return {black:p.bg,panel:p.card,edge:p.subtleLine,light:p.card,cyan:p.cyan,lime:p.green,muted:p.muted}});
export const chromeCard=mineralObject(()=>{const p=mineralTheme();return {backgroundColor:p.card,borderRadius:17,borderWidth:1,borderColor:p.subtleLine,shadowColor:p.shadow,shadowOpacity:.08,shadowRadius:5,shadowOffset:{width:0,height:2},elevation:1}});
const watchers=new Set();
export function notifyChromeScroll(){for(const f of watchers)f();}
export function Counter({value,style}){
 const text=String(value??''),parts=counterParts(text),[shown,S]=useState(text),[reduce,R]=useState(true),ref=useRef(null),visible=useRef(false),anim=useRef(new Animated.Value(0)).current,measuring=useRef(false),checkRef=useRef(null),{height}=useWindowDimensions();
 useEffect(()=>{let alive=true;AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(alive)R(v)}).catch(()=>{});const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',R);return()=>{alive=false;sub.remove()}},[]);
 useEffect(()=>{if(!parts||reduce){S(text);return}let alive=true;visible.current=false;const listener=anim.addListener(({value:v})=>{if(alive)S(counterText(parts,v))});
 const check=()=>{if(!alive||measuring.current)return;measuring.current=true;ref.current?.measureInWindow((x,y,w,h)=>{measuring.current=false;if(!alive)return;const inView=w>0&&h>0&&y+h>12&&y<height-72;if(inView&&!visible.current){visible.current=true;anim.stopAnimation();anim.setValue(0);S(counterText(parts,0));Animated.timing(anim,{toValue:1,duration:680,easing:Easing.out(Easing.cubic),useNativeDriver:false}).start(({finished})=>{if(alive&&finished)S(text)});}else if(!inView&&visible.current){visible.current=false;anim.stopAnimation();S(text)}});if(!ref.current)measuring.current=false};
 checkRef.current=check;watchers.add(check);const frame=requestAnimationFrame(check);return()=>{alive=false;watchers.delete(check);checkRef.current=null;cancelAnimationFrame(frame);anim.stopAnimation();anim.removeListener(listener);measuring.current=false};
 },[text,reduce,height,anim]);
 return <View ref={ref} onLayout={()=>checkRef.current?.()} collapsable={false} accessible accessibilityLabel={text}><Text accessible={false} style={style}>{shown}</Text></View>;
}
