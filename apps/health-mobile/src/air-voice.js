import {mineralPaint,mineralObject} from './theme.mjs';
import {airLanguages,detectAirLanguage} from './air-language.mjs';
import React, {useEffect, useRef, useState} from 'react';
import {AppState, Platform, Pressable, Text, View} from 'react-native';
import {ExpoSpeechRecognitionModule as Recognizer, useSpeechRecognitionEvent} from 'expo-speech-recognition';
import * as Speech from 'expo-speech';

export const airVoiceSupported = Platform.OS === 'android';
let speechGeneration=0;
export function speakAir(text,language=detectAirLanguage(text||'','auto')) {
    if (airVoiceSupported && AppState.currentState === 'active' && text) {
        const generation=++speechGeneration;
        const speech = String(text).slice(0, 3200).replace(/[*#`]/g,'');
        Speech.stop().then(() => {
            if (speechGeneration===generation && AppState.currentState === 'active') Speech.speak(speech,{rate:0.94,language:airLanguages[language]||'en-IN'});
        }).catch(()=>{});
    }
}
export function stopAirSpeech() { speechGeneration++; if (airVoiceSupported) Speech.stop().catch(()=>{}); }

export function AirMic({label='Tap to speak', disabled, onTranscript, onListening, language='en',autoListen=false}) {
    const [phase,setPhase]=useState('idle'),[error,setError]=useState('');
    const current=useRef(null),alive=useRef(true),timeout=useRef(null);
    const callback=useRef(onTranscript), listening=useRef(onListening);
    callback.current=onTranscript; listening.current=onListening;
    function clear() {
        clearTimeout(timeout.current);
        current.current=null;
        if(alive.current){setPhase('idle');listening.current?.(false);}
    }
    function abort() {
        const capture=current.current;
        clear();
        if(capture?.started){try{Recognizer.abort();}catch{}}
    }
    useEffect(()=>{
        alive.current=true;
        const sub=AppState.addEventListener('change',state=>{
            if(state!=='active'&&current.current?.started)abort();
        });
        return ()=>{
            alive.current=false;sub.remove();abort();
        };
    },[]);
    useEffect(()=>{if(autoListen&&airVoiceSupported){const t=setTimeout(()=>listen(),350);return()=>clearTimeout(t);}},[]);
    useSpeechRecognitionEvent('result',event=>{
        if(current.current?.started&&event.isFinal)current.current.text=event.results[0]?.transcript?.trim()||'';
    });
    useSpeechRecognitionEvent('error',event=>{
        if(!current.current?.started)return;
        current.current.failed=true;
        if(!['aborted','canceled'].includes(event.error))
            setError(event.error==='no-speech'?'No speech heard. Tap to try again.':'Speech was unavailable. Try again or type instead.');
    });
    useSpeechRecognitionEvent('end',()=>{
        const item=current.current;
        if(!item?.started)return;
        clear();
        if(!alive.current||AppState.currentState!=='active'||item.failed)return;
        if(item.text)callback.current(item.text);
        else setError('No speech heard. Tap to try again.');
    });
    async function listen(){
        if(phase==='listening'){abort();return;}
        if(disabled||current.current)return;
        const item={started:false,text:''};current.current=item;
        setError('');setPhase('permission');listening.current?.(true);
        try {
            if(!Recognizer.isRecognitionAvailable())throw Error('No Android speech recognition service is available. Type instead.');
            const p=await Recognizer.requestPermissionsAsync();
            if(!alive.current||current.current!==item)return;
            if(!p.granted)throw Error('Allow microphone access in Android settings to use voice.');
            if(AppState.currentState!=='active')throw Error('Return to the app and tap the mic again.');
            speechGeneration++;
            await Speech.stop().catch(()=>{});
            if(!alive.current||current.current!==item||AppState.currentState!=='active'){if(current.current===item)clear();return;}
            const state=await Recognizer.getStateAsync();
            if(!alive.current||current.current!==item||AppState.currentState!=='active'){if(current.current===item)clear();return;}
            if(state!=='inactive')throw Error('The microphone is settling. Tap to try again.');
            item.started=true;setPhase('listening');
            Recognizer.start({lang:airLanguages[language]||'en-IN',continuous:false,interimResults:false,contextualStrings:['Hey AIR','record my run','pause my run','resume my run']});
            timeout.current=setTimeout(()=>{
                if(current.current===item){abort();setError('Listening timed out. Tap to try again.');}
            },15000);
        } catch(e) {
            if(current.current===item){abort();setError(e.message||'The microphone could not start.');}
        }
    }
    if(!airVoiceSupported)return null;
    return <View style={{gap:5}}><Pressable accessibilityRole="button" accessibilityLabel={phase==='listening'?'Cancel listening':label}
        disabled={phase==='permission'||(disabled&&phase!=='listening')} onPress={listen}
        style={{minHeight:44,paddingHorizontal:13,paddingVertical:9,justifyContent:'center',borderRadius:18,backgroundColor:phase==='listening'?mineralPaint("#346B68","background"):mineralPaint("#17414A","background")}}>
        <Text style={{color:mineralPaint("#F8FAFF","color"),fontWeight:'800'}}>{phase==='listening'?'Listening… tap to cancel':phase==='permission'?'Opening microphone…':label}</Text>
    </Pressable>{!!error&&<Text accessibilityLiveRegion="polite" style={{color:mineralPaint("#FFD0D4","color")}}>{error}</Text>}</View>;
}
