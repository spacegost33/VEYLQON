import {mineralPaint,mineralObject} from './theme.mjs';
import {Linking} from 'react-native';
import {localAirTime,airTime,detectAirLanguage,actionPrompt,normalizeVoiceCommand} from './air-language.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {Alert, AppState, Modal, ScrollView, Pressable, StyleSheet, Switch, Text, TextInput, View} from 'react-native';
import {airIntent,invokeAir} from './air-core.mjs';
import {AirMic,speakAir,stopAirSpeech} from './air-voice';

export default function AirPanel({account,handlers,close,request,activation=0}) {
    const [allowed,allow]=useState(false),[text,setText]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[listening,setListening]=useState(false);
    const live=useRef(true),inFlight=useRef(false);
    const [language,setLanguage]=useState('en'),[providers,setProviders]=useState([]),[provider,setProvider]=useState(''),[cloudConsent,setCloudConsent]=useState(false);
    const ask=message=>new Promise(resolve=>Alert.alert('AIR',message,[{text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:'Confirm',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));
    useEffect(()=>{request('/api/ai/providers').then(list=>{if(live.current){const available=Array.isArray(list)?list.filter(p=>p.available):[];setProviders(available);setProvider(available[0]?.id||'');}}).catch(()=>{});},[]);

    useEffect(()=>{
        live.current=true;
        const sub=AppState.addEventListener('change',s=>{if(s!=='active')stopAirSpeech();});
        return()=>{live.current=false;sub.remove();stopAirSpeech();};
    },[]);
    async function run(raw){
        if(inFlight.current||!live.current||AppState.currentState!=='active')return;
        raw=normalizeVoiceCommand(raw);
        setText(raw.slice(0,1200));
        if(!raw){setMessage('How can I help?');return;}
        let id=airIntent(raw),replyLanguage=detectAirLanguage(raw,'auto');
        const report=(text,lang=replyLanguage)=>{if(live.current){setMessage(text);speakAir(text,lang);}};
        if(localAirTime(raw)){report(airTime(replyLanguage));return;}
        inFlight.current=true;setBusy(true);setMessage('');
        try{
            if(!id){
                if(!cloudConsent||!provider)throw Error('Enable AI understanding and choose a provider for more flexible questions.');
                const parsed=await request('/api/ai/air-intent','POST',{text:raw,provider,consent:true,language:language==='en'?'auto':language});
                if(!live.current||AppState.currentState!=='active')return;
                id=parsed.action;replyLanguage=parsed.language;
                if(id==='time.now'){report(airTime(replyLanguage));return;}
                if(id==='answer'||id==='clarify'){report(parsed.reply,replyLanguage);return;}
                if(id.startsWith('health.run.')){
                    if(!allowed)throw Error('Allow AIR to control workouts for this session first.');
                    const prompt=actionPrompt(id,replyLanguage);
                    if(!prompt||!await ask(prompt)){report('No action taken.','en');return;}
                    if(!live.current||AppState.currentState!=='active')return;
                }
            }
            if(id==='life.capture'){report('Use VEYLQON Life OS on the web to review a task or reminder draft.','en');return;}
            if(id==='life.plan.open'){try{await Linking.openURL('novax://air-day-plan');close();}catch{report('Install or update VEYLQON Life OS to plan your day.','en');}return;}
            const result=await invokeAir(id,{account,grants:new Set(allowed?['health.recordWorkout']:[]),handlers});
            if(live.current&&result){setMessage(result);speakAir(result);}
        } catch(e){
            if(live.current){setMessage(e.message||'AIR couldn’t complete that action.');}
        } finally {inFlight.current=false;if(live.current)setBusy(false);}
    }
    return <Modal transparent animationType="slide" onRequestClose={()=>{if(!inFlight.current)close();}}>
        <View style={styles().overlay}><ScrollView style={{maxHeight:'96%'}} contentContainerStyle={styles().sheet} keyboardShouldPersistTaps="handled">
            <View style={styles().row}><Text style={styles().title}>VEYLQON AIR</Text><Pressable disabled={busy} onPress={close} accessibilityRole="button" style={styles().button}><Text style={styles().text}>Close</Text></Pressable></View>
            <Text style={styles().text}>Tap the mic and say “Hey AIR, record my run.” AIR listens only during a microphone turn. Android’s recognition service may process your audio.</Text>
            <View style={styles().row}><Text style={[styles().text,{flex:1}]}>Allow AIR to start, pause or resume my run until I close this panel.</Text><Switch accessibilityLabel="Allow AIR workout control for this session" disabled={listening||busy} value={allowed} onValueChange={allow}/></View>
            <Text style={styles().text}>Spoken language</Text>
            <View style={styles().row}>{Object.entries({en:'English / mixed',kn:'ಕನ್ನಡ',hi:'हिन्दी'}).map(([k,label])=><Pressable key={k} disabled={busy||listening} onPress={()=>setLanguage(k)} accessibilityRole="button" accessibilityState={{selected:language===k}} style={[styles().button,language===k&&{backgroundColor:mineralPaint("#346B68","background")}]}><Text style={styles().text}>{label}</Text></Pressable>)}</View>
            <Text style={styles().text}>AI understanding provider</Text>
            <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{providers.map(p=><Pressable key={p.id} disabled={busy||listening} onPress={()=>{setProvider(p.id);setCloudConsent(false);}} accessibilityRole="button" accessibilityState={{selected:provider===p.id}} style={[styles().button,provider===p.id&&{backgroundColor:mineralPaint("#346B68","background")}]}><Text style={styles().text}>{p.id}</Text></Pressable>)}</View>
            <View style={styles().row}><Text style={[styles().text,{flex:1}]}>Allow AIR to send requests it cannot understand locally to this provider.</Text><Switch accessibilityLabel="AI understanding permission" disabled={busy||listening||!provider} value={cloudConsent} onValueChange={setCloudConsent}/></View>
            <AirMic autoListen={activation>0} language={language} disabled={busy} onListening={setListening} onTranscript={run}/>
            <TextInput accessibilityLabel="Type an AIR command" style={styles().input} placeholder="Or type a command" placeholderTextColor={mineralPaint("#ADC2D4","color")} value={text} onChangeText={setText} maxLength={1200} editable={!busy&&!listening} onSubmitEditing={()=>{if(!listening)run(text);}}/>
            <View style={styles().row}><Pressable accessibilityRole="button" disabled={busy||listening||!text.trim()} style={styles().button} onPress={()=>run(text)}><Text style={styles().text}>Run command</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy||listening} style={styles().button} onPress={()=>run('open coach')}><Text style={styles().text}>Talk to coach</Text></Pressable></View>
            <Text style={styles().text} accessibilityLiveRegion="polite">{busy?'Working…':message}</Text>
        </ScrollView></View>
    </Modal>;
}
const styles=mineralObject(()=>(StyleSheet.create({overlay:{flex:1,backgroundColor:mineralPaint("#02060FC0","background"),justifyContent:'flex-end',padding:12},sheet:{backgroundColor:mineralPaint("#101B30","background"),borderRadius:22,padding:16,gap:12,borderWidth:1,borderColor:mineralPaint("#6F9C98","border")},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},title:{fontSize:23,fontWeight:'900',color:mineralPaint("#E7EFF0","color")},text:{color:mineralPaint("#F5F7FF","color"),lineHeight:19},button:{minHeight:44,justifyContent:'center',paddingHorizontal:12,borderRadius:13,backgroundColor:mineralPaint("#263257","background")},input:{color:mineralPaint("#F5F7FF","color"),borderRadius:14,borderWidth:1,borderColor:mineralPaint("#407287","border"),padding:10}})));
