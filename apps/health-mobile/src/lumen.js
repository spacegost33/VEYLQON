import React,{useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Image,View,Pressable,PanResponder,useWindowDimensions} from 'react-native';
import {lumenFrame,lumenTarget} from './lumen-state.mjs';
const frames=[
 require('../assets/lumen/lumen_00.png'),require('../assets/lumen/lumen_01.png'),
 require('../assets/lumen/lumen_02.png'),require('../assets/lumen/lumen_03.png'),
 require('../assets/lumen/lumen_04.png'),require('../assets/lumen/lumen_05.png'),
 require('../assets/lumen/lumen_06.png'),require('../assets/lumen/lumen_07.png'),
 require('../assets/lumen/lumen_08.png')
];
// Pre-mounted transparent layers: no decode or network request during wake.
// A short transition, then no timer at rest. Respect reduce-motion settings.
export default function Lumen({phase='rest',size=64,wakeKey=0}){
 const [reduced,setReduced]=useState(false),[frame,setFrame]=useState(()=>wakeKey>0?0:lumenTarget(phase)),[talk,setTalk]=useState(false);
 const current=useRef(frame), lastWake=useRef(wakeKey);
 useEffect(()=>{if(wakeKey>0&&wakeKey!==lastWake.current){current.current=0;setFrame(0)}lastWake.current=wakeKey},[wakeKey]);
 useEffect(()=>{let live=true;AccessibilityInfo.isReduceMotionEnabled().then(x=>{if(live)setReduced(x)}).catch(()=>{});
 const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduced);return()=>{live=false;sub.remove()}},[]);
 useEffect(()=>{
   const target=lumenTarget(phase);
   if(reduced){current.current=target;setFrame(target);return}
   if(current.current===target)return;
   const tick=setInterval(()=>{current.current+=Math.sign(target-current.current);setFrame(current.current);if(current.current===target)clearInterval(tick)},44);
   return()=>clearInterval(tick);
 },[phase,reduced,wakeKey]);
 useEffect(()=>{setTalk(false);if(phase!=='speaking'||reduced)return;const timer=setInterval(()=>setTalk(v=>!v),160);return()=>clearInterval(timer)},[phase,reduced,wakeKey]);
 const index=lumenFrame(frame,phase,talk);
 return <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{width:size,height:size}}>
 {frames.map((source,i)=><Image key={i} source={source} fadeDuration={0} resizeMode="contain" style={{position:'absolute',width:size,height:size,opacity:i===index?1:0}}/>)}
 </View>
}

// Resting companion stays visible even when no AIR conversation is mounted.
// It is movable without a microphone grant; tapping only opens AIR.
export function RestingLumen({onOpen}){
 const {width,height}=useWindowDimensions();
 const [position,setPosition]=useState(null);
 const initial={right:Math.max(4,(width-78)/2),top:44};
 const pos=position||initial;const start=useRef(pos),latest=useRef(pos);latest.current=pos;
 const bounds=useRef({width,height});bounds.current={width,height};
 const move=useRef(PanResponder.create({
  onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dx)+Math.abs(g.dy)>8,
  onPanResponderGrant:()=>{start.current=latest.current},
  onPanResponderMove:(_,g)=>{const {width:w,height:h}=bounds.current;setPosition({
    right:Math.min(Math.max(4,start.current.right-g.dx),Math.max(4,w-82)),
    top:Math.min(Math.max(30,start.current.top+g.dy),Math.max(30,h-164))
  })},
  onPanResponderTerminationRequest:()=>true
 })).current;
 return <View {...move.panHandlers} style={{position:'absolute',right:Math.min(pos.right,Math.max(4,width-82)),top:Math.min(pos.top,Math.max(30,height-164)),zIndex:90,elevation:8}}>
  <Pressable accessibilityRole="button" accessibilityLabel="Open AIR" onPress={onOpen} style={{width:78,height:78,alignItems:'center',justifyContent:'center'}}>
   <Lumen size={78}/>
  </Pressable>
 </View>
}
