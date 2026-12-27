import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,Text,View,SafeAreaView,StatusBar} from 'react-native';
import {loadStartupApp} from './startup-model.mjs';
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
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true}}
 componentDidCatch(error){startupLog('RENDER',error)}
 render(){return this.state.failed?<Status failed code="RENDER" onRetry={this.props.onRetry}/>:this.props.children}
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
 if(!loaded.component)return <Status failed code="MODULE" onRetry={retry}/>;
 const App=loaded.component;
 return <StartupBoundary key={attempt} onRetry={retry}><App/></StartupBoundary>;
}
