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
export async function suspendAirWake(account){
    const key=keyFor(account);
    if(key&&typeof bridge?.suspendWake==='function'){
        const released=await bridge.suspendWake(key);
        if(!released)throw Error('AIR wake microphone is still releasing. Try again in a moment.');
        return true;
    }
    await stopAirWake();return false;
}
export async function setAirWakeSpeechLanguage(account,language){
    const key=keyFor(account);
    if(!key||typeof bridge?.setSpeechLanguage!=='function')return false;
    try{return (await bridge.setSpeechLanguage(key,language))===true;}catch{return false;}
}
export async function consumeAirWakeLink(account,url){
    const key=keyFor(account),nonce=wakeNonce(url);
    if(!key||!nonce||!supported||typeof bridge.consumeHandoff!=='function')return false;
    try{
        const value=await bridge.consumeHandoff(key,nonce);
        return value===true?{transcript:null}:value&&typeof value==='object'?{transcript:typeof value.transcript==='string'?value.transcript.slice(0,1200):null}:false;
    }catch{return false;}
}
async function permissionsGranted(){
    const mic=await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    const notifications=Platform.Version<33||await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return {mic,notifications};
}
export function useAirWake({account,enabled,retainBackground=false,onWake,onError}){
    const key=keyFor(account);
    const latest=useRef({key,enabled,retainBackground,onWake,onError});latest.current={key,enabled,retainBackground,onWake,onError};
    useEffect(()=>()=>{stopAirWake();},[]);
    useEffect(()=>{
        if(!supported){if(bridge)stopAirWake();return;}
        if(!key||!enabled){if(key&&retainBackground)suspendAirWake(account);else stopAirWake();return;}
        let disposed=false,activated=false,pendingWake=0,pendingNonce=null,timer=null;
        const eligible=()=>!disposed&&!activated&&latest.current.key===key&&latest.current.enabled;
        const alive=()=>eligible()&&active();
        function schedule(delay=600,retries=0){
            clearTimeout(timer);
            if(!eligible())return;
            timer=setTimeout(()=>reconcile(retries),delay);
        }
        async function reconcile(retries){
            try{
                if(!eligible())return;
                const mode=await bridge.preference(key);
                if(!eligible())return;
                // A background re-arm may only resume a service already
                // initiated from foreground Health. Never start a new FGS here.
                if(!active()){
                    if(mode==='background'&&retainBackground&&typeof bridge.resumeWake==='function')await bridge.resumeWake(key);
                    return;
                }
                if(mode!=='in_app'){await stopAirWake();return;}
                const granted=await permissionsGranted();
                if(!alive()||!canArmWake({key,enabled:true,active:true,mode,activated,...granted}))return;
                const running=await bridge.status();
                if(!alive())return;
                if(running===mode){if(mode==='background'&&typeof bridge.resumeWake==='function')await bridge.resumeWake(key);return;}
                if(running!=='off'){await stopAirWake();if(alive()&&retries<10)schedule(500,retries+1);return;}
                await bridge.start(key,mode);
                if(!eligible()&&(!latest.current.enabled||latest.current.key!==key)){
                    if(latest.current.key===key&&latest.current.retainBackground)await suspendAirWake(account);else await stopAirWake();
                }
            }catch(err){
                if(!alive())return;
                if(err?.code==='BUSY'&&retries<10){schedule(500,retries+1);return;}
                latest.current.onError?.(err?.message||'AIR wake could not resume. Open AIR wake settings to try again.');
            }
        }
        const emitter=new NativeEventEmitter(bridge);
        async function activate(nonce=null){
            if(!alive())return;
            activated=true;pendingWake=0;pendingNonce=null;clearTimeout(timer);
            if(nonce){
                const result=await consumeAirWakeLink(account,'novahealth://air?wake='+nonce);
                if(!result||disposed||latest.current.key!==key||!latest.current.enabled||!active()){
                    activated=false;if(eligible())schedule();return;
                }
                latest.current.onWake?.(result.transcript||undefined);
            }else latest.current.onWake?.();
        }
        const wake=emitter.addListener('AirWakeDetected',forAccount=>{
            if(forAccount!==key||!eligible())return;
            if(active())activate();else pendingWake=Date.now();
        });
        const command=emitter.addListener('AirWakeCommandReady',raw=>{
            if(!eligible())return;
            try{
                const data=JSON.parse(raw);
                if(data.account!==key||!wakeNonce('novahealth://air?wake='+data.nonce))return;
                if(active())activate(data.nonce);else{pendingNonce=data.nonce;pendingWake=Date.now();}
            }catch{}
        });
        const error=emitter.addListener('AirWakeError',message=>{if(alive())latest.current.onError?.(message);});
        const pref=emitter.addListener('AirWakePreferenceChanged',changed=>{if(changed===key){pendingWake=0;pendingNonce=null;schedule();}});
        const app=AppState.addEventListener('change',state=>{
            if(state==='active'){
                if(pendingWake&&Date.now()-pendingWake<2000)activate(pendingNonce);
                else {pendingWake=0;pendingNonce=null;schedule();}
            }else {clearTimeout(timer);if(eligible()&&retainBackground)schedule();}
        });
        schedule();
        return()=>{
            disposed=true;clearTimeout(timer);wake.remove();command.remove();error.remove();pref.remove();app.remove();
            if(latest.current.key===key&&latest.current.retainBackground){if(!latest.current.enabled)suspendAirWake(account);}
            else stopAirWake();
        };
    },[key,enabled,retainBackground]);
}
const ink=()=>mineralPaint("#E7EFF0","color");
const muted=()=>mineralPaint("#AAAEC0","color");
const panel=()=>mineralPaint("#101B30","background");
const fill=()=>mineralPaint("#263238","background");
const accent=()=>mineralPaint("#346B68","background");
const labels={off:'Off',in_app:'In app'};
export function AirWakeSettings({account,enabled=true}){
    const key=keyFor(account);
    const [mode,setMode]=useState('off'),[running,setRunning]=useState('off'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[open,setOpen]=useState(false),[choice,setChoice]=useState('off');
    const [diag,setDiag]=useState(null);
    const latest=useRef(key);latest.current=key;
    const mounted=useRef(true);
    useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
    useEffect(()=>{
        setMode('off');setRunning('off');setError('');setOpen(false);setBusy(false);setDiag(null);
        if(!supported||!key)return;
        const events=new NativeEventEmitter(bridge);let live=true;
        const fetchDiag=()=>typeof bridge.diagnostics==='function'&&bridge.diagnostics(key).then(d=>{if(live)setDiag(d);}).catch(()=>{});
        const sync=()=>{bridge.preference(key).then(s=>{if(live)setMode(s);}).catch(()=>{});fetchDiag();};
        sync();bridge.status().then(s=>{if(live)setRunning(s);}).catch(()=>{});
        const sub=events.addListener('AirWakeState',s=>{if(live)setRunning(s);fetchDiag();});
        const pref=events.addListener('AirWakePreferenceChanged',changed=>{if(changed===key)sync();});
        const failure=events.addListener('AirWakeError',message=>{if(live)setError(message);fetchDiag();});
        const diagnostic=events.addListener('AirWakeDiagnostic',fetchDiag);
        const overlay=events.addListener('AirWakeOverlayChanged',changed=>{if(changed===key)fetchDiag();});
        const app=AppState.addEventListener('change',state=>{if(state==='active')fetchDiag();});
        const timer=setInterval(()=>{if(active())fetchDiag();},3500);
        return()=>{live=false;sub.remove();pref.remove();failure.remove();diagnostic.remove();overlay.remove();app.remove();clearInterval(timer);};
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
    async function bareChoice(){
        if(!key||busy||!diag||typeof bridge.setBareWake!=='function')return;
        setError('');setBusy(true);
        try{if(!await bridge.setBareWake(key,!diag.bareWake))throw Error('Could not save the wake phrase.');
          if(mounted.current&&latest.current===key)setDiag(await bridge.diagnostics(key));
        }catch(e){if(mounted.current&&latest.current===key)setError(e.message||'Could not update wake phrase');}
        finally{if(mounted.current&&latest.current===key)setBusy(false);}
    }
    async function sensitivityChoice(){
        if(!key||busy||!diag||typeof bridge.setSensitiveWake!=='function')return;
        setError('');setBusy(true);
        try{if(!await bridge.setSensitiveWake(key,!diag.sensitiveWake))throw Error('Could not save wake sensitivity.');
          if(mounted.current&&latest.current===key)setDiag(await bridge.diagnostics(key));
        }catch(e){if(mounted.current&&latest.current===key)setError(e.message||'Could not change wake sensitivity');}
        finally{if(mounted.current&&latest.current===key)setBusy(false);}
    }
    const option=(k,label,description)=><Pressable key={k} accessibilityRole="radio" accessibilityState={{selected:choice===k,disabled:busy}} disabled={busy} onPress={()=>setChoice(k)} style={{padding:14,borderRadius:14,backgroundColor:choice===k?accent():fill(),gap:5}}>
        <Text style={{color:ink(),fontWeight:'700'}}>{choice===k?'◉  ':'○  '}{label}</Text><Text style={{color:ink()}}>{description}</Text>
    </Pressable>;
    return <View style={{padding:12,gap:8}}>
        <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:12}}>
            <View style={{flex:1,gap:3}}><Text style={{color:ink(),fontWeight:'700'}}>Hey AIR / Hello AIR / Hi AIR / Wake up AIR / AIR wake up</Text>
            <Text style={{color:muted()}}>{!supported?'Wake engine not included in this build.':mode==='off'?'Wake word off':running===mode?(diag?.phase==='wake'?'Listening locally · ':'Wake enabled · ')+labels[mode]:'Saved · '+labels[mode]+' · microphone paused'}</Text></View>
            {supported&&<Pressable accessibilityRole="button" accessibilityLabel="Manage AIR wake permissions" disabled={!key} onPress={()=>{setChoice(mode);setOpen(true);setError('');}} style={{padding:12,borderRadius:12,backgroundColor:fill()}}><Text style={{color:ink(),fontWeight:'700'}}>Manage</Text></Pressable>}
        </View>
        {!!error&&!open&&<Text accessibilityLiveRegion="polite" style={{color:mineralPaint("#FFD0D4","color")}}>{error}</Text>}
        <Modal visible={open} transparent animationType="fade" onRequestClose={()=>{if(!busy)setOpen(false);}}><View style={{flex:1,justifyContent:'center',padding:18,backgroundColor:'#0009'}}><ScrollView style={{flexGrow:0,maxHeight:'96%',borderRadius:22,backgroundColor:panel()}} contentContainerStyle={{padding:18,gap:12}}>
            <Text style={{fontSize:22,fontWeight:'800',color:ink()}}>Wake word permissions</Text>
            <Text style={{color:muted()}}>Health AIR listens locally for Hey AIR, Hello AIR, Hi AIR, Wake up AIR or AIR wake up only while Health is open. For phone-wide wake use the separate VEYLQON AIR app. No wake audio is uploaded or saved. Your choice will be remembered on this device for this account.</Text>
            {option('off','Off','Stop wake listening and revoke this preference.')}
            {option('in_app','Only while Health is open','Wake AIR, listen again after each spoken reply, and automatically re-arm after silence, a sleep command or an ended conversation. A conversation is capped at eight replies or two minutes.')}
            <Text style={{color:muted()}}>Microphone and notification permissions are required. Workout control and cloud AI are separate permissions.</Text>
            {diag&&<View style={{gap:7,padding:12,borderRadius:14,backgroundColor:fill()}}>
                <Text style={{color:ink(),fontWeight:'800'}}>Optional short phrases: AIR / Wake up</Text>
                <Text style={{color:muted()}}>Allow “AIR” or “wake up” alone. Both may wake AIR accidentally in everyday conversations, including words that sound like AIR. Wake phrases only open listening; they do not execute commands. No audio is stored. Wait for the acknowledgment before speaking a command.</Text>
                <Pressable accessibilityRole="button" disabled={busy} onPress={bareChoice} style={{padding:12,borderRadius:12,backgroundColor:accent()}}><Text style={{color:ink(),fontWeight:'800'}}>{diag.bareWake?'Disable short phrases':'Enable both short phrases'}</Text></Pressable>
            </View>}
            {diag&&typeof bridge?.setSensitiveWake==='function'&&<View style={{gap:7,padding:12,borderRadius:14,backgroundColor:fill()}}>
                <Text style={{color:ink(),fontWeight:'800'}}>Experimental wake sensitivity</Text>
                <Text style={{color:muted()}}>Helps with short or softly spoken wake phrases. Ordinary speech may trigger AIR by mistake; this does not verify who is speaking. Turn it off if that happens.</Text>
                <Pressable accessibilityRole="button" disabled={busy} onPress={sensitivityChoice} style={{padding:12,borderRadius:12,backgroundColor:accent()}}><Text style={{color:ink(),fontWeight:'800'}}>{diag.sensitiveWake?'Return to standard sensitivity':'Enable enhanced wake sensitivity'}</Text></Pressable>
            </View>}
            {diag&&<View style={{gap:5,padding:12,borderRadius:14,backgroundColor:fill()}}>
                <Text style={{color:ink(),fontWeight:'800'}}>Wake engine status</Text>
                <Text style={{color:muted()}}>Engine files: {diag.assets?'Ready':'Missing'} · Microphone: {diag.microphone?'Allowed':'Denied'} · Notifications: {diag.notifications?'Allowed':'Denied'}</Text>
                <Text style={{color:muted()}}>Current phase: {diag.phase} · Offline command speech: {diag.offlineSpeech?'System supported (installed language required)':'Unavailable'}</Text>
                <Text style={{color:muted()}}>Battery restrictions: {diag.batteryExempt?'Not optimized':'Android battery optimization is active. Reopen Health if wake stops.'}</Text>
                <Text style={{color:muted()}}>Last detected wake: {diag.lastWakeMs?new Date(diag.lastWakeMs).toLocaleTimeString()+' · '+(diag.lastWakeLabel||'AIR'):'Not detected yet'}</Text>
                {!!diag.issue&&<Text style={{color:muted()}}>{diag.issue}</Text>}
            </View>}
            {!!error&&<Text accessibilityLiveRegion="polite" style={{color:mineralPaint("#FFD0D4","color")}}>{error}</Text>}
            <Pressable accessibilityRole="button" disabled={busy} onPress={apply} style={{padding:14,borderRadius:14,backgroundColor:accent()}}><Text style={{color:ink(),fontWeight:'800',textAlign:'center'}}>{busy?'Saving…':choice==='off'?'Turn off':'Allow and save'}</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={()=>setOpen(false)} style={{padding:10}}><Text style={{color:muted(),textAlign:'center'}}>Cancel</Text></Pressable>
        </ScrollView></View></Modal>
    </View>;
}
