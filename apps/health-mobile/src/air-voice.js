import {mineralPaint,mineralObject} from './theme.mjs';
import {airLanguages,detectAirLanguage} from './air-language.mjs';
import {uncertainVoice,AIR_CONVERSATION_IDLE_MS,AIR_RECOGNITION_RETRIES,retryableVoiceEnd,airReplyEcho} from './air-session-state.mjs';
import React, {useEffect, useRef, useState} from 'react';
import {AppState, Platform, NativeModules, NativeEventEmitter, Pressable, Text, View} from 'react-native';
import {ExpoSpeechRecognitionModule as Recognizer, useSpeechRecognitionEvent} from 'expo-speech-recognition';
import * as Speech from 'expo-speech';

export const airVoiceSupported = Platform.OS === 'android';
let speechGeneration=0,recognitionOwner=null,lastSpeechEnd=0,lastSpeechText='';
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
        const done=ok=>{if(settled)return;settled=true;if(ok){lastSpeechEnd=Date.now();lastSpeechText=speech;}clearTimeout(timer);resolve(ok)};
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
export function AirMic({label='Tap to speak', disabled, onTranscript, onListening, language='en',autoListen=false,autoToken=1,captureAllowed=true,beforeListen,onNoSpeech,onCaptureFailure,onReady,wakeGreeting,onGreeting,hideTrigger=false,voice}) {
    const [phase,setPhase]=useState('idle'),[error,setError]=useState('');
    const current=useRef(null),alive=useRef(true),timeout=useRef(null),retryTimer=useRef(null),autoStarted=useRef(null);
    const greetingCallback=useRef(onGreeting),readyCallback=useRef(onReady);greetingCallback.current=onGreeting;readyCallback.current=onReady;
    const callback=useRef(onTranscript), listening=useRef(onListening), gate=useRef(beforeListen),idle=useRef(onNoSpeech),failure=useRef(onCaptureFailure);
    callback.current=onTranscript; listening.current=onListening; gate.current=beforeListen;idle.current=onNoSpeech;failure.current=onCaptureFailure;
    function clear() {
        clearTimeout(timeout.current);clearTimeout(retryTimer.current);readyCallback.current?.(false);
        if(recognitionOwner===current.current)recognitionOwner=null;
        current.current=null;
        if(alive.current){setPhase('idle');listening.current?.(false);greetingCallback.current?.(false);}
    }
    function abort() {
        const capture=current.current;
        if(capture?.ownerAccount){try{NativeModules?.AirOwnerVoice?.cancelCapture(capture.ownerAccount).catch(()=>{})}catch{};if(!capture.started)stopAirSpeech();clear();return}
        if(!capture?.started){clear();return}
        // Discard late results before stopping, but keep wake blocked until the
        // platform recognizer has released the microphone (bounded fallback).
        clearTimeout(timeout.current);clearTimeout(retryTimer.current);readyCallback.current?.(false);current.current=null;
        try{Recognizer.abort()}catch{}
        const release=async()=>{
            for(let i=0;i<10;i++){
                try{if(await Recognizer.getStateAsync()==='inactive')break}catch{break}
                await new Promise(resolve=>setTimeout(resolve,100));
            }
            if(recognitionOwner===capture)recognitionOwner=null;
            if(alive.current&&!current.current){setPhase('idle');listening.current?.(false);greetingCallback.current?.(false)}
        };
        release();
    }
    useEffect(()=>{
        alive.current=true;
        const sub=AppState.addEventListener('change',state=>{
            if(state!=='active'&&current.current){if(!current.current.started)stopAirSpeech();abort();}
        });
        return ()=>{
            alive.current=false;sub.remove();if(current.current&&!current.current.started)stopAirSpeech();abort();
        };
    },[]);
    useEffect(()=>{
        if(!captureAllowed&&current.current){if(!current.current.started)stopAirSpeech();abort()}
    },[captureAllowed]);
    // A new token means another one-shot recognizer turn, not a continuous
    // microphone. It is opened only after the previous spoken reply finishes.
    useEffect(()=>{
        if(autoListen&&captureAllowed&&airVoiceSupported&&!disabled&&autoStarted.current!==autoToken){
            const t=setTimeout(()=>{autoStarted.current=autoToken;listen(true)},25);
            return()=>clearTimeout(t)
        }
    },[autoListen,autoToken,captureAllowed,disabled]);
    useEffect(()=>{
        if(!NativeModules?.AirOwnerVoice||typeof NativeEventEmitter!=='function')return;
        const sub=new NativeEventEmitter(NativeModules.AirOwnerVoice).addListener('OwnerVoiceCommandReady',event=>{
            if(current.current?.ownerAccount===event.account&&AppState.currentState==='active'){setPhase('listening');readyCallback.current?.(true);setError('')}
        });
        return()=>sub.remove();
    },[]);
    useSpeechRecognitionEvent('start',()=>{
        const item=current.current;
        if(item?.started&&!item.ownerAccount){item.ready=true;setPhase('listening');readyCallback.current?.(true);setError('')}
    });
    useSpeechRecognitionEvent('result',event=>{
        if(current.current?.started&&!current.current.ownerAccount&&event.isFinal){current.current.text=event.results[0]?.transcript?.trim()||'';current.current.uncertain=uncertainVoice(event.results);}
    });
    useSpeechRecognitionEvent('error',event=>{
        const item=current.current;
        if(!item?.started||item.ownerAccount)return;
        item.reason=String(event.error||'unknown').replace(/[^a-z-]/gi,'').slice(0,40);
        // End is emitted after Android destroys the recognizer. Do not release
        // ownership, or restart the keyword detector, until then.
    });
    async function startPlatform(item){
        if(!alive.current||current.current!==item||AppState.currentState!=='active')return;
        try{
            let state=await Recognizer.getStateAsync();
            for(let i=0;state!=='inactive'&&i<12;i++){
                await new Promise(resolve=>setTimeout(resolve,150));
                if(!alive.current||current.current!==item||AppState.currentState!=='active')return;
                state=await Recognizer.getStateAsync();
            }
            if(!alive.current||current.current!==item||AppState.currentState!=='active')return;
            if(state!=='inactive'){handlePlatformEnd(item,'busy');return}
            item.started=true;item.ready=false;item.reason=null;item.text='';item.uncertain=false;
            setPhase('preparing');readyCallback.current?.(false);
            Recognizer.start(item.options);
        }catch(e){if(current.current===item){item.started=false;handlePlatformEnd(item,'audio-capture')}}
    }
    function handlePlatformEnd(item,reason){
        if(current.current!==item||!alive.current||AppState.currentState!=='active')return;
        item.started=false;readyCallback.current?.(false);
        if(retryableVoiceEnd(reason)){
            // Retain this same permission and turn throughout its single 15s
            // idle window. A short OEM no-match must not put Silk to sleep.
            setPhase('preparing');setError('Waiting for Android speech recognition. I am still here.');
            if(item.retries<AIR_RECOGNITION_RETRIES){
                const delay=Math.min(1600,400+item.retries*250);item.retries++;
                retryTimer.current=setTimeout(()=>startPlatform(item),delay);
            }
            return; // original bounded timeout remains armed, including if retry limit reached
        }
        const message=reason==='language-not-supported'?'Speech language unavailable. Download your offline speech language in AIR Permissions, or explicitly allow Android online speech.':'Android speech unavailable ('+reason+'). Check AIR Permissions and the Android speech service.';
        clear();setError(message);failure.current?.(message);
    }
    useSpeechRecognitionEvent('end',()=>{
        const item=current.current;
        if(!item?.started||item.ownerAccount)return;
        if(!alive.current||AppState.currentState!=='active'){clear();return;}
        if(item.text&&!item.reason){
            const {text,uncertain}=item;
            if(Date.now()-lastSpeechEnd<10000&&airReplyEcho(text,lastSpeechText)){
                handlePlatformEnd(item,'empty');return;
            }
            clear();callback.current(text,{uncertain:uncertain===true});return;
        }
        handlePlatformEnd(item,item.reason||'empty');
    });
    async function listen(fromWake=false){
        if(phase==='listening'){abort();return;}
        if(disabled||!captureAllowed||current.current)return;
        if(recognitionOwner){setError('Another AIR voice turn is active. Wait for it to finish.');failure.current?.();return;}
        const item={started:false,text:'',retries:0};current.current=item;recognitionOwner=item;
        setError('');setPhase('permission');listening.current?.(true);
        try {
            const policy=gate.current?await gate.current():{};
            if(!alive.current||current.current!==item)return;
            if(!policy){clear();failure.current?.();return;}
            const offlineOnly=policy.offlineOnly===true;
            const owner=policy.ownerAccount;
            if(owner&&!NativeModules?.AirOwnerVoice)throw Error('Owner voice unavailable. No voice command will be executed.');
            if(!owner&&offlineOnly&&!Recognizer.supportsOnDeviceRecognition())throw Error('Offline speech recognition is unavailable on this device. Type a command or grant Android online speech in AIR permissions.');
            if(!owner&&!offlineOnly&&!Recognizer.isRecognitionAvailable())throw Error('No Android speech recognition service is available. Type instead.');
            let p=typeof Recognizer.getPermissionsAsync==='function'?await Recognizer.getPermissionsAsync():null;
            if(!p?.granted)p=await Recognizer.requestPermissionsAsync();
            if(!alive.current||current.current!==item)return;
            if(!p.granted)throw Error('Allow microphone access in Android settings to use voice.');
            for(let i=0;i<10&&AppState.currentState!=='active';i++)await new Promise(resolve=>setTimeout(resolve,150));
            if(AppState.currentState!=='active')throw Error('Return to Health before starting voice.');
            speechGeneration++;
            await Speech.stop().catch(()=>{});
            if(!alive.current||current.current!==item||AppState.currentState!=='active'){if(current.current===item)clear();return;}
            // Some OEM audio paths still emit the end of the TTS phrase
            // briefly after Android reports completion. Wait a short bounded
            // interval before every follow-up and confirmation capture.
            const settle=Math.max(0,Math.min(350,350-(Date.now()-lastSpeechEnd)));
            if(settle)await new Promise(resolve=>setTimeout(resolve,settle));
            if(!alive.current||current.current!==item||AppState.currentState!=='active')return;
            if(fromWake===true&&wakeGreeting){
                greetingCallback.current?.(true);
                await speakAir(owner?'Hello, sir. Please say a full command.':wakeGreeting.replace(/I’m listening|I'm listening/i,"I'm here"),language,2600,voice);
                greetingCallback.current?.(false);
                if(!alive.current||current.current!==item||AppState.currentState!=='active'){if(current.current===item)clear();return;}
                await Speech.stop().catch(()=>{});
                // Let the speaker and Android audio focus settle after TTS.
                await new Promise(resolve=>setTimeout(resolve,300));
                if(!alive.current||current.current!==item||AppState.currentState!=='active')return;
            }
            if(owner){
                item.ownerAccount=owner;item.started=true;setPhase('preparing');
                readyCallback.current?.(false);
                const result=await NativeModules.AirOwnerVoice.captureCommand(owner,language==='en'?'auto':language);
                if(!alive.current||current.current!==item||AppState.currentState!=='active')return;
                if(result?.status==='verified'&&typeof result.text==='string'&&result.text.trim()){
                    clear();callback.current(result.text,{uncertain:false,ownerVerified:true});return;
                }
                const reason=result?.status==='voice_mismatch'?'Voice mismatch. No command executed.':result?.status==='insufficient_audio'?'Voice was too short or unclear. No command executed.':result?.status==='not_enrolled'?'Enroll your voice and import the owner-model pack before speaking.':'Owner voice could not be verified. No command executed.';
                setError(reason);
                if(result?.status!=='cancelled')await speakAir(reason,language,3500,voice);
                if(current.current===item){clear();failure.current?.(reason)}
                return;
            }
            const mixed=await Promise.race([mixedOptions(language,offlineOnly),new Promise(resolve=>setTimeout(()=>resolve({}),550))]);
            if(!alive.current||current.current!==item||AppState.currentState!=='active'){if(current.current===item)clear();return;}
            item.options={lang:airLanguages[language]||'en-IN',continuous:false,interimResults:false,maxAlternatives:3,requiresOnDeviceRecognition:offlineOnly,...mixed,contextualStrings:language==='kn'?['AIR','ನನ್ನ ಓಟ ದಾಖಲಿಸು','ನನ್ನ ನಡಿಗೆ ದಾಖಲಿಸು','ಸೈಕ್ಲಿಂಗ್ ಪ್ರಾರಂಭಿಸು','ಓಟ ನಿಲ್ಲಿಸು','ಓಟ ಮುಂದುವರಿಸು']:language==='hi'?['AIR','मेरी दौड़ रिकॉर्ड करो','वॉक शुरू करो','साइक्लिंग शुरू करो','दौड़ रोक दो','दौड़ फिर शुरू करो']:['Hey AIR','Hello AIR','Hi AIR','wake up AIR','go to sleep','stop listening','record my run','start walking activity','record my walk','start cycling','start hiking','pause my activity','resume my activity','finish my activity','pause my run','resume my run','finish my run','open my feed','open coach','open my map']};
            timeout.current=setTimeout(()=>{
                if(current.current===item){abort();setError('Listening timed out. Say a wake phrase again.');idle.current?.();}
            },AIR_CONVERSATION_IDLE_MS);
            await startPlatform(item);
        } catch(e) {
            if(current.current===item){abort();setError(e.message||'The microphone could not start.');failure.current?.(e.message||'The microphone could not start.');}
        }
    }
    if(!airVoiceSupported)return null;
    return <View style={{gap:5}}>{hideTrigger?<Text accessibilityLiveRegion="polite" style={{color:mineralPaint('#E7EFF0','color'),fontWeight:'700'}}>{phase==='listening'?'Listening…':(phase==='permission'||phase==='preparing')?'Preparing voice…':'Say Hey AIR, Hello AIR, Hi AIR or Wake up AIR'}</Text>:<Pressable accessibilityRole="button" accessibilityLabel={phase==='listening'?'Cancel listening':label}
        disabled={!captureAllowed||(phase==='permission'||phase==='preparing')||(disabled&&phase!=='listening')} onPress={()=>listen(false)}
        style={{minHeight:44,paddingHorizontal:13,paddingVertical:9,justifyContent:'center',borderRadius:18,backgroundColor:phase==='listening'?mineralPaint("#346B68","background"):mineralPaint("#17414A","background")}}>
        <Text style={{color:mineralPaint("#F8FAFF","color"),fontWeight:'800'}}>{phase==='listening'?'Listening… tap to cancel':(phase==='permission'||phase==='preparing')?'Opening microphone…':label}</Text>
    </Pressable>}{!!error&&<Text accessibilityLiveRegion="polite" style={{color:mineralPaint("#FFD0D4","color")}}>{error}</Text>}</View>;
}
