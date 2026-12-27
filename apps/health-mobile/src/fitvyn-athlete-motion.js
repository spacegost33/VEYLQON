import React,{useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,AppState,Easing,View} from 'react-native';
import {mineralTheme} from './theme.mjs';
import {athleteRig,athleteMotionMode,athleteSize,celebrationRig as celebrate} from './fitvyn-athlete-model.mjs';

// 3D-perspective, original geometric character with independently articulated shoulders,
// elbows, hips and knees. Native transform animations only: no frame-by-frame JS setState,
// no sensor access, no map changes and no animation work while backgrounded.
const absolute=(left,top,width,height)=>({position:'absolute',left,top,width,height});
const deg=n=>String(n)+'deg';
function shade(hex,amount){
 const match=/^#([0-9a-f]{6})$/i.exec(hex||'');if(!match)return hex;
 const v=parseInt(match[1],16),f=x=>Math.max(0,Math.min(255,Math.round(x+(amount>0?255-x:x)*amount))).toString(16).padStart(2,'0');
 return '#'+f((v>>16)&255)+f((v>>8)&255)+f(v&255);
}
function Capsule({color,width,height,style,lit=true}){
 return <View style={[{width,height,borderRadius:width*.48,backgroundColor:color,borderWidth:Math.max(.5,width*.055),borderColor:shade(color,-.16)},style]}>
  {lit&&<View style={{position:'absolute',top:height*.09,bottom:height*.09,left:width*.10,width:width*.22,borderRadius:width*.12,backgroundColor:shade(color,.28),opacity:.8}}/>}
  <View style={{position:'absolute',top:height*.13,bottom:height*.07,right:width*.07,width:width*.16,borderRadius:width*.09,backgroundColor:shade(color,-.22),opacity:.8}}/>
 </View>
}
// Wrapper's origin is its exact centre. The visible segment starts at that pivot and
// continues downwards; child joints are nested at its distal end, so the lower limb
// follows the upper limb rather than rotating around the wrong centre.
function Joint({x,y,len,width,angle,color,lit=true,children,jointColor}){
 return <Animated.View style={{...absolute(x-width/2,y-len,width,len*2),overflow:'visible',transform:[{rotate:angle}]}}>
  <View style={{...absolute(0,len-width*.28,width,len+width*.34),overflow:'visible'}}>
   <Capsule color={color} width={width} height={len+width*.34} lit={lit}/>
   <View style={{...absolute(width*.09,0,width*.82,width*.82),borderRadius:width*.41,backgroundColor:jointColor||shade(color,-.05),borderWidth:Math.max(.5,width*.05),borderColor:shade(color,-.2)}}/>
   {children}
  </View>
 </Animated.View>
}
function Leg({x,y,d,upper,lower,color,boot,far=false}){
 const thigh=d*.194,shin=d*.183,w=d*(far?.073:.087),lowerW=w*.78;
 return <Joint x={x} y={y} len={thigh} width={w} angle={upper} color={color} lit={!far}>
  <Joint x={w/2} y={thigh+w*.28} len={shin} width={lowerW} angle={lower} color={shade(color,far?-.02:.08)} lit={!far}>
   <View style={{...absolute(-lowerW*.25,shin-lowerW*.10,d*.137,d*.050),backgroundColor:boot,borderTopLeftRadius:lowerW*.42,borderTopRightRadius:lowerW*.7,borderBottomLeftRadius:lowerW*.13,borderBottomRightRadius:lowerW*.18,borderWidth:Math.max(.5,d*.004),borderColor:shade(boot,-.24)}}>
    <View style={{position:'absolute',left:0,right:0,bottom:0,height:d*.014,borderRadius:d*.004,backgroundColor:shade(boot,.38)}}/>
   </View>
  </Joint>
 </Joint>
}
function Arm({x,y,d,upper,lower,shirt,skin,far=false}){
 const shoulder=d*.135,fore=d*.128,w=d*(far?.055:.070),foreW=w*.77;
 return <Joint x={x} y={y} len={shoulder} width={w} angle={upper} color={shirt} lit={!far}>
  <Joint x={w/2} y={shoulder+w*.24} len={fore} width={foreW} angle={lower} color={skin} lit={!far}>
   <View style={{...absolute(-foreW*.13,fore-foreW*.2,foreW*1.25,foreW*1.45),borderRadius:foreW*.56,backgroundColor:skin,borderWidth:Math.max(.5,foreW*.07),borderColor:shade(skin,-.18)}}/>
  </Joint>
 </Joint>
}
export default function FitvynAthleteMotion({sport='Run',active=false,size=112,celebration=false,preview=false,visible=true}){
 const p=mineralTheme(),d=athleteSize(size),[reduced,R]=useState(true),[foreground,F]=useState(AppState.currentState==='active'),phase=useRef(new Animated.Value(0)).current;
 useEffect(()=>{let mounted=true;AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(mounted)R(v)}).catch(()=>{});const rm=AccessibilityInfo.addEventListener('reduceMotionChanged',R),app=AppState.addEventListener('change',s=>F(s==='active'));return()=>{mounted=false;rm.remove();app.remove()}},[]);
 const rig=athleteRig(sport),mode=athleteMotionMode({sport,active,celebration,reduceMotion:reduced,foreground,visible}),isGait=mode==='gait',isCelebrate=mode==='celebration',stillCelebrate=mode==='celebration-static';
 useEffect(()=>{
  phase.stopAnimation();phase.setValue(0);
  if(!isGait&&!isCelebrate)return;
  const step=Animated.timing(phase,{toValue:1,duration:isCelebrate?1020:rig.duration,easing:isCelebrate?Easing.out(Easing.cubic):Easing.linear,useNativeDriver:true,isInteraction:false});
  const anim=isCelebrate?step:Animated.loop(step,{iterations:preview?4:-1,resetBeforeIteration:true});
  anim.start();return()=>{anim.stop();phase.stopAnimation()};
 },[phase,mode,rig?.duration,preview,sport,isGait,isCelebrate]);
 const angle=(gaitKey,celebrateKey,rest,final=rest)=>isGait?phase.interpolate({inputRange:rig.phase,outputRange:rig[gaitKey].map(deg)}):isCelebrate?phase.interpolate({inputRange:celebrate.phase,outputRange:celebrate[celebrateKey].map(deg)}):deg(stillCelebrate?final:rest);
 const bob=isGait?phase.interpolate({inputRange:rig.phase,outputRange:rig.bob.map(v=>v*d)}):isCelebrate?phase.interpolate({inputRange:celebrate.phase,outputRange:celebrate.bob.map(v=>v*d)}):0;
 const lean=isGait?deg(rig.lean):isCelebrate?phase.interpolate({inputRange:celebrate.phase,outputRange:celebrate.lean.map(deg)}):'0deg';
 const x=d*.49,hip=d*.47,shoulder=d*.245,skin=p.bg==='#20251F'?'#D6B693':'#CC9D77',jersey=p.cyan,shadeJ=shade(jersey,-.28),pants=p.text,shadeP=shade(pants,-.25),shoe=p.green;
 const a={
  upper:angle('hip','hip',-3,0),lower:angle('knee','knee',5,4),farUpper:angle('farHip','hip',5,0),farLower:angle('farKnee','knee',6,4),
  arm:angle('shoulder','nearShoulder',-8,-138),elbow:angle('elbow','nearElbow',-8,-5),farArm:angle('farShoulder','farShoulder',5,138),farElbow:angle('farElbow','farElbow',-6,-5)
 };
 return <View pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel={celebration?'Athlete celebrates completing a workout':isGait?String(sport)+' athlete illustration': 'Resting athlete illustration'} style={{width:d,height:d,alignItems:'center',justifyContent:'center',overflow:'hidden'}}>
  <View style={{...absolute(d*.09,d*.09,d*.82,d*.82),backgroundColor:p.selected,borderRadius:d*.25,opacity:.45}}/>
  <Animated.View style={{...absolute(d*.22,d*.875,d*.58,d*.055),borderRadius:d*.12,backgroundColor:p.shadow,opacity:.30,transform:[{scaleX:isGait?phase.interpolate({inputRange:rig.phase,outputRange:rig.bob.map(v=>1+v*3)}):1}]}}/>
  <Animated.View style={{...absolute(0,0,d,d),transform:[{perspective:d*4},{translateY:bob},{rotateY:'-17deg'},{rotateX:'5deg'},{rotateZ:lean},{scale:celebration?.84:1}]}}>
   <Leg x={x-d*.052} y={hip+d*.013} d={d} upper={a.farUpper} lower={a.farLower} color={shadeP} boot={shade(shoe,-.30)} far/>
   <Arm x={x-d*.059} y={shoulder+d*.013} d={d} upper={a.farArm} lower={a.farElbow} shirt={shadeJ} skin={shade(skin,-.22)} far/>
   <View style={{...absolute(x-d*.088,hip-d*.022,d*.195,d*.112),borderRadius:d*.044,backgroundColor:shadeP,borderWidth:Math.max(.5,d*.004),borderColor:shade(pants,-.35)}}/>
   <Leg x={x+d*.058} y={hip} d={d} upper={a.upper} lower={a.lower} color={pants} boot={shoe}/>
   <View style={{...absolute(x-d*.100,shoulder-d*.032,d*.202,hip-shoulder+d*.06),borderRadius:d*.057,backgroundColor:jersey,borderColor:shade(jersey,-.20),borderWidth:Math.max(.5,d*.004),overflow:'hidden'}}>
    <View style={{position:'absolute',top:0,bottom:0,left:0,width:d*.050,backgroundColor:shade(jersey,-.20)}}/>
    <View style={{position:'absolute',top:d*.022,bottom:d*.021,right:d*.025,width:d*.036,borderRadius:d*.018,backgroundColor:shade(jersey,.25),opacity:.85}}/>
    <View style={{position:'absolute',bottom:d*.019,left:d*.025,right:d*.025,height:d*.012,borderRadius:d*.006,backgroundColor:shade(p.cyan,-.32)}}/>
   </View>
   <View style={{...absolute(x-d*.037,shoulder-d*.071,d*.078,d*.072),borderRadius:d*.024,backgroundColor:skin,borderWidth:Math.max(.5,d*.004),borderColor:shade(skin,-.16)}}/>
   <View style={{...absolute(x-d*.060,shoulder-d*.184,d*.141,d*.145),borderRadius:d*.07,backgroundColor:skin,borderColor:shade(skin,-.18),borderWidth:Math.max(.6,d*.004),overflow:'visible'}}>
    <View style={{position:'absolute',top:-d*.005,left:-d*.009,width:d*.133,height:d*.065,borderTopLeftRadius:d*.076,borderTopRightRadius:d*.063,borderBottomLeftRadius:d*.029,borderBottomRightRadius:d*.016,backgroundColor:'#2F3932'}}/>
    <View style={{position:'absolute',top:d*.06,right:-d*.014,width:d*.033,height:d*.033,borderRadius:d*.014,backgroundColor:skin,borderWidth:Math.max(.3,d*.003),borderColor:shade(skin,-.14)}}/>
    <View style={{position:'absolute',top:d*.061,right:d*.018,width:Math.max(1.1,d*.011),height:Math.max(1.1,d*.011),borderRadius:d*.01,backgroundColor:'#34443A'}}/>
    <View style={{position:'absolute',top:d*.043,left:d*.013,bottom:d*.019,width:d*.025,borderRadius:d*.013,backgroundColor:shade(skin,-.12)}}/>
   </View>
   <Arm x={x+d*.070} y={shoulder} d={d} upper={a.arm} lower={a.elbow} shirt={shade(jersey,.13)} skin={skin}/>
  </Animated.View>
 </View>
}
