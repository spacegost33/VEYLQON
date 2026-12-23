import {mineralPaint,mineralObject} from './theme.mjs';
import {airLanguages,detectAirLanguage} from './air-language.mjs';
import {uncertainVoice} from './air-session-state.mjs';
import React, {useEffect, useRef, useState} from 'react';
import {AppState, Platform, Pressable, Text, View} from 'react-native';
import {ExpoSpeechRecognitionModule as Recognizer, useSpeechRecognitionEvent} from 'expo-speech-recognition';
import * as Speech from 'expo-speech';

export const airVoiceSupported = Platform.OS === 'android';
let speechGeneration=0,recognitionOwner=null;
let voiceCache=[];
export async function getAirVoices(language='en'){
    try{voiceCache=await Speech.getAvailableVoicesAsync();}catch{}
    const locale=airLanguages[language]||'en-IN';
    return voiceCache.filter(v=>typeof v.identifier==='string'&&(v.language||'').toLowerCase().split('-')[0]===locale.split('-')[0]);
}
function preferredVoice(language,selected){
    const locales=(airLanguages[language]||'en-IN').split('-')[0];
    const choices=voiceCache.filter(v=>(v.language||'').toLowerCase().split('-')[0]===locales);
    return choices.find(v=>v.identifier===selected)?.identifier||choices.find(v=>/\bmale\b/i.test(v.name||'')&&!/\bfemale\b/i.test(v.name||''))?.identifier;
}
export function spokenBrand(text){return String(text).replace(/\bV[- ]?E[- ]?Y[- ]?L[- ]?Q[- ]?O[- ]?N\b/gi,'Vayl-kon');}
export function warmAirVoice(language){getAirVoices(language).catch(()=>{});}

