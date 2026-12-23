import {mineralPaint} from './theme.mjs';
import {origin} from './api';
import {wakeAccountKey,wakeNonce,canArmWake} from './air-wake-model.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {Modal,NativeModules,NativeEventEmitter,PermissionsAndroid,Platform,Pressable,ScrollView,Text,View,AppState} from 'react-native';
const bridge=Platform.OS==='android'?NativeModules.AirWake:null;
const supported=!!bridge&&typeof bridge.preference==='function'&&typeof bridge.setPreference==='function';
const keyFor=account=>wakeAccountKey(origin,account);
const active=()=>AppState.currentState==='active';
export function stopAirWake(){return bridge?.stop().catch(()=>{});}
export async function consumeAirWakeLink(account,url){
    const key=keyFor(account),nonce=wakeNonce(url);
    if(!key||!nonce||!supported||typeof bridge.consumeHandoff!=='function')return false;
    try{return (await bridge.consumeHandoff(key,nonce))===true;}catch{return false;}
}
async function permissionsGranted(){
    const mic=await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    const notifications=Platform.Version<33||await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return {mic,notifications};
}
export function useAirWake({account,enabled,onWake,onError}){
    const key=keyFor(account);
    const latest=useRef({key,enabled,onWake,onError});latest.current={key,enabled,onWake,onError};
    useEffect(()=>{
        if(!supported){if(bridge)stopAirWake();return;}
        if(!key||!enabled){stopAirWake();return;}
        let disposed=false,activated=false,pendingWake=0,timer=null;
        const alive=()=>!disposed&&!activated&&latest.current.key===key&&latest.current.enabled&&active();
        // A closed AIR panel releases speech recognition and TTS before
        // rearming the keyword mic; retries are only for native teardown races.
        function schedule(delay=600,retries=0){
            clearTimeout(timer);
            if(!alive())return;
            timer=setTimeout(()=>reconcile(retries),delay);
        }
        async function reconcile(retries){
            try{
                if(!alive())return;
                const mode=await bridge.preference(key);
                if(!alive())return;
                if(mode==='off'){await stopAirWake();return;}
                const granted=await permissionsGranted();
                if(!alive()||!canArmWake({key,enabled:true,active:true,mode,activated,...granted}))return;
                const running=await bridge.status();
                if(!alive()||running===mode)return;
                if(running!=='off'){await stopAirWake();if(alive()&&retries<10)schedule(500,retries+1);return;}
                await bridge.start(key,mode);
                // If sign-out/account change or an AIR turn happened while
                // the bridge was starting, do not leave the old mic open.
                if(!alive()&&(!latest.current.enabled||latest.current.key!==key))await stopAirWake();
            }catch(err){
                if(!alive())return;
                if(err?.code==='BUSY'&&retries<10){schedule(500,retries+1);return;}
                latest.current.onError?.(err?.message||'AIR wake could not resume. Open AIR wake settings to try again.');
            }
        }
        const emitter=new NativeEventEmitter(bridge);
        const activate=()=>{
            if(!alive())return;
            activated=true;pendingWake=0;clearTimeout(timer);
            latest.current.onWake?.();
        };
        const wake=emitter.addListener('AirWakeDetected',forAccount=>{
            if(forAccount!==key||disposed||activated||latest.current.key!==key||!latest.current.enabled)return;
            if(active())activate();
            else pendingWake=Date.now(); // native Activity resume and JS AppState can arrive out of order
        });
        const error=emitter.addListener('AirWakeError',message=>{if(alive())latest.current.onError?.(message);});
        const pref=emitter.addListener('AirWakePreferenceChanged',changed=>{if(changed===key){pendingWake=0;schedule();}});
        const app=AppState.addEventListener('change',state=>{
            if(state==='active'){
                if(pendingWake&&Date.now()-pendingWake<2000)activate();
                else {pendingWake=0;schedule();}
            }else clearTimeout(timer);
        });
        schedule();
        return()=>{disposed=true;clearTimeout(timer);wake.remove();error.remove();pref.remove();app.remove();stopAirWake();};
    },[key,enabled]);
}
const ink=()=>mineralPaint("#E7EFF0","color");
const muted=()=>mineralPaint("#AAAEC0","color");
const panel=()=>mineralPaint("#101B30","background");
const fill=()=>mineralPaint("#263238","background");
const accent=()=>mineralPaint("#346B68","background");
const labels={off:'Off',in_app:'In app',background:'Background'};
export function AirWakeSettings({account,enabled=true}){
    const key=keyFor(account);
    const [mode,setMode]=useState('off'),[running,setRunning]=useState('off'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[open,setOpen]=useState(false),[choice,setChoice]=useState('off');
    const latest=useRef(key);latest.current=key;
    const mounted=useRef(true);
    useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
    useEffect(()=>{
        setMode('off');setRunning('off');setError('');setOpen(false);setBusy(false);
        if(!supported||!key)return;
        const events=new NativeEventEmitter(bridge);let live=true;
        const sync=()=>bridge.preference(key).then(s=>{if(live)setMode(s);}).catch(()=>{});
        sync();bridge.status().then(s=>{if(live)setRunning(s);}).catch(()=>{});
        const sub=events.addListener('AirWakeState',s=>{if(live)setRunning(s);});
        const pref=events.addListener('AirWakePreferenceChanged',changed=>{if(changed===key)sync();});
        const failure=events.addListener('AirWakeError',message=>{if(live)setError(message);});
        return()=>{live=false;sub.remove();pref.remove();failure.remove();};
    },[key]);
    async function apply(){
        if(!supported||!key||busy)return;
        const next=choice,valid=()=>mounted.current&&latest.current===key&&active();
        setError('');setBusy(true);
        try{
            if(next!=='off'){
                if(!enabled||!valid())throw Error('Open Health while signed in to change wake permissions.');
                const mic=await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
                if(!mounted.current||latest.current!==key)return;
                if(mic!==PermissionsAndroid.RESULTS.GRANTED)throw Error('Microphone access was not granted.');
                if(Platform.Version>=33){
                    const notify=await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
                    if(notify!==PermissionsAndroid.RESULTS.GRANTED)throw Error('Notifications are required for visible wake microphone activity.');
                }
                if(!valid())throw Error('Return to Health before enabling wake.');
            }
            if(!mounted.current||latest.current!==key)return;
            await bridge.setPreference(key,next);
            if(mounted.current&&latest.current===key){setMode(next);setOpen(false);}
        }catch(e){if(mounted.current&&latest.current===key)setError(e.message||'Could not save wake permission.');}
        finally{if(mounted.current&&latest.current===key)setBusy(false);}
    }
    const option=(k,label,description)=><Pressable key={k} accessibilityRole="radio" accessibilityState={{selected:choice===k,disabled:busy}} disabled={busy} onPress={()=>setChoice(k)} style={{padding:14,borderRadius:14,backgroundColor:choice===k?accent():fill(),gap:5}}>
        <Text style={{color:ink(),fontWeight:'700'}}>{choice===k?'◉  ':'○  '}{label}</Text><Text style={{color:ink()}}>{description}</Text>
    </Pressable>;
    return <View style={{padding:12,gap:8}}>
        <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:12}}>
            <View style={{flex:1,gap:3}}><Text style={{color:ink(),fontWeight:'700'}}>Hey AIR / Hello AIR</Text>
            <Text style={{color:muted()}}>{!supported?'Wake engine not included in this build.':mode==='off'?'Wake word off':running===mode?'Wake enabled · '+labels[mode]:'Saved · '+labels[mode]+' · microphone paused'}</Text></View>
            {supported&&<Pressable accessibilityRole="button" accessibilityLabel="Manage AIR wake permissions" disabled={!key} onPress={()=>{setChoice(mode);setOpen(true);setError('');}} style={{padding:12,borderRadius:12,backgroundColor:fill()}}><Text style={{color:ink(),fontWeight:'700'}}>Manage</Text></Pressable>}
        </View>
        {!!error&&!open&&<Text accessibilityLiveRegion="polite" style={{color:mineralPaint("#FFD0D4","color")}}>{error}</Text>}
        <Modal visible={open} transparent animationType="fade" onRequestClose={()=>{if(!busy)setOpen(false);}}><View style={{flex:1,justifyContent:'center',padding:18,backgroundColor:'#0009'}}><ScrollView style={{flexGrow:0,maxHeight:'96%',borderRadius:22,backgroundColor:panel()}} contentContainerStyle={{padding:18,gap:12}}>
            <Text style={{fontSize:22,fontWeight:'800',color:ink()}}>Wake word permissions</Text>
            <Text style={{color:muted()}}>AIR listens locally for Hey AIR or Hello AIR, not conversations. No wake audio is uploaded or saved. Your choice will be remembered on this device for this account.</Text>
            {option('off','Off','Stop wake listening and revoke this preference.')}
            {option('in_app','Only while Health is open','Wake AIR and automatically listen for the next command. Re-arm after the AIR panel closes.')}
            {option('background','In app and background','Keep a visible microphone notification. If Android keeps the screen locked, tap the wake notification to speak. No automatic start after reboot.')}
            <Text style={{color:muted()}}>Microphone and notification permissions are required. Workout control and cloud AI are separate permissions.</Text>
            {!!error&&<Text accessibilityLiveRegion="polite" style={{color:mineralPaint("#FFD0D4","color")}}>{error}</Text>}
            <Pressable accessibilityRole="button" disabled={busy} onPress={apply} style={{padding:14,borderRadius:14,backgroundColor:accent()}}><Text style={{color:ink(),fontWeight:'800',textAlign:'center'}}>{busy?'Saving…':choice==='off'?'Turn off':'Allow and save'}</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={()=>setOpen(false)} style={{padding:10}}><Text style={{color:muted(),textAlign:'center'}}>Cancel</Text></Pressable>
        </ScrollView></View></Modal>
    </View>;
}
