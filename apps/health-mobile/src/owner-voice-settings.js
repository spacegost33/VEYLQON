import React,{useEffect,useRef,useState} from 'react';
import {AppState,NativeModules,NativeEventEmitter,PermissionsAndroid,Platform,Pressable,Text,View,Alert} from 'react-native';
import {initialVoicePrompt,initialVoiceDisclosure,canStartOwnerSetup,prepareOwnerVoiceModels} from './owner-voice-enrollment.mjs';

const bridge=NativeModules.AirOwnerVoice;
export async function setOwnerVoiceAccount(account){if(bridge)await bridge.setAccount(account||'')}
export async function ownerVoicePolicy(account){
    if(!account)return {enabled:false};
    if(!bridge)throw Error('Owner-voice policy unavailable in this build. Install the wake-enabled AIR build before using voice.');
    // Never fall back to a general recognizer if the owner policy cannot be read.
    if(!await bridge.setAccount(account))throw Error('Owner voice account could not be activated.');
    const status=await bridge.status(account);
    if(!status||typeof status.enabled!=='boolean')throw Error('Owner voice policy unavailable. Try again.');
    return status;
}
export const ownerVoiceModule=bridge;
const consent=(title,message)=>new Promise(resolve=>Alert.alert(title,message,[{text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:'Continue',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));
const resultCopy={
    downloaded:'Owner voice models verified and installed.',download_failed:'Could not download or verify the model. Connect to the internet and retry. An existing verified pack was not replaced.',download_storage:'Free at least 170 MB of internal storage and try again.',saved:'Owner voice preference saved.',revoked:'Voice template deleted.',imported:'Verified local models imported.',enrolled:'Voice template saved privately. You can now test Owner voice.',
    enrolled_required:'Voice template saved and required for every spoken command. This is an experimental filter.',
    enrolled_not_required:'Voice template saved, but owner requirement was not enabled. Enable it explicitly before using owner-only commands.',
    microphone_required:'Allow microphone access in Android to record your owner voice.',credential_required:'Confirm your device PIN/biometric before changing the voice profile.',
    voice_mismatch:'Voice mismatch. No template was saved.',
    insufficient_audio:'Voice sample was too short or unclear. Try a longer phrase in a quiet room.',
    unavailable:'Owner voice models are unavailable or did not pass validation. Standard voice is not used if Owner voice is required.',
    cancelled:'Cancelled.',not_enrolled:'Enroll your voice first.'
};
/** Shared settings view, account bound. Parent has already set the native account. */
export default function OwnerVoiceSettings({account,stopWake,resumeWake,disabled=false,mandatory=false,guided=false,initialCommands=false,language='en',autoStartToken=null,onAutoStartConsumed,onEnrollmentResult,speakPrompt,colors:{text='#eef1e8',muted='#c2cfc0',button='#526a58'}={}}){
    const [status,setStatus]=useState(null),[step,setStep]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[downloadProgress,setDownloadProgress]=useState(null);
    const guidedQuestions=['What do you enjoy doing in your free time?','What would you like to get done today?','Tell me about something you learned recently.','Tell me what you are looking forward to tomorrow.'];
    const alive=useRef(true),operation=useRef(false),latest=useRef(account),consumedToken=useRef(null);
    const mode=useRef({guided:false,initial:false,language:'en'}),speaker=useRef(speakPrompt);
    latest.current=account;speaker.current=speakPrompt;
    const choosePrompt=n=>mode.current.initial?initialVoicePrompt(mode.current.language,n):guidedQuestions[n-1];

    const refresh=async()=>{if(!account||!bridge)return;try{const v=await ownerVoicePolicy(account);if(alive.current&&latest.current===account)setStatus(v)}catch(e){if(alive.current)setMessage(e.message)}};
    useEffect(()=>{
        alive.current=true;setStatus(null);setStep(0);setBusy(false);setMessage('');setDownloadProgress(null);
        if(!bridge||!account)return()=>{alive.current=false};
        refresh();
        const sub=new NativeEventEmitter(bridge).addListener('OwnerVoiceEnrollmentStep',e=>{if(alive.current&&e.account===latest.current){setStep(e.step);
          if(!mode.current.guided){setMessage('Read the sample sentence aloud after pressing Record.');return}
          if(e.step===5){setMessage(mode.current.initial?'Your independent voice sample matched. Review, save and require your profile.':'Your independent voice sample matched. Review and confirm your profile.');return}
          (async()=>{try{
            setMessage(mode.current.initial?'AIR is showing a practice command…':'AIR is asking a question…');
            await speaker.current?.(mode.current.initial?
              ('For voice practice, say the following or use your own words. '+choosePrompt(e.step)):choosePrompt(e.step));
            if(!alive.current||latest.current!==e.account||!operation.current)return;
            setMessage(mode.current.initial?'Listening to practice only. Speak naturally for a few seconds. No command runs.':'Listening. Answer naturally for a few seconds.');
            if(!await bridge.recordEnrollmentStep(e.account,e.step))setMessage('Your voice learning session ended. Start again.');
          }catch(error){setMessage(error.message||'Voice prompt could not start.');bridge.cancelCapture(e.account).catch(()=>{})}})();
        }});
        const downloadSub=new NativeEventEmitter(bridge).addListener('OwnerVoiceDownloadProgress',e=>{
            if(alive.current&&operation.current&&e.account===latest.current&&Number.isFinite(e.receivedBytes)&&Number.isFinite(e.totalBytes)&&e.totalBytes>0&&e.receivedBytes>=0&&e.receivedBytes<=e.totalBytes){
                setDownloadProgress(Math.floor(e.receivedBytes*100/e.totalBytes));
            }
        });
        const app=AppState.addEventListener('change',state=>{if(state==='active')refresh()});
        return()=>{alive.current=false;sub.remove();downloadSub.remove();app.remove();if(operation.current){bridge.cancelCapture(account).catch(()=>{});operation.current=false;}};
    },[account]);
    async function work(fn){
        if(disabled||busy||operation.current||!account||!bridge||AppState.currentState!=='active')return;
        setBusy(true);operation.current=true;setMessage('');setDownloadProgress(null);
        try{
            await stopWake?.();
            const r=await fn();if(!alive.current||latest.current!==account)return;
            setMessage(resultCopy[r?.status]|| (r===true?'Saved.':'Operation unavailable.'));
            await refresh();return r
        }catch(e){if(alive.current&&latest.current===account)setMessage(e.message||'Could not complete voice setup.')}
        finally{
            operation.current=false;
            if(alive.current&&latest.current===account){setStep(0);setBusy(false);setDownloadProgress(null);await resumeWake?.();}
        }
    }
    async function enrollVoice(){
        if(!canStartOwnerSetup({account,status,busy:busy||operation.current,disabled,foreground:AppState.currentState==='active'}))return;
        // Snapshot the chosen mode for every native prompt until the single
        // session ends, even if the settings screen's props change.
        mode.current={guided:guided||initialCommands,initial:initialCommands,language};
        const r=await work(async()=>{
            const isCurrent=()=>alive.current&&latest.current===account&&operation.current&&AppState.currentState==='active';
            const prepared=await prepareOwnerVoiceModels({account,status,isCurrent,
                confirmDownload:()=>consent('Prepare owner voice (about 133 MB)','Download the fixed research voice-matching and speech-recognition model files directly from their public GitHub and Hugging Face sources. Wi-Fi is recommended. AIR verifies every file before installing it privately. No voice, account credentials or recordings are sent. You can cancel. These models are for private research; not production biometric authentication.'),
                download:typeof bridge.downloadModelPack==='function'?async subject=>{
                    setDownloadProgress(0);setMessage('Downloading owner voice models…');
                    const r=await bridge.downloadModelPack(subject);
                    if(isCurrent())setDownloadProgress(null);
                    return r;
                }:undefined,refresh:ownerVoicePolicy});
            if(prepared.status!=='ready')return prepared;
            if(!isCurrent())return {status:'cancelled'};
            setStatus(prepared.modelStatus);
            if(!status.packReady)setMessage('Models verified. Ready to record your voice.');
            // The independent recording consent and device credential are unchanged.
            const text=initialCommands?initialVoiceDisclosure():(guided?'Answer three ordinary questions and one independent voice test. AIR learns during this explicitly approved session, then asks before saving your profile. ':'Record three explicit example phrases. ')+'AIR saves only an encrypted numerical template on this device. No recordings are saved or shared. Android will ask you to confirm your device credentials. Offer consent only if this is your voice and device.';
            if(!await consent(initialCommands?'Record my owner voice?':'Owner voice enrollment',text))return {status:'cancelled'};
            if(!alive.current||latest.current!==account||!operation.current||AppState.currentState!=='active')return {status:'cancelled'};
            if(Platform.OS!=='android')return {status:'unavailable'};
            if(!await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)){
                const granted=await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
                if(granted!==PermissionsAndroid.RESULTS.GRANTED)return {status:'microphone_required'};
            }
            if(!isCurrent())return {status:'cancelled'};
            if(initialCommands){
                if(typeof bridge.enrollInitialCommands!=='function')return {status:'unavailable'};
                return bridge.enrollInitialCommands(account);
            }
            return guided?bridge.enrollConversation(account):bridge.enroll(account);
        });
        if(alive.current&&latest.current===account&&r)onEnrollmentResult?.(r.status);
    }
    // A parent may pass a fresh token ONLY after the signed-in user explicitly
    // taps "learn from my first commands". The consent dialog and device
    // credential are still required. Neither mounting nor skipping starts it.
    useEffect(()=>{
        if(!initialCommands||autoStartToken==null||consumedToken.current===autoStartToken
          ||!canStartOwnerSetup({account,status,busy:busy||operation.current,disabled,foreground:AppState.currentState==='active'})
          ||status?.status==='enrolled')return;
        consumedToken.current=autoStartToken;
        onAutoStartConsumed?.(autoStartToken);
        enrollVoice();
    },[account,status?.available,status?.packReady,status?.status,autoStartToken,disabled,busy,initialCommands]);
    const Btn=(label,onPress,off=false)=><Pressable accessibilityRole="button" disabled={disabled||off} onPress={onPress} style={{padding:11,borderRadius:12,backgroundColor:button,opacity:(disabled||off)?0.5:1}}><Text style={{color:'#fff',fontWeight:'700'}}>{label}</Text></Pressable>;
    if(!bridge)return null;
    const samples=['My voice is my own. I am setting up VEYLQON AIR to recognize me.','Hello AIR, today I am testing the voice assistant on this device.','I can speak naturally and ask AIR to help with everyday tasks.'];
    return <View style={{gap:9,padding:10}}>
      <Text style={{color:text,fontSize:18,fontWeight:'700'}}>Owner voice (experimental)</Text>
      <Text style={{color:muted}}>Voice profiles are private to your signed-in account and this installation. AIR verifies the audio of each command, not merely the wake word. This experimental voice filter requires at least 2 GB of Android-reported RAM, 650 MB currently available, and no low-memory warning. It is not secure biometric authentication; recordings and synthetic voices may fool it. Protected actions still require device unlock and separate confirmations.</Text>
      {!account?<Text style={{color:muted}}>Connect a VEYLQON account before enrolling your own voice.</Text>:<>
       <Text style={{color:text}}>{status?.enabled?'Owner voice required · unavailable or mismatched voices cannot run commands':mandatory?'Voice commands blocked until you enroll and require your voice':'Owner voice not required'}</Text>
       {!status?.available?<><Text style={{color:muted}}>This standard release does not include the experimental model configuration. A separately labeled owner-test build is required.</Text>{status?.enabled&&Btn('Turn off owner voice requirement',()=>work(async()=>{if(!await consent('Turn off owner voice?','Other voices may be able to use granted commands. Confirm this change.'))return {status:'cancelled'};return bridge.setEnabled(account,false)}),busy)}</>:<>
        <Text style={{color:muted}}>Models: {status.packReady?'Verified pack installed':'Not installed · AIR can prepare them during setup.'} · Profile: {status.status==='enrolled'?'enrolled':status.status==='enrollment_invalid'?'invalid':'not enrolled'}</Text>
        {downloadProgress!==null&&<View style={{gap:5}}><Text accessibilityLiveRegion="polite" style={{color:muted}}>Preparing local models · {downloadProgress}%</Text><View accessibilityRole="progressbar" accessibilityValue={{min:0,max:100,now:downloadProgress}} style={{height:6,backgroundColor:'#484848',borderRadius:3,overflow:'hidden'}}><View style={{height:6,width:`${downloadProgress}%`,backgroundColor:button}}/></View></View>}
        {status.packReady&&Btn('Verify or repair local models',()=>work(async()=>{if(typeof bridge.downloadModelPack!=='function'||!await consent('Repair owner voice models?','Download the same reviewed public model files again (about 133 MB) and verify them before replacement. Existing valid models remain if the download fails. Command Mode is disarmed while preparing models.'))return {status:'cancelled'};if(!alive.current||latest.current!==account||!operation.current||AppState.currentState!=='active')return {status:'cancelled'};setDownloadProgress(0);return bridge.downloadModelPack(account)}),busy)}
        {initialCommands&&<Text style={{color:muted}}>Practice four natural commands once, with your consent. They are for voice matching only; nothing is executed or automatically recorded from later conversations.</Text>}
        {Btn(status.status==='enrolled'?'Replace voice template':initialCommands?'Record my owner voice':guided?'Learn my voice':'Set up my voice',enrollVoice,busy)}
        {step>0&&<View style={{gap:8,padding:10}}>
          <Text style={{color:text,fontWeight:'700'}}>{mode.current.guided?(step===5?'Voice test passed':step===4?'Independent voice test':mode.current.initial?'Practice command · '+step+' of 3':'Speak naturally · '+step+' of 3'):'Voice sample '+step+' of 3'}</Text>
          <Text style={{color:text}}>{mode.current.guided?(step===5?(mode.current.initial?'Save this encrypted local profile and require matching voice for future commands?':'Save this local encrypted profile?'):choosePrompt(step)):samples[step-1]||'Speak naturally for at least three seconds.'}</Text>
          {(!mode.current.guided||step===5)&&Btn(mode.current.initial?'Confirm, save and require my voice':mode.current.guided?'Confirm and save profile':'Record this sample',async()=>{try{if(await bridge.recordEnrollmentStep(account,step)){setStep(0);setMessage('Listening / checking your sample…')}}catch(e){setMessage(e.message)}},false)}
        </View>}
        {busy&&Btn('Cancel owner voice setup',()=>bridge.cancelCapture(account).catch(()=>{}),false)}
        {(!mandatory||!status.enabled)&&Btn(status.enabled?'Turn off owner voice requirement':'Require my voice for every spoken command',()=>work(async()=>{
            if(!await consent(status.enabled?'Turn off owner voice?':'Enable owner-only voice filter?',status.enabled?'Other voices may be able to use the already granted voice commands. Confirm this change.':'Each command will be matched to your local enrolled voice. Short or noisy speech may be rejected; copied voices may still match. If models or audio are unavailable, AIR will refuse voice commands rather than fall back. Continue?'))return {status:'cancelled'};
            return bridge.setEnabled(account,!status.enabled);
        }),busy||(!status.enabled&&status.status!=='enrolled'))}
        {Btn('Delete my voice template',()=>work(async()=>{if(!await consent('Delete voice template?','This removes the encrypted local template. If owner voice is required, speech stays blocked until you re-enroll; standard builds may explicitly disable it.'))return {status:'cancelled'};return bridge.revoke(account)}),busy||!['enrolled','enrollment_invalid'].includes(status.status))}
       </>}
      </>}
      {!!message&&<Text accessibilityLiveRegion="polite" style={{color:text}}>{message}</Text>}
    </View>
}
