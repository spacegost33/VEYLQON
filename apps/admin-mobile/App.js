import React,{useCallback,useRef,useState} from 'react';
import {ActivityIndicator,BackHandler,Pressable,StyleSheet,Text,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {WebView} from 'react-native-webview';
import {ADMIN_ENTRY,SKILQON_ADMIN_ENTRY,isAdminNavigationAllowed} from './src/security.mjs';

const SOURCES=Object.freeze({fitvyn:{uri:ADMIN_ENTRY},skilqon:{uri:SKILQON_ADMIN_ENTRY}});
function AdminBrowser(){
 const web=useRef(null),canBack=useRef(false),started=useRef(false);
 const [failed,setFailed]=useState(false),[generation,restart]=useState(0);
 const [loading,setLoading]=useState(true);
 const [product,setProduct]=useState("fitvyn");
 const fail=useCallback(()=>{
   // Unmount rather than show an error page supplied by a wrong origin.
   web.current?.stopLoading();setLoading(false);setFailed(true);canBack.current=false;
 },[]);
 React.useEffect(()=>{
   const s=BackHandler.addEventListener('hardwareBackPress',()=>{
    if(canBack.current&&web.current&&!failed){web.current.goBack();return true}
    return false;
   });
   return ()=>s.remove();
 },[failed]);
 function retry(){setFailed(false);setLoading(true);canBack.current=false;started.current=false;restart(n=>n+1)}
 function initialBlank(url){return url==='about:blank'&&!started.current}
 return <SafeAreaView style={styles.root}>
   <View style={{flexDirection:"row",justifyContent:"space-evenly",padding:8}}>{["fitvyn","skilqon"].map(p=><Pressable accessibilityRole="button" key={p} onPress={()=>{if(p!==product){setProduct(p);retry()}}}><Text style={{color:product===p?"#D9F58C":"#F9FAF5",fontWeight:"700",padding:8}}>{p==="fitvyn"?"Fitvyn":"MentorSlate"}</Text></Pressable>)}</View>
   {failed?<View style={styles.notice}>
     <Text accessibilityRole="header" style={styles.title}>VEYLQON Admin</Text>
     <Text style={styles.body}>The secure admin console could not load. Check your connection and try again.</Text>
     <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}><Text style={styles.retryLabel}>Try again</Text></Pressable>
   </View>:<>
    <WebView
      key={generation}
      ref={web}
      source={SOURCES[product]}
      // "*" deliberately prevents WebView's own origin handling from launching
      // unlisted links in external apps. Every navigation is instead denied
      // by the explicit exact HTTPS allowlist.
      originWhitelist={['*']}
      onShouldStartLoadWithRequest={request=>isAdminNavigationAllowed(request.url)}
      onNavigationStateChange={state=>{
        if(initialBlank(state.url))return;
        if(!isAdminNavigationAllowed(state.url)){fail();return}
        canBack.current=!!state.canGoBack;
      }}
      onLoadStart={event=>{const url=event.nativeEvent.url;if(initialBlank(url))return;if(!isAdminNavigationAllowed(url))fail();else{started.current=true;setLoading(true)}}}
      onLoadEnd={event=>{const url=event.nativeEvent.url;if(initialBlank(url))return;if(!isAdminNavigationAllowed(url))fail();else setLoading(false)}}
      onError={fail}
      onRenderProcessGone={fail}
      onHttpError={event=>{const e=event.nativeEvent;if(isAdminNavigationAllowed(e.url)&&e.statusCode>=400)fail()}}
      javaScriptEnabled={true}
      javaScriptCanOpenWindowsAutomatically={false}
      setSupportMultipleWindows={false}
      onOpenWindow={()=>{}}
      mixedContentMode="never"
      allowFileAccess={false}
      allowFileAccessFromFileURLs={false}
      allowUniversalAccessFromFileURLs={false}
      geolocationEnabled={false}
      mediaPlaybackRequiresUserAction={true}
      cacheEnabled={false}
      cacheMode="LOAD_NO_CACHE"
      incognito={true}
      sharedCookiesEnabled={false}
      thirdPartyCookiesEnabled={false}
      domStorageEnabled={true}
      saveFormDataDisabled={true}
      webviewDebuggingEnabled={false}
      style={styles.web}
    />
    {loading&&<View pointerEvents="none" style={styles.loading}><ActivityIndicator accessibilityLabel="Loading admin console" size="small" color="#FFFFFF"/></View>}
   </>}
 </SafeAreaView>
}
export default function App(){return <SafeAreaProvider><AdminBrowser/></SafeAreaProvider>}
const styles=StyleSheet.create({
 root:{flex:1,backgroundColor:'#202820'},
 web:{flex:1,backgroundColor:'#F9FAF5'},
 loading:{position:'absolute',top:12,right:16,backgroundColor:'#202820',borderRadius:24,padding:10},
 notice:{flex:1,padding:24,alignItems:'center',justifyContent:'center',gap:20},
 title:{fontSize:22,fontWeight:'700',color:'#F9FAF5',textAlign:'center'},
 body:{fontSize:16,color:'#E2E3DE',textAlign:'center'},
 retry:{backgroundColor:'#AACBB5',borderRadius:12,paddingVertical:14,paddingHorizontal:25},
 retryLabel:{fontWeight:'700',color:'#202820'}
});
