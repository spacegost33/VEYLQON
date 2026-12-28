import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,Text,View,SafeAreaView,StatusBar} from 'react-native';
import {loadStartupApp,startupDiagnostic} from './startup-model.mjs';
function startupLog(phase,error){
 // Detailed error stays in device console/logcat. Never upload account/location data.
 console.error('[Fitvyn startup '+phase+']',error?.name||'Error',error?.message||'Unknown startup error');
}
function Status({failed=false,onRetry,code}){
 return <SafeAreaView style={{flex:1,backgroundColor:'#20251F',justifyContent:'center',padding:24}}><StatusBar barStyle="light-content" backgroundColor="#20251F"/><View style={{gap:18,alignItems:'center'}}>
  <Text style={{fontSize:34,fontWeight:'900',color:'#F2F1E8'}}>Fitvyn</Text>
  <Text style={{fontSize:16,color:'#BCC8B8',textAlign:'center'}}>{failed?'Fitvyn could not finish opening. Your saved activity data has not been cleared.':'Starting Fitvyn…'}</Text>
  {failed?<><Text selectable style={{color:'#BCC8B8'}}>Startup diagnostic: {code}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={{minHeight:48,paddingHorizontal:25,justifyContent:'center',backgroundColor:'#AAC8B0',borderRadius:24}}><Text style={{fontWeight:'800',color:'#17231A'}}>Try again</Text></Pressable><Text style={{fontSize:13,color:'#BCC8B8',textAlign:'center'}}>If it continues, close and reopen the app. Keep your app data.</Text></>:<ActivityIndicator color="#AAC8B0"/>}
 </View></SafeAreaView>;
}
class StartupBoundary extends React.Component{
 state={failed:false,code:null};
 static getDerivedStateFromError(error){return {failed:true,code:startupDiagnostic('RENDER',error)}}
 componentDidCatch(error){startupLog('RENDER',error)}
 render(){return this.state.failed?<Status failed code={this.state.code} onRetry={this.props.onRetry}/>:this.props.children}
}
export default function StartupGuard({load}){
 const [attempt,A]=useState(0),[loaded,L]=useState(null);
 const retry=()=>{L(null);A(n=>n+1)};
 useEffect(()=>{
  let mounted=true;
  const timer=setTimeout(()=>{const result=loadStartupApp(load);if(result.error)startupLog('MODULE',result.error);if(mounted)L(result)},40);
  return()=>{mounted=false;clearTimeout(timer)};
 },[attempt,load]);
 if(!loaded)return <Status/>;
 if(!loaded.component)return <Status failed code={startupDiagnostic('MODULE',loaded.error)} onRetry={retry}/>;
 const App=loaded.component;
 return <StartupBoundary key={attempt} onRetry={retry}><App/></StartupBoundary>;
}


// Keep the signed-in navigation and recorder mounted when an individual screen fails.
export class FitvynSectionBoundary extends React.Component{
 state={code:null,revision:0};
 static getDerivedStateFromError(error){return {code:startupDiagnostic('SCREEN',error)}}
 componentDidCatch(error){startupLog('SCREEN',error)}
 retry=()=>this.setState(old=>({code:null,revision:old.revision+1}));
 render(){
  const {code,revision}=this.state;
  if(!code)return <React.Fragment key={revision}>{this.props.children}</React.Fragment>;
  const p=this.props.palette||{card:'#2B322B',text:'#F2F1E8',muted:'#BCC8B8',cyan:'#AAC8B0',onAccent:'#17231A'};
  return <View style={{padding:16,margin:10,backgroundColor:p.card,borderRadius:16,gap:12}}>
   <Text style={{color:p.text,fontSize:18,fontWeight:'800'}}>{this.props.title||'This section'} is temporarily unavailable</Text>
   <Text style={{color:p.muted,lineHeight:20}}>Your saved activities are unchanged. Other areas can still be opened.</Text>
   <Text selectable style={{color:p.muted,fontSize:12}}>Diagnostic: {code}</Text>
   <Pressable onPress={this.retry} accessibilityRole="button" style={{backgroundColor:p.cyan,borderRadius:12,padding:12}}><Text style={{color:p.onAccent,textAlign:'center',fontWeight:'800'}}>Reload section</Text></Pressable>
   {!!this.props.onNavigate&&<View style={{gap:10}}><Pressable onPress={()=>this.props.onNavigate('Track')} accessibilityRole="button"><Text style={{color:p.cyan,fontWeight:'700'}}>Open activity recorder</Text></Pressable><Pressable onPress={()=>this.props.onNavigate('History')} accessibilityRole="button"><Text style={{color:p.cyan,fontWeight:'700'}}>View saved activities</Text></Pressable></View>}
   {!!this.props.onDismiss&&<Pressable onPress={this.props.onDismiss} accessibilityRole="button"><Text style={{color:p.cyan,fontWeight:'700'}}>Continue</Text></Pressable>}
  </View>;
 }
}