export function speakAir(text,language=detectAirLanguage(text||'','auto'),limit=45000,selectedVoice) {
    if (!airVoiceSupported || AppState.currentState !== 'active' || !text) return Promise.resolve(false);
    const generation=++speechGeneration;
    const speech=spokenBrand(text).slice(0,3200).replace(/[*#`]/g,'');
    return new Promise(resolve=>{
        let settled=false;
        const done=ok=>{if(settled)return;settled=true;clearTimeout(timer);resolve(ok)};
        const timer=setTimeout(()=>{if(speechGeneration===generation){speechGeneration++;Speech.stop().catch(()=>{})}done(false)},limit);
        Speech.stop().then(()=>{
            if(speechGeneration!==generation||AppState.currentState!=='active'){done(false);return}
            const voice=preferredVoice(language,selectedVoice);Speech.speak(speech,{rate:0.98,language:airLanguages[language]||'en-IN',...(voice?{voice}:{}),onDone:()=>done(true),onStopped:()=>done(false),onError:()=>done(false)});
        }).catch(()=>done(false));
    });
}
export function stopAirSpeech() { speechGeneration++; if (airVoiceSupported) Speech.stop().catch(()=>{}); }

export async function downloadOfflineSpeech(language='en'){
    if(Platform.OS!=='android'||Number(Platform.Version)<33||!Recognizer.supportsOnDeviceRecognition())throw Error('Offline speech model downloads are not supported by this Android device.');
    return Recognizer.androidTriggerOfflineModelDownload({locale:airLanguages[language]||'en-IN'});
}
async function mixedOptions(language,offlineOnly){
    if(language!=='en'||!offlineOnly||Number(Platform.Version)<34)return {};
    try{
        const service='com.google.android.as';
        if(!Recognizer.getSpeechRecognitionServices().includes(service))return {};
        const {installedLocales}=await Recognizer.getSupportedLocales({androidRecognitionServicePackage:service});
        const locales=Object.values(airLanguages).filter(locale=>installedLocales.some(s=>s.toLowerCase()===locale.toLowerCase()));
        if(locales.length<2||!locales.includes('en-IN'))return {};
        return {androidRecognitionServicePackage:service,androidIntentOptions:{EXTRA_ENABLE_LANGUAGE_SWITCH:'balanced',EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES:locales}};
    }catch{return {}}
}
export function AirMic({label='Tap to speak', disabled, onTranscript, onListening, language='en',autoListen=false,beforeListen,onNoSpeech,wakeGreeting,onGreeting,hideTrigger=false,voice}) {
    const [phase,setPhase]=useState('idle'),[error,setError]=useState('');
    const current=useRef(null),alive=useRef(true),timeout=useRef(null),autoStarted=useRef(false);
    const greetingCallback=useRef(onGreeting);greetingCallback.current=onGreeting;
    const callback=useRef(onTranscript), listening=useRef(onListening), gate=useRef(beforeListen),idle=useRef(onNoSpeech);
    callback.current=onTranscript; listening.current=onListening; gate.current=beforeListen;idle.current=onNoSpeech;
    function clear() {
        clearTimeout(timeout.current);
        if(recognitionOwner===current.current)recognitionOwner=null;
        current.current=null;
        if(alive.current){setPhase('idle');listening.current?.(false);greetingCallback.current?.(false);}
    }
    function abort() {
        const capture=current.current;
        clear();
        if(capture?.started){try{Recognizer.abort();}catch{}}
    }
    useEffect(()=>{
        alive.current=true;
        const sub=AppState.addEventListener('change',state=>{
            if(state!=='active'&&current.current?.started){stopAirSpeech();abort();}
        });
        return ()=>{
            alive.current=false;sub.remove();if(current.current&&!current.current.started)stopAirSpeech();abort();
        };
    },[]);
    useEffect(()=>{if(autoListen&&airVoiceSupported&&!disabled&&!autoStarted.current){const t=setTimeout(()=>{autoStarted.current=true;listen(true)},25);return()=>clearTimeout(t);}},[autoListen,disabled]);
    useSpeechRecognitionEvent('result',event=>{
        if(current.current?.started&&event.isFinal){current.current.text=event.results[0]?.transcript?.trim()||'';current.current.uncertain=uncertainVoice(event.results);}
    });
    useSpeechRecognitionEvent('error',event=>{
        if(!current.current?.started)return;
        current.current.failed=true;current.current.noSpeech=event.error==='no-speech';
        if(!['aborted','canceled'].includes(event.error)){
            const reason=String(event.error||'unknown').replace(/[^a-z-]/gi,'').slice(0,40);
            setError(event.error==='no-speech'?'No speech heard. Say a wake phrase again.':'Speech unavailable ('+reason+'). Check AIR Permissions, the installed language and Android speech service.');
        }
    });
    useSpeechRecognitionEvent('end',()=>{
        const item=current.current;
        if(!item?.started)return;
        clear();
        if(!alive.current||AppState.currentState!=='active')return;
        if(item.noSpeech){idle.current?.();return;}
        if(item.failed)return;
        if(item.text)callback.current(item.text,{uncertain:item.uncertain===true});
        else {setError('No speech heard. Say a wake phrase again.');idle.current?.();}
    });
    async function listen(fromWake=false){
        if(phase==='listening'){abort();return;}
        if(disabled||current.current)return;
        if(recognitionOwner){setError('Another AIR voice turn is active. Wait for it to finish.');return;}
        const item={started:false,text:''};current.current=item;recognitionOwner=item;
        setError('');setPhase('permission');listening.current?.(true);
        try {
            const policy=gate.current?await gate.current():{};
            if(!alive.current||current.current!==item)return;
            if(!policy){clear();return;}
            const offlineOnly=policy.offlineOnly===true;
            if(offlineOnly&&!Recognizer.supportsOnDeviceRecognition())throw Error('Offline speech recognition is unavailable on this device. Type a command or grant Android online speech in AIR permissions.');
            if(!offlineOnly&&!Recognizer.isRecognitionAvailable())throw Error('No Android speech recognition service is available. Type instead.');
            const p=await Recognizer.requestPermissionsAsync();
            if(!alive.current||current.current!==item)return;
            if(!p.granted)throw Error('Allow microphone access in Android settings to use voice.');
            for(let i=0;i<10&&AppState.currentState!=='active';i++)await new Promise(resolve=>setTimeout(resolve,150));
            if(AppState.currentState!=='active')throw Error('Return to Health before starting voice.');
            speechGeneration++;
            await Speech.stop().catch(()=>{});
            if(!alive.current||current.current!==item||AppState.currentState!=='active'){if(current.current===item)clear();return;}
            let state=await Recognizer.getStateAsync();
            for(let attempt=0;state!=='inactive'&&attempt<8;attempt++){await new Promise(resolve=>setTimeout(resolve,250));if(!alive.current||current.current!==item||AppState.currentState!=='active'){if(current.current===item)clear();return;}state=await Recognizer.getStateAsync();}
            if(!alive.current||current.current!==item||AppState.currentState!=='active'){if(current.current===item)clear();return;}
            if(state!=='inactive')throw Error('The microphone is busy. Wait for the current voice session to finish.');
            if(fromWake===true&&wakeGreeting){
                greetingCallback.current?.(true);
                await speakAir(wakeGreeting,language,2600,voice);
                greetingCallback.current?.(false);
                if(!alive.current||current.current!==item||AppState.currentState!=='active'){if(current.current===item)clear();return;}
                await Speech.stop().catch(()=>{});
            }
            const mixed=await Promise.race([mixedOptions(language,offlineOnly),new Promise(resolve=>setTimeout(()=>resolve({}),550))]);
            if(!alive.current||current.current!==item||AppState.currentState!=='active'){if(current.current===item)clear();return;}
            item.started=true;setPhase('listening');
            Recognizer.start({lang:airLanguages[language]||'en-IN',continuous:false,interimResults:false,maxAlternatives:3,requiresOnDeviceRecognition:offlineOnly,...mixed,contextualStrings:language==='kn'?['AIR','ನನ್ನ ಓಟ ದಾಖಲಿಸು','ಓಟ ನಿಲ್ಲಿಸು','ಓಟ ಮುಂದುವರಿಸು']:language==='hi'?['AIR','मेरी दौड़ रिकॉर्ड करो','दौड़ रोक दो','दौड़ फिर शुरू करो']:['Hey AIR','Hello AIR','Hi AIR','wake up AIR','record my run','pause my run','resume my run','finish my run','open my feed','open coach','open my map']});
            timeout.current=setTimeout(()=>{
                if(current.current===item){abort();setError('Listening timed out. Say a wake phrase again.');idle.current?.();}
            },15000);
        } catch(e) {
            if(current.current===item){abort();setError(e.message||'The microphone could not start.');}
        }
    }
    if(!airVoiceSupported)return null;
    return <View style={{gap:5}}>{hideTrigger?<Text accessibilityLiveRegion="polite" style={{color:mineralPaint('#E7EFF0','color'),fontWeight:'700'}}>{phase==='listening'?'Listening…':phase==='permission'?'Preparing voice…':'Say Hey AIR, Hello AIR, Hi AIR or Wake up AIR'}</Text>:<Pressable accessibilityRole="button" accessibilityLabel={phase==='listening'?'Cancel listening':label}
        disabled={phase==='permission'||(disabled&&phase!=='listening')} onPress={()=>listen(false)}
        style={{minHeight:44,paddingHorizontal:13,paddingVertical:9,justifyContent:'center',borderRadius:18,backgroundColor:phase==='listening'?mineralPaint("#346B68","background"):mineralPaint("#17414A","background")}}>
        <Text style={{color:mineralPaint("#F8FAFF","color"),fontWeight:'800'}}>{phase==='listening'?'Listening… tap to cancel':phase==='permission'?'Opening microphone…':label}</Text>
    </Pressable>}{!!error&&<Text accessibilityLiveRegion="polite" style={{color:mineralPaint("#FFD0D4","color")}}>{error}</Text>}</View>;
}
