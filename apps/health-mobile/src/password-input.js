import React,{useEffect,useState} from 'react';
import {AppState,Pressable,Text,TextInput,View} from 'react-native';
// Per-field ephemeral visibility; no password or visibility state is persisted.
export default function PasswordInput({secureTextEntry=false,visibilityKey,style,...props}){
 const [visibility,setVisibility]=useState({key:visibilityKey,revealed:false});
 const shown=secureTextEntry&&visibility.key===visibilityKey&&visibility.revealed;
 const conceal=()=>setVisibility({key:visibilityKey,revealed:false});
 useEffect(()=>{conceal()},[visibilityKey,secureTextEntry]);
 useEffect(()=>{if(!props.value)conceal()},[props.value]);
 useEffect(()=>{if(!secureTextEntry)return;const sub=AppState.addEventListener('change',s=>{if(s!=='active')conceal()});return()=>sub.remove()},[secureTextEntry]);
 if(!secureTextEntry)return <TextInput {...props} style={style} secureTextEntry={false}/>;
 const field=props.accessibilityLabel||'password';
 const label=(shown?'Hide ':'Show ')+field;
 return <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
  <TextInput {...props} style={[style,{flex:1,minWidth:0}]} secureTextEntry={!shown} autoCorrect={false} spellCheck={false} autoCapitalize="none"/>
  <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:shown,disabled:props.editable===false}} disabled={props.editable===false} onPress={()=>setVisibility({key:visibilityKey,revealed:!shown})} style={{minHeight:44,minWidth:58,paddingHorizontal:8,alignItems:'center',justifyContent:'center'}}>
   <Text style={{color:props.placeholderTextColor||'#718695',fontWeight:'700',fontSize:13}}>{shown?'Hide':'Show'}</Text>
  </Pressable>
 </View>;
}
