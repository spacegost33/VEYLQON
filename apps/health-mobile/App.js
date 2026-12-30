import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Alert,AppState,Appearance,BackHandler,Linking,PermissionsAndroid,Platform,Share,StatusBar,Text,Pressable,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {WebView} from 'react-native-webview';
import {activateKeepAwakeAsync,deactivateKeepAwake} from 'expo-keep-awake';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import {profileQr,scanProfileJpeg,decodeQrPhotoBase64} from './src/fitvyn-qr.mjs';
import {completeFitvynOnboarding,fitvynPublicLink} from './src/fitvyn-account-model.mjs';
import * as ImageManipulator from 'expo-image-manipulator';
import {request,origin,subscribeMutations} from './src/api';
import {createReadCache} from './src/fitvyn-read-cache.mjs';
import {readCacheStorage} from './src/fitvyn-read-cache-storage';
import * as recorder from './src/recorder';
import * as local from './src/local';
import {day,elapsed,payload as activityPayload} from './src/recorder-model';
import {routeStats,paceText} from './src/activity-model';
import {completionReceipt,activityIdFromDigest} from './src/fitvyn-completion-model.mjs';
import {recordSettings,recentPace} from './src/fitvyn-record-settings.mjs';
import {healthAirReviewSpec} from './src/air-health-review.mjs';
import {openAIR} from '../shared/air-client';
import {apiDetails,healthRecords,healthSchemas,validRecordScope,safeUser,validScreen,initialScreen,jsonScript,setSafeState,safeParams,visibilityValue,bridgeMessage,boundText,htmlWithBootstrap,allowedNavigation} from './src/stitch-host-model.mjs';
import screens from './src/stitch-generated/screens';

