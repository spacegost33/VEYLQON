import React,{useEffect,useRef,useState} from 'react';
import {View,Image,AccessibilityInfo} from 'react-native';
const frames=[
 require('../../health-mobile/assets/lumen/lumen_00.png'),require('../../health-mobile/assets/lumen/lumen_01.png'),
 require('../../health-mobile/assets/lumen/lumen_02.png'),require('../../health-mobile/assets/lumen/lumen_03.png'),
 require('../../health-mobile/assets/lumen/lumen_04.png'),require('../../health-mobile/assets/lumen/lumen_05.png'),
 require('../../health-mobile/assets/lumen/lumen_06.png'),require('../../health-mobile/assets/lumen/lumen_07.png'),
 require('../../health-mobile/assets/lumen/lumen_08.png')
];
export default function Silk({phase='rest',size=112}){
 const [frame,setFrame]=useState(0),[talk,setTalk]=useState(false),[reduced,setReduced]=useState(false);
 const current=useRef(0);
 useEffect(()=>{let live=true;AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(live)setReduced(v)}).catch(()=>{});const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduced);return()=>{live=false;sub.remove()}},[]);
 useEffect(()=>{const target=phase==='rest'?0:6;if(reduced){current.current=target;setFrame(target);return}if(target===current.current)return;const timer=setInterval(()=>{current.current+=Math.sign(target-current.current);setFrame(current.current);if(current.current===target)clearInterval(timer)},44);return()=>clearInterval(timer)},[phase,reduced]);
 useEffect(()=>{setTalk(false);if(phase!=='speaking'||reduced)return;const timer=setInterval(()=>setTalk(v=>!v),160);return()=>clearInterval(timer)},[phase,reduced]);
 const show=frame!==6?frame:phase==='speaking'&&talk?7:phase==='thinking'?8:6;
 return <View pointerEvents="none" accessible={false} style={{width:size,height:size}}>{frames.map((src,i)=><Image key={i} source={src} fadeDuration={0} resizeMode="contain" style={{position:'absolute',width:size,height:size,opacity:i===show?1:0}}/>)}</View>;
}