const KEY='nova.health.session.v1';
const onboardingKey=id=>'nova.health.onboarding.v1.'+id;
const empty=()=>({user:null,token:'',onboarded:false,verification:null});
const LOCAL='https://fitvyn.local/';
const templateCache=new Map();
function templateFor(n){if(templateCache.has(n)){const value=templateCache.get(n);templateCache.delete(n);templateCache.set(n,value);return value;}const value=screens[n];templateCache.set(n,value);while(templateCache.size>6)templateCache.delete(templateCache.keys().next().value);return value;}
const motionKey=id=>'fitvyn.reduceMotion.'+id;
const recordKey=id=>'fitvyn.record-settings.'+id;
async function readRecordSettings(owner){try{return recordSettings(JSON.parse(await SecureStore.getItemAsync(recordKey(owner))||'{}'))}catch{return recordSettings()}}
const privacyData=(p={})=>{
 const out={visibility:visibilityValue(p.visibility)};
 if(typeof p.gearId==='string'&&(p.gearId===''||/^[a-f0-9-]{36}$/i.test(p.gearId)))out.gearId=p.gearId;
 if(typeof p.mapHidden==='boolean')out.mapHidden=p.mapHidden;
 if(Number.isInteger(p.maskStartEndMeters)&&p.maskStartEndMeters>=0&&p.maskStartEndMeters<=5000)out.maskStartEndMeters=p.maskStartEndMeters;
 return out;
};
const appPage=(name,params={})=>({screen:name,params});
const isVerified=s=>!!s.user&&(!s.user.emailRequired||s.user.emailVerified);
function pickFields(source,keys){return Object.fromEntries(keys.filter(k=>Object.hasOwn(source||{},k)).map(k=>[k,source[k]]))}
function themeDb(){const db=SQLite.openDatabaseSync('nova-health-appearance.db');db.execSync('CREATE TABLE IF NOT EXISTS appearance(key TEXT PRIMARY KEY,value TEXT NOT NULL)');return db}
function readTheme(){try{const db=themeDb();try{return (db.getFirstSync('SELECT value FROM appearance WHERE key=?','mode')?.value||'Light').toLowerCase()}finally{db.closeSync()}}catch{return 'light'}}
function writeTheme(value){if(!['light','dark','system'].includes(value))throw Error('Invalid appearance mode');const db=themeDb();try{db.runSync('INSERT INTO appearance(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value','mode',value[0].toUpperCase()+value.slice(1))}finally{db.closeSync()}}
const errorText=e=>typeof e?.message==='string'?e.message.slice(0,240):'Fitvyn could not complete this action.';
function confirm(title,message,yes){return new Promise(resolve=>Alert.alert(title,message,[{text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:yes,style:'destructive',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}))}
function activitySnapshot(d,points=d?.points||[],pendingCount=0){
 const m=d?routeStats(points):{distance:0,gain:0,splits:[],maxSpeed:0};
 const elapsedMs=d?Math.min(86400000,elapsed(d)):0;
 const weak=!!d?.runningSince&&(!!d.error||Date.now()-(d.lastFix||d.runningSince)>15000);
 return {draft:d?{...d,points}:null,points,elapsedMs,distanceKm:m.distance,elevationGainMeters:m.gain,pace:paceText(elapsedMs/60000,m.distance),currentPace:recentPace(points,Date.now(),{running:!!d?.runningSince,paused:!!d?.autoPausedAt||weak}),paceSecondsPerKm:m.distance>0?Math.round(elapsedMs/1000/m.distance):null,speedKmh:elapsedMs>0?m.distance/(elapsedMs/3600000):null,splits:m.splits,lapCount:d?.laps?.length||0,running:!!d?.runningSince,autoPaused:!!d?.autoPausedAt,gpsWeak:weak,pendingCount};
}
async function locationStatus(){
 const [servicesEnabled,foreground,background]=await Promise.all([Location.hasServicesEnabledAsync(),Location.getForegroundPermissionsAsync(),Location.getBackgroundPermissionsAsync()]);
 return {servicesEnabled,foreground,background};
}
async function readSession(){return JSON.parse(await SecureStore.getItemAsync(KEY)||'null')}
async function saveSession(s){await SecureStore.setItemAsync(KEY,JSON.stringify({origin,token:s.token,user:s.user}))}
async function onboardingDone(id){try{return !!(await SecureStore.getItemAsync(onboardingKey(id)))}catch{return false}}
function FitvynHost(){
 const auth=useRef(empty()),state=useRef({}),history=useRef([]),epoch=useRef(0),booting=useRef(true),web=useRef(null),mounted=useRef(true),operation=useRef(false),apiInFlight=useRef(0),lastReceipt=useRef(null),recovery=useRef(null),pendingLink=useRef(null);
 const [keepAwake,setKeepAwake]=useState(false);
 const reducedMotion=useRef(false),cacheRef=useRef(null),forceRead=useRef(-1);
 if(!cacheRef.current)cacheRef.current=createReadCache({store:readCacheStorage,fetcher:(path,token)=>request(path,token),onChange:({path,data,changed,owner,token})=>{if(auth.current.token===token&&auth.current.user?.id===owner&&mounted.current){if(path==='/api/health/fitvyn/preferences')rememberMotion(owner,data);try{web.current?.injectJavaScript('window.__fitvynFresh&&window.__fitvynFresh('+jsonScript({path,changed,ok:true,...(path.startsWith('/api/health/fitvyn/summary?')||path.startsWith('/api/health/social/profile/'+owner+'?')?{data}:{})})+');true;')}catch{}}},onFailure:({path,error,owner,token})=>{if(auth.current.token!==token||auth.current.user?.id!==owner||!mounted.current)return;if(error?.status===401){clearAccount({remote:false}).then(()=>openPage(2,{},true)).catch(()=>{});return;}try{web.current?.injectJavaScript('window.__fitvynFresh&&window.__fitvynFresh('+jsonScript({path,ok:false,status:error?.status||0})+');true;')}catch{}}});
 const displayCache=cacheRef.current;
 const rememberMotion=(owner,value)=>{if(owner!==auth.current.user?.id||typeof value?.settings?.reduceMotion!=='boolean')return;reducedMotion.current=value.settings.reduceMotion;SecureStore.setItemAsync(motionKey(owner),String(reducedMotion.current)).catch(()=>{});};
 const [themePref,setThemePref]=useState(readTheme),themeRef=useRef(themePref);
 const [appAppearance,setAppAppearance]=useState(Appearance.getColorScheme()||'light');
 const resolveTheme=(v=themeRef.current)=>v==='system'?(Appearance.getColorScheme()==='dark'?'dark':'light'):v==='dark'?'dark':'light';
 const current=useRef(appPage(1));
 const [page,setPage]=useState(()=>({screen:1,params:{},revision:0,bootstrap:{screen:1,params:{},theme:resolveTheme(),user:null,state:{},booting:true}}));
 const sessionResult=()=>{
  const s=auth.current;let draft=null;if(s.user&&isVerified(s)&&s.onboarded){try{draft=recorder.draft(s.user.id)}catch{}}
  return {user:safeUser(s.user),verified:isVerified(s),onboarded:!!s.onboarded,initialScreen:initialScreen({...s,draft}),verification:s.verification||null,booting:booting.current};
 };
 const snapshot=()=>{const s=auth.current;if(!s.user)throw Error('Sign in to record activities.');const d=recorder.draft(s.user.id);return activitySnapshot(d,d?.points||[],local.pending(s.user.id).length)};
 const sameAccount=(s)=>s.token===auth.current.token&&s.user?.id===auth.current.user?.id;
 const requireVerified=()=>{const s=auth.current;if(!isVerified(s)||!s.token||!s.onboarded)throw Error('Finish Fitvyn sign-in and onboarding first.');return s};
 const refreshSession=async(s)=>{
  const reply=await request('/api/session',s.token);
  if(!reply?.user||reply.user.id!==s.user.id)throw Error('Invalid account session.');
  if(!sameAccount(s))throw Error('Account changed. Please retry.');
  const next={...s,user:safeUser(reply.user)};
  await saveSession(next);
  if(sameAccount(s))auth.current=next;
  return next;
 };
 const allowedScreen=(n,params)=>validScreen(n,auth.current,{booting:booting.current,resetFlow:params?.reset===true&&!!recovery.current});
 const openPage=(screen,rawParams={},replace=false)=>{
  const n=Number(screen),params=safeParams(rawParams);
  if(!allowedScreen(n,params))throw Error('Finish sign-in before opening this screen.');
  if(!replace&&n!==current.current.screen)history.current=[...history.current.slice(-39),current.current];
  current.current={screen:n,params};
  const revision=++epoch.current;
  const bootstrap={screen:n,params,theme:resolveTheme(),themePreference:themeRef.current,reducedMotion:reducedMotion.current,user:safeUser(auth.current.user),state:{...state.current},booting:booting.current};
  if(mounted.current)setPage({screen:n,params,revision,bootstrap});
 };
 const back=()=>{
  while(history.current.length){const previous=history.current.pop();if(allowedScreen(previous.screen,previous.params)){openPage(previous.screen,previous.params,true);return true}}
  if(current.current.screen===sessionResult().initialScreen)return false;
  openPage(sessionResult().initialScreen,{},true);return true;
 };
 const flush=async(s)=>{
  if(!sameAccount(s)||!isVerified(s)||!s.token)return 0;
  return local.flush(s.user.id,s.token);
 };
 const clearAccount=async({remote=true}={})=>{
  const s=auth.current;displayCache.logout();reducedMotion.current=false;
  if(s.user?.id){
   await recorder.stop(s.user.id); // preserve the paused draft and queued sessions
   // Keep account-scoped snapshots, coaching data, recordings and queued activities.
   // Signing out revokes access, not ownership of previously saved data.
  }
  if(remote&&s.token)try{await request('/api/logout',s.token,'POST',{})}catch{}
  await SecureStore.deleteItemAsync(KEY);
  setKeepAwake(false);auth.current=empty();state.current={};history.current=[];lastReceipt.current=null;recovery.current=null;
 };
 const installSession=async(r)=>{
  if(typeof r.token!=='string'||!r.token||!safeUser(r.user))throw Error('Sign-in was not confirmed.');
  if(auth.current.user&&auth.current.user.id!==r.user.id)throw Error('Sign out before using another account.');
  const s={user:safeUser(r.user),token:r.token,onboarded:await onboardingDone(r.user.id),verification:r.verification||null};
  await saveSession(s);
  auth.current=s;displayCache.activate(s.user.id,s.token,origin);reducedMotion.current=(await SecureStore.getItemAsync(motionKey(s.user.id)).catch(()=>null))==='true';setKeepAwake((await SecureStore.getItemAsync('fitvyn.awake.'+s.user.id).catch(()=>null))==='true');state.current={};history.current=[];lastReceipt.current=null;recovery.current=null;
  if(isVerified(s))try{await recorder.recover(s.user.id)}catch{}
  return {...sessionResult(),verificationSent:r.verificationSent};
 };
 useEffect(()=>{
  mounted.current=true;
  const boot=async()=>{
   try{
    const cached=await readSession();
    if(cached?.origin===origin&&typeof cached.token==='string'&&cached.token&&safeUser(cached.user)){
     const s={...cached,user:safeUser(cached.user),onboarded:await onboardingDone(cached.user.id),verification:null};
     auth.current=s;displayCache.activate(s.user.id,s.token,origin);reducedMotion.current=(await SecureStore.getItemAsync(motionKey(s.user.id)).catch(()=>null))==='true';setKeepAwake((await SecureStore.getItemAsync('fitvyn.awake.'+s.user.id).catch(()=>null))==='true');
     if(isVerified(s)){
      try{await recorder.recover(s.user.id)}catch{}
      // Don't block startup or lose draft if the user is offline.
      refreshSession(s).then(()=>{if(sameAccount(s))flush(auth.current).catch(()=>{})}).catch(async(error)=>{
       if(error.status===401&&sameAccount(s)){try{await clearAccount({remote:false});if(!booting.current)openPage(2,{},true)}catch{}}
      });
     }
    }
   }catch{/* inaccessible session is not erased */}
   if(!mounted.current)return;
   booting.current=false;openPage(sessionResult().initialScreen,{},true);
   if(pendingLink.current){const url=pendingLink.current;pendingLink.current=null;processLink(url);}
  };
  const unsubscribe=subscribeMutations(token=>{if(token&&auth.current.token===token)displayCache.invalidate()});
  boot();
  const appearance=Appearance.addChangeListener(({colorScheme})=>setAppAppearance(colorScheme||'light'));
  const subscription=BackHandler.addEventListener('hardwareBackPress',back);
  const tick=()=>{
   const s=auth.current;if(!s.user?.id||!isVerified(s)||AppState.currentState!=='active')return;
   try{const draft=recorder.draft(s.user.id);if(draft?.runningSince)recorder.probe(s.user.id,draft).catch(()=>{});if(local.auto(s.user.id)&&local.pending(s.user.id).length)flush(s).catch(()=>{})}catch{}
  };
  const interval=setInterval(tick,15000);
  const app=AppState.addEventListener('change',next=>{if(next==='active')tick()});
  return()=>{mounted.current=false;unsubscribe();displayCache.activate(null,'','');appearance.remove();subscription.remove();app.remove();clearInterval(interval)};
 },[]);
 useEffect(()=>{
  const tag='fitvyn-recording-'+page.revision;let closed=false;
  const release=()=>{Promise.resolve().then(()=>deactivateKeepAwake(tag)).catch(()=>{})};
  const update=()=>{if(!closed&&keepAwake&&page.screen===40&&AppState.currentState==='active'){activateKeepAwakeAsync(tag).then(()=>{if(closed||AppState.currentState!=='active')release()}).catch(()=>{})}else release()};
  update();const listener=AppState.addEventListener('change',update);return()=>{closed=true;listener.remove();release()};
 },[keepAwake,page.revision]);
 useEffect(()=>{
  if(booting.current||themeRef.current!=='system')return;
  openPage(current.current.screen,current.current.params,true);
 },[appAppearance]);
 const processLink=(url)=>{
  if(typeof url!=='string')return;
  if(booting.current){pendingLink.current=url;return;}
  const s=auth.current;
  if(!isVerified(s)||!s.onboarded||!s.token||AppState.currentState!=='active')return;
  const review=healthAirReviewSpec(url);
  if(review){
   const eligible=()=>{
    if(!sameAccount(s)||AppState.currentState!=='active'||!isVerified(auth.current)||!auth.current.onboarded)return false;
    try{const d=recorder.draft(s.user.id);
     if(review.phase==='start')return !d;
     if(!d||d.type!==review.sport)return false;
     if(review.phase==='pause')return !!d.runningSince;
     if(review.phase==='resume')return !d.runningSince;
     return true;
    }catch{return false}
   };
   if(!eligible()){Alert.alert('Workout request not available','Check the active Fitvyn recording and selected sport.');return;}
   Alert.alert('Review AIR workout request','Review '+review.phase+' for your '+review.sport.toLowerCase()+' in this signed-in Fitvyn account? No recording action will run automatically.',[
    {text:'Cancel',style:'cancel'},
    {text:'Confirm workout review',onPress:()=>{if(!eligible())return;try{
      const screen={start:37,pause:40,resume:41,finish:47}[review.phase];
      openPage(screen,{sport:review.sport,airAction:review.phase});
    }catch{}}}
   ]);return;
  }
  const m=/^novahealth:\/\/(calendar|analytics|record|groups|post)(?:\/([a-f0-9-]{36}))?$/i.exec(url);
  if(!m)return;
  try{openPage(({calendar:92,analytics:66,record:37,groups:77,post:17})[m[1].toLowerCase()],m[2]?{postId:m[2]}:{})}catch{}
 };
 useEffect(()=>{
  Linking.getInitialURL().then(processLink).catch(()=>{});
  const sub=Linking.addEventListener('url',({url})=>processLink(url));
  return()=>sub.remove();
 },[]);
 // Calls intentionally request only this user's Fitvyn and account profile APIs.
 async function callApi(m){
  const s=requireVerified(),details=apiDetails(m.path,m.method||'GET'),body=m.body;
  if(details.bare==='/api/session')return {data:{user:safeUser((await refreshSession(s)).user)},cache:null};
  if(details.method==='GET'&&body!==undefined&&body!==null)throw Error('GET cannot include a body.');
  if(body!=null&&(typeof body!=='object'||Array.isArray(body)))throw Error('Invalid API request body.');
  if(details.bare.startsWith('/api/records/'))validRecordScope(details,body,healthRecords(await request('/api/records',s.token)));
  else validRecordScope(details,body);
  if(details.bare==='/api/account/profile'){
   const fields=['name','username','phone','dob','gender','timezone','address','occupation','country','state','city','language','visibility','avatar'];
   if(!body||Object.keys(body).some(k=>!fields.includes(k)))throw Error('Only account profile fields can be changed here.');
  }
  if(!sameAccount(s))throw Error('Your account changed.');
  const answer=await (details.method==='GET'?displayCache.read(details.path,{force:forceRead.current===epoch.current}):request(details.path,s.token,details.method,body).then(data=>({data,cache:null}))).catch(e=>{e.fitvynToken=s.token;throw e});
  if(!sameAccount(s))throw Error('Your account changed.');
  const result=answer.data;
  if(details.bare==='/api/health/fitvyn/preferences')rememberMotion(s.user.id,result);
  if(details.bare==='/api/records'&&details.method==='GET')return {data:healthRecords(result),cache:null};
  if(details.bare==='/api/schemas')return {data:healthSchemas(result),cache:null};
  if((details.bare==='/api/account/profile'&&details.method==='PATCH')||(details.bare==='/api/health/social/identity'&&details.method==='PUT'))await refreshSession(s).catch(()=>{});
  if(details.bare==='/api/account/password'&&result?.ok){await clearAccount({remote:false});history.current=[];}
  return {data:result,cache:answer.cache};
 }
 async function nativeAction(action,payload={}){
  const s=auth.current;
  if(action==='auth.session')return sessionResult();
  if(action==='theme.set'){
   const value=payload.theme;if(!['light','dark','system'].includes(value))throw Error('Invalid appearance mode');
   writeTheme(value);themeRef.current=value;setThemePref(value);return {theme:resolveTheme(),preference:value};
  }
  if(action==='navigation.back')return {back:true};
  if(action==='cache.refresh'){requireVerified();return {refresh:true};}
  if(booting.current)throw Error('Fitvyn is starting. Please wait.');
  if(action==='public.open'){
   const url=fitvynPublicLink(payload.kind);
   await Linking.openURL(url);return {opened:true};
  }
  if(action==='auth.login'){
   if(s.user)throw Error('Sign out before using another account.');
   const data={identifier:boundText(payload.identifier,254),password:boundText(payload.password,128),remember:true};
   return installSession(await request('/api/mobile/login',null,'POST',data));
  }
  if(action==='auth.register'){
   if(s.user)throw Error('Sign out before creating another account.');
   const data=pickFields(payload,['name','email','username','phone','dob','gender','timezone','password','confirmPassword']);
   // Stitch has no username field. Assign a unique, non-identifying handle
   // only if the caller hasn't chosen one; they can change it via account settings.
   if(!data.username)data.username='fitvyn'+Crypto.randomUUID().replace(/-/g,'').slice(0,14);
   data.gender=data.gender||'Prefer not to say';data.timezone=data.timezone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';data.remember=true;
   return installSession(await request('/api/mobile/register',null,'POST',data));
  }
  if(action==='auth.forgot'&&!s.user){
   const email=boundText(payload.email,254).trim();
   const result=await request('/api/auth/recovery-code',null,'POST',{email});
   recovery.current={email,expiresAt:Date.now()+Number(result.expiresIn||300)*1000,code:null};
   return result;
  }
  if(action==='auth.stageReset'&&!s.user){
   if(!recovery.current||recovery.current.email!==payload.email||recovery.current.expiresAt<=Date.now()||!/^\d{6}$/.test(payload.code||''))throw Error('Enter your six-digit recovery code before it expires.');
   recovery.current={...recovery.current,code:payload.code};return {staged:true};
  }
  if(action==='auth.reset'&&!s.user){
   const staged=recovery.current;
   const data=pickFields(payload,['email','code','password','confirmPassword']);
   if(staged?.email===data.email&&!data.code&&staged.expiresAt>Date.now())data.code=staged.code;
   if(!/^\d{6}$/.test(data.code||''))throw Error('Request and enter a six-digit recovery code.');
   const result=await request('/api/auth/reset-code',null,'POST',data);
   if(result?.ok)recovery.current=null;
   return result;
  }
  if(action==='auth.verify'){
   if(!s.user||!s.token||isVerified(s))throw Error('No unverified account session.');
   const answer=await request('/api/auth/verify-code',s.token,'POST',{code:boundText(payload.code,6)});
   if(answer?.ok!==true)throw Error('Verification was not confirmed.');
   await refreshSession(s);auth.current.verification=null;return {...sessionResult(),ok:true};
  }
  if(action==='auth.resend'){
   if(!s.user||!s.token||isVerified(s))throw Error('No unverified account session.');
   const timing=await request('/api/auth/send-verification-code',s.token,'POST',{});
   auth.current.verification=timing;return timing;
  }
  if(action==='auth.signout'){await clearAccount();return {...sessionResult(),ok:true}}
  if(action==='auth.onboardingComplete'){
   const info=await completeFitvynOnboarding({payload,user:s.user,token:s.token,request,checkAccount:()=>sameAccount(s),saveLocal:async(info)=>SecureStore.setItemAsync(onboardingKey(s.user.id),JSON.stringify({...info,completedAt:new Date().toISOString()}))});
   if(!sameAccount(s))throw Error('Account changed while onboarding.');
   state.current={...state.current,reviewMask:info.maskStartEnd,reviewVisibility:info.privacy};
   auth.current={...s,onboarded:true};return {...sessionResult(),ok:true};
  }
  if(action==='permissions.openSettings'){await Linking.openSettings();return {opened:true}}
  if(action==='location.status'){if(!isVerified(s))throw Error('Sign in before using GPS.');return locationStatus()}
  if(action==='location.request'){
   if(!isVerified(s))throw Error('Sign in before using GPS.');
   const fg=await Location.requestForegroundPermissionsAsync();if(payload.background===true&&fg.granted)await Location.requestBackgroundPermissionsAsync();
   return locationStatus();
  }
  if(action==='permissions.notifications'){
   if(!isVerified(s))throw Error('Sign in before changing permissions.');
   if(Platform.OS!=='android'||Number(Platform.Version)<33)return {granted:true,required:false};
   const permission=PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
   return {granted:(await PermissionsAndroid.request(permission))===PermissionsAndroid.RESULTS.GRANTED,required:true};
  }
  const verified=requireVerified();
  const owner=verified.user.id;
  if(action==='map.attribution'){const urls={osm:'https://www.openstreetmap.org/copyright',omt:'https://www.openmaptiles.org/',ofm:'https://openfreemap.org/'};if(!Object.hasOwn(urls,payload.source))throw Error('Unknown map attribution.');await Linking.openURL(urls[payload.source]);return {opened:true};}
  if(action==='recorder.settings'){
   const before=await readRecordSettings(owner);
   if(payload.settings!==undefined){const next=recordSettings(payload.settings,before);if(!sameAccount(verified))throw Error('Account changed.');await SecureStore.setItemAsync(recordKey(owner),JSON.stringify(next));if(!sameAccount(verified))throw Error('Account changed.');return next;}
   return before;
  }
  if(action==='recorder.reviewDefaults'){
   let mask=true;try{const x=JSON.parse(await SecureStore.getItemAsync(onboardingKey(owner))||'{}');if(typeof x?.maskStartEnd==='boolean')mask=x.maskStartEnd}catch{}
   let visibility='Only Me';let timer;try{const p=await Promise.race([request('/api/health/privacy',verified.token),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1800)})]);visibility=visibilityValue(p?.settings?.activity_visibility)}catch{}finally{clearTimeout(timer)}
   if(!sameAccount(verified))throw Error('Account changed.');return {visibility,mask};
  }
  if(action==='recorder.keepAwake'){
   const key='fitvyn.awake.'+owner;
   if(typeof payload.enabled==='boolean'){await SecureStore.setItemAsync(key,String(payload.enabled));if(!sameAccount(verified))throw Error('Account changed.');setKeepAwake(payload.enabled);return {enabled:payload.enabled};}
   return {enabled:(await SecureStore.getItemAsync(key))==='true'};
  }
  if(action==='location.current'){
   const status=await locationStatus();if(!status.servicesEnabled||!status.foreground.granted)throw Error('Enable location and grant permission first.');
   const p=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High});
   return {latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy,altitude:p.coords.altitude,timestamp:p.timestamp};
  }
  if(action==='location.search'){
   const query=boundText(payload.query,180).trim();if(!query)throw Error('Enter a place to search.');
   const status=await locationStatus();if(!status.foreground.granted)throw Error('Allow location permission to use your device geocoder.');
   const hits=await Location.geocodeAsync(query);return {items:hits.slice(0,10).map(x=>pickFields(x,['latitude','longitude','accuracy','altitude']))};
  }
  if(action==='location.reverse'){
   if(!Number.isFinite(payload.latitude)||Math.abs(payload.latitude)>90||!Number.isFinite(payload.longitude)||Math.abs(payload.longitude)>180)throw Error('Select a valid map point.');
   const hits=await Location.reverseGeocodeAsync({latitude:payload.latitude,longitude:payload.longitude});return {items:hits.slice(0,5).map(x=>pickFields(x,['name','street','district','city','region','country','postalCode']))};
  }
  if(action==='air.open'){return {opened:await openAIR()};}
  if(action==='recorder.status'){const d=recorder.draft(owner);if(d?.runningSince)recorder.probe(owner,d).catch(()=>{});return snapshot();}
  if(action==='recorder.recover'){await recorder.recover(owner);return snapshot()}
  if(action==='recorder.start'||action==='recorder.resume'){
   const existing=recorder.draft(owner),sport=existing?.type||payload.sport;
   if(!['Run','Walk','Cycle','Hike'].includes(sport))throw Error('GPS recording supports Run, Walk, Cycle and Hike. Use manual activity entry for indoor sessions.');
   if(action==='recorder.resume'&&!existing)throw Error('There is no saved recording to resume.');
   const settings=await readRecordSettings(owner);
   let route=null;
   if(action==='recorder.start'&&!existing&&payload.routeId!==undefined&&payload.routeId!==null){if(typeof payload.routeId!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(payload.routeId))throw Error('Select a saved route.');const selected=(await request('/api/health/routes/'+payload.routeId,verified.token)).route;if(!selected||selected.id!==payload.routeId||selected.sport!==sport)throw Error('Saved route is unavailable for this sport.');route=selected;}
   if(!sameAccount(verified))throw Error('Account changed.');
   await recorder.start(owner,sport,day(verified.user.timezone),{autoPause:settings.autoPause,route,sportLabel:typeof payload.sportLabel==='string'?payload.sportLabel.slice(0,60):undefined});
   return snapshot();
  }
  if(action==='recorder.pause'){await recorder.stop(owner);return snapshot()}
  if(action==='recorder.lap'){
   const d=recorder.draft(owner);if(!d?.runningSince)throw Error('Start recording before marking a lap.');
   recorder.markLap(owner);return snapshot();
  }
  if(action==='recorder.finish'){
   await recorder.stop(owner);
   const d=recorder.draft(owner);if(!d)throw Error('There is no recording to finish.');
   recorder.updateDraft(owner,{title:d.title||d.type+' activity',notes:d.notes||''});return snapshot();
  }
  if(action==='recorder.save'){
   const d=recorder.draft(owner);if(!d||d.runningSince)throw Error('Finish recording before saving.');
   if(d.submitted)throw Error('This recording has already been submitted.');
   recorder.updateDraft(owner,{title:typeof payload.title==='string'?payload.title:d.title,notes:typeof payload.notes==='string'?payload.notes:d.notes});
   const validated=recorder.draft(owner),body=activityPayload(validated),privateFields=privacyData(payload);
   Object.assign(body.data,privateFields);body.privateOnly=privateFields.visibility==='Only Me';
   // A persisted outbox entry is the local commit point. No draft removal
   // precedes it. Replay is server-idempotent via the immutable native session id.
   const activityId=activityIdFromDigest(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,'nova-activity-v1:'+owner+':'+body.sessionId.toLowerCase()));
   if(!sameAccount(verified))throw Error('Account changed before saving. Your draft was preserved.');
   local.enqueue(owner,body);recorder.remove(owner);displayCache.invalidate();
   const previous=lastReceipt.current?.quoteIndex??-1;
   const receipt={...completionReceipt(body.data,{owner,sessionId:body.sessionId,synced:false,lastQuote:previous}),activityId};lastReceipt.current=receipt;
   flush(verified).catch(()=>{});
   return {receipt,pendingCount:local.pending(owner).length};
  }
  if(action==='recorder.discard'){
   if(!recorder.draft(owner))return {discarded:false};
   if(!(await confirm('Discard activity?','Your unsaved GPS recording will be removed. This cannot be undone.','Discard')))return {discarded:false};
   if(!sameAccount(verified))throw Error('Account changed while confirming. No recording was discarded.');
   await recorder.stop(owner);recorder.remove(owner);return {discarded:true,...snapshot()};
  }
  if(action==='recorder.sync'){
   const syncedCount=await flush(verified);if(!sameAccount(verified))throw Error('Account changed during sync.');const pending=local.pending(owner);let activityId=null;if(typeof payload.sessionId==='string'&&/^[a-f0-9-]{36}$/i.test(payload.sessionId)&&!pending.some(x=>x.id===payload.sessionId)){const id=activityIdFromDigest(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,'nova-activity-v1:'+owner+':'+payload.sessionId.toLowerCase()));try{const result=await request('/api/health/fitvyn/activities/'+id,verified.token);if(result?.activity?.id===id&&sameAccount(verified))activityId=id}catch{}}return {syncedCount,pendingCount:pending.length,activityId};
  }
  if(action==='share.text'){
   const message=boundText(payload.message,300000);
   if(!message.trim())throw Error('No content to share.');
   const result=await Share.share({message});return {shared:result.action===Share.sharedAction};
  }
  if(action==='share.dataExport'){
   const data=payload.data;const json=JSON.stringify(data,null,2);
   if(!json||json.length>15000000)throw Error('Export too large. Export individual data sections.');
   if(Platform.OS==='android'){
    const saf=FileSystem.StorageAccessFramework;
    const permission=await saf.requestDirectoryPermissionsAsync();
    if(!permission.granted)return {saved:false,cancelled:true};
    const name='Fitvyn-export-'+new Date().toISOString().slice(0,10);
    const uri=await saf.createFileAsync(permission.directoryUri,name,'application/json');
    await FileSystem.writeAsStringAsync(uri,json,{encoding:FileSystem.EncodingType.UTF8});
    return {saved:true,name:name+'.json'};
   }
   if(json.length>200000)throw Error('Export individual data sections on this device.');
   const result=await Share.share({message:json,title:'Fitvyn data export'});return {shared:result.action===Share.sharedAction};
  }
  if(action==='media.profileQr')return profileQr(owner);
  if(action==='media.scanProfileQr'){
   const permission=await ImagePicker.requestCameraPermissionsAsync();if(!permission.granted)throw Error('Camera permission is required to scan a QR code.');
   const pick=await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:.8,allowsEditing:false});if(pick.canceled)return {cancelled:true};
   const photo=pick.assets?.[0];if(!photo?.uri)throw Error('No QR photo selected.');
   let resized=null;
   try{const width=Math.min(1024,photo.width||1024),height=Math.min(1024,photo.height||1024);const scale=1024/Math.max(photo.width||1024,photo.height||1024);
    const options=scale<1?{resize:photo.width>=photo.height?{width}:{height}}:{resize:{width:photo.width||width}};
    resized=await ImageManipulator.manipulateAsync(photo.uri,[options],{compress:.95,format:ImageManipulator.SaveFormat.JPEG,base64:true});
    if(!resized.base64||resized.base64.length>2666668)throw Error('QR photo too large.');
    const bytes=decodeQrPhotoBase64(resized.base64);const id=scanProfileJpeg(bytes);
    if(!sameAccount(verified))throw Error('Account changed while scanning.');
    const profile=await request('/api/health/athletes/'+id,verified.token);if(!sameAccount(verified))throw Error('Account changed while scanning.');
    return {id:profile.profile.id,name:profile.profile.name};
   }finally{if(resized?.uri&&resized.uri!==photo.uri)await FileSystem.deleteAsync(resized.uri,{idempotent:true}).catch(()=>{});await FileSystem.deleteAsync(photo.uri,{idempotent:true}).catch(()=>{})}
  }
  if(action==='media.saveProfileQr'){
   if(Platform.OS!=='android')throw Error('Save QR card is available on Android.');
   const png=boundText(payload.base64,150000);if(!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(png))throw Error('Invalid QR image.');
   const saf=FileSystem.StorageAccessFramework,permission=await saf.requestDirectoryPermissionsAsync();if(!permission.granted)return {cancelled:true};
   if(!sameAccount(verified))throw Error('Account changed before saving.');
   const name='Fitvyn-profile-QR-'+new Date().toISOString().slice(0,10);const uri=await saf.createFileAsync(permission.directoryUri,name,'image/png');
   await FileSystem.writeAsStringAsync(uri,png,{encoding:FileSystem.EncodingType.Base64});return {saved:true,name:name+'.png'};
  }
  if(action==='media.pickAvatar'||action==='media.pickActivityPhoto'){
   const pick=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:action==='media.pickAvatar',aspect:[1,1],quality:.8});
   if(pick.canceled)return {cancelled:true};
   const asset=pick.assets?.[0];if(!asset?.uri)throw Error('No photo selected.');
   const manip=await ImageManipulator.manipulateAsync(asset.uri,[{resize:{width:action==='media.pickAvatar'?256:640}}],{compress:.75,format:ImageManipulator.SaveFormat.JPEG,base64:true});
   if(!manip.base64||manip.base64.length>330000)throw Error('Choose a smaller image.');
   return {base64:manip.base64,mimeType:'image/jpeg',dataUri:'data:image/jpeg;base64,'+manip.base64};
  }
  if(action==='file.pickTrack'){
   const selection=await DocumentPicker.getDocumentAsync({type:['application/gpx+xml','application/xml','text/xml','application/octet-stream'],copyToCacheDirectory:true,multiple:false});
   if(selection.canceled)return {cancelled:true};
   const asset=selection.assets?.[0];if(!asset?.uri||!/^.+\.(gpx|tcx|fit)$/i.test(asset.name||'')||asset.size>1500000)throw Error('Choose a GPX, TCX or FIT file under 1.5 MB.');
   try{const info=await FileSystem.getInfoAsync(asset.uri);if(!info.exists||info.size>1500000)throw Error('Track exceeds the supported size.');
    if(/\.fit$/i.test(asset.name)){const fitBase64=await FileSystem.readAsStringAsync(asset.uri,{encoding:FileSystem.EncodingType.Base64});if(fitBase64.length>2000000)throw Error('FIT file exceeds the supported size.');return {name:asset.name,fitBase64};}
    const xml=await FileSystem.readAsStringAsync(asset.uri,{encoding:FileSystem.EncodingType.UTF8});if(xml.length>1500000||!/^\s*(?:<\?xml[^>]*>\s*)?<(?:gpx|TrainingCenterDatabase)\b/i.test(xml))throw Error('Choose a valid GPX or TCX file.');
    return {name:asset.name,xml};
   }finally{await FileSystem.deleteAsync(asset.uri,{idempotent:true}).catch(()=>{})}
  }
  throw Error('This native feature is not available in this Fitvyn build.');
 }
 const reply=(id,ok,data,error,revision,status,cache)=>{
  if(revision!==epoch.current||!mounted.current)return;
  const result={id,ok,...(ok?{data:data??null,...(cache?{cache}:{})}:{error,status:Number(status)||undefined})};
  try{web.current?.injectJavaScript('window.__fitvynReceive&&window.__fitvynReceive('+jsonScript(result)+');true;')}catch{}
 };
 async function receive(event){
  const revision=page.revision;
  if(revision!==epoch.current)return;
  let m;try{m=bridgeMessage(event.nativeEvent.data)}catch{return}
  if(m.kind==='navigate'){
   try{const n=Number(m.screen),p=safeParams(m.params);if(!allowedScreen(n,p))throw Error('Finish sign-in first.');
    reply(m.id,true,{screen:n},null,revision);setTimeout(()=>{if(revision===epoch.current)try{openPage(n,p,!!m.replace)}catch{}},10);
   }catch(e){reply(m.id,false,null,errorText(e),revision)}
   return;
  }
  if(m.kind==='state'){
   try{
    const a=m.action||'get',p=m.payload||m;
    if(a==='get'){reply(m.id,true,p.key?state.current[p.key]??null:{...state.current},null,revision);return;}
    if(!['set','remove'].includes(a))throw Error('Invalid state operation.');
    state.current=setSafeState(state.current,p.key,p.value,a==='remove');
    reply(m.id,true,{ok:true},null,revision);
   }catch(e){reply(m.id,false,null,errorText(e),revision)}
   return;
  }
  // Serialise native mutations. API requests run independently but cannot
  // use a stale token/result after auth or navigation changes.
  const mutation=m.kind==='native'&&!['auth.session','recorder.status','location.status','location.current','location.search','location.reverse'].includes(m.action);
  if(mutation&&operation.current){reply(m.id,false,null,'Another action is finishing. Try again.',revision);return;}
  if(m.kind==='api'&&apiInFlight.current>=12){reply(m.id,false,null,'Too many simultaneous requests. Retry.',revision);return;}
  if(mutation)operation.current=true;if(m.kind==='api')apiInFlight.current++;
  try{
   const result=m.kind==='api'?await callApi(m):await nativeAction(m.action,m.payload||{});
   reply(m.id,true,m.kind==='api'?result.data:result,null,revision,undefined,m.kind==='api'?result.cache:null);
   if(m.action==='cache.refresh'&&revision===epoch.current)setTimeout(()=>{if(revision===epoch.current){forceRead.current=epoch.current+1;openPage(current.current.screen,current.current.params,true)}},10);
   if(m.action==='navigation.back'&&revision===epoch.current)setTimeout(()=>{if(revision===epoch.current)back()},10);
   // Shared password change revokes all sessions; no subsequent screen claims
   // access with that revoked token.
   if(m.kind==='api'&&m.path==='/api/account/password'&&!auth.current.user)setTimeout(()=>{if(revision===epoch.current)openPage(2,{},true)},20);
  }catch(e){
   reply(m.id,false,null,errorText(e),revision,e.status);
   if(m.kind==='api'&&e.status===401&&auth.current.user&&e.fitvynToken===auth.current.token){const before=auth.current;clearAccount({remote:false}).then(()=>{if(!auth.current.user||auth.current===before)openPage(2,{},true)}).catch(()=>{})}
  }finally{if(mutation)operation.current=false;if(m.kind==='api')apiInFlight.current--;}
 }
 const visual=useMemo(()=>htmlWithBootstrap(templateFor(page.screen),page.bootstrap),[page.revision]);
 const dark=resolveTheme(themePref)==='dark';
 const allowedNav=r=>allowedNavigation(r.url);
 const failed=()=>Alert.alert('Fitvyn could not load this screen','Your saved recording is unchanged.',[{text:'Retry',onPress:()=>{try{openPage(current.current.screen,current.current.params,true)}catch{}}}]);
 return <SafeAreaView edges={['top','bottom','left','right']} style={{flex:1,backgroundColor:dark?'#161E1A':'#F9FAF5'}}><StatusBar barStyle={dark?'light-content':'dark-content'} backgroundColor={dark?'#161E1A':'#F9FAF5'}/><View style={{flex:1}}><WebView key={page.revision} ref={web} source={{html:visual,baseUrl:LOCAL}} originWhitelist={['*']} onShouldStartLoadWithRequest={allowedNav} javaScriptEnabled domStorageEnabled={false} cacheEnabled={false} incognito mixedContentMode="never" allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false} javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows={false} allowsLinkPreview={false} thirdPartyCookiesEnabled={false} sharedCookiesEnabled={false} onMessage={receive} onError={failed} onRenderProcessGone={failed} style={{flex:1,backgroundColor:dark?'#161E1A':'#F9FAF5'}}/></View></SafeAreaView>;
}
// Host-only recovery is not an alternate product design; the bundled Stitch
// screen remains the UI. A genuine native failure can remount without deleting
// the user's account, SQLite recordings or outbox.
class HostBoundary extends React.Component{
 state={failed:false,revision:0};
 static getDerivedStateFromError(){return {failed:true}}
 render(){
  if(!this.state.failed)return <FitvynHost key={this.state.revision}/>;
  return <SafeAreaView style={{flex:1,justifyContent:'center',padding:28,backgroundColor:'#161E1A',alignItems:'center'}}><Text accessibilityRole="header" style={{fontSize:28,fontWeight:'700',color:'#F9FAF5'}}>Fitvyn</Text><Text style={{fontSize:16,color:'#F9FAF5',textAlign:'center',marginVertical:24}}>Fitvyn could not open this screen. Your saved activities remain on this device.</Text><Pressable accessibilityRole="button" accessibilityLabel="Retry opening Fitvyn" onPress={()=>this.setState(s=>({failed:false,revision:s.revision+1}))} style={{padding:16,borderRadius:20,backgroundColor:'#A8C9B0'}}><Text style={{fontSize:16,fontWeight:'700',color:'#161E1A'}}>Try again</Text></Pressable></SafeAreaView>;
 }
}
export default function App(){return <SafeAreaProvider><HostBoundary/></SafeAreaProvider>}
