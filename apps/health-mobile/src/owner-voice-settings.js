import React,{useEffect,useRef,useState} from 'react';
import {AppState,NativeModules,NativeEventEmitter,Pressable,Text,View,Alert} from 'react-native';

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
    saved:'Owner voice preference saved.',revoked:'Voice template deleted.',imported:'Verified local models imported.',enrolled:'Voice template saved privately. You can now test Owner voice.',
    credential_required:'Confirm your device PIN/biometric before changing the voice profile.',
    voice_mismatch:'Voice mismatch. No template was saved.',
    insufficient_audio:'Voice sample was too short or unclear. Try a longer phrase in a quiet room.',
    unavailable:'Owner voice models are unavailable or did not pass validation. Standard voice is not used if Owner voice is required.',
    cancelled:'Cancelled.',not_enrolled:'Enroll your voice first.'
};
/** Shared settings view, account bound. Parent has already set the native account. */
export default function OwnerVoiceSettings({account,stopWake,resumeWake,disabled=false,mandatory=false,guided=false,speakPrompt,colors:{text='#eef1e8',muted='#c2cfc0',button='#526a58'}={}}){
    const [status,setStatus]=useState(null),[step,setStep]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
    const guidedQuestions=['What do you enjoy doing in your free time?','What would you like to get done today?','Tell me about something you learned recently.','Tell me what you are looking forward to tomorrow.'];
    const alive=useRef(true),operation=useRef(false),latest=useRef(account);
    latest.current=account;
    const refresh=async()=>{if(!account||!bridge)return;try{const v=await ownerVoicePolicy(account);if(alive.current&&latest.current===account)setStatus(v)}catch(e){if(alive.current)setMessage(e.message)}};
    useEffect(()=>{
        alive.current=true;setStatus(null);setStep(0);setBusy(false);setMessage('');
        if(!bridge||!account)return()=>{alive.current=false};
        refresh();
        const sub=new NativeEventEmitter(bridge).addListener('OwnerVoiceEnrollmentStep',e=>{if(alive.current&&e.account===latest.current){setStep(e.step);
          if(!guided){setMessage('Read the sample sentence aloud after pressing Record.');return}
          if(e.step===5){setMessage('Your independent voice sample matched. Review and confirm your profile.');return}
          (async()=>{try{
            setMessage('AIR is asking a question…');
            await speakPrompt?.(guidedQuestions[e.step-1]);
            if(!alive.current||latest.current!==e.account||!operation.current)return;
            setMessage('Listening. Answer naturally for a few seconds.');
            if(!await bridge.recordEnrollmentStep(e.account,e.step))setMessage('Your voice learning session ended. Start again.');
          }catch(error){setMessage(error.message||'Voice prompt could not start.');bridge.cancelCapture(e.account).catch(()=>{})}})();
        }});
        const app=AppState.addEventListener('change',state=>{if(state==='active')refresh()});
        return()=>{alive.current=false;sub.remove();app.remove();if(operation.current){bridge.cancelCapture(account).catch(()=>{});operation.current=false;}};
    },[account]);
    async function work(fn){
        if(disabled||busy||!account||!bridge)return;
        setBusy(true);operation.current=true;setMessage('');
        try{
            await stopWake?.();
            const r=await fn();if(!alive.current||latest.current!==account)return;
            setMessage(resultCopy[r?.status]|| (r===true?'Saved.':'Operation unavailable.'));
            await refresh()
        }catch(e){if(alive.current&&latest.current===account)setMessage(e.message||'Could not complete voice setup.')}
        finally{
            operation.current=false;
            if(alive.current&&latest.current===account){setStep(0);setBusy(false);await resumeWake?.();}
        }
    }
    const Btn=(label,onPress,off=false)=><Pressable accessibilityRole="button" disabled={disabled||off} onPress={onPress} style={{padding:11,borderRadius:12,backgroundColor:button,opacity:(disabled||off)?0.5:1}}><Text style={{color:'#fff',fontWeight:'700'}}>{label}</Text></Pressable>;
    if(!bridge)return null;
    const samples=['My voice is my own. I am setting up VEYLQON AIR to recognize me.','Hello AIR, today I am testing the voice assistant on this device.','I can speak naturally and ask AIR to help with everyday tasks.'];
    return <View style={{gap:9,padding:10}}>
      <Text style={{color:text,fontSize:18,fontWeight:'700'}}>Owner voice (experimental)</Text>
      <Text style={{color:muted}}>Voice profiles are private to your signed-in account and this installation. AIR verifies the audio of each command, not merely the wake word. This is an experimental voice filter, not secure biometric authentication; recordings and synthetic voices may fool it. Protected actions still require device unlock and separate confirmations.</Text>
      {!account?<Text style={{color:muted}}>Connect a VEYLQON account before enrolling your own voice.</Text>:<>
       <Text style={{color:text}}>{status?.enabled?'Owner voice required · unavailable or mismatched voices cannot run commands':mandatory?'Voice commands blocked until you enroll and require your voice':'Owner voice not required'}</Text>
       {!status?.available?<><Text style={{color:muted}}>This standard release does not include the experimental model configuration. A separately labeled owner-test build is required.</Text>{status?.enabled&&Btn('Turn off owner voice requirement',()=>work(async()=>{if(!await consent('Turn off owner voice?','Other voices may be able to use granted commands. Confirm this change.'))return {status:'cancelled'};return bridge.setEnabled(account,false)}),busy)}</>:<>
        <Text style={{color:muted}}>Models: {status.packReady?'Verified pack installed':'Import the pinned local owner-model ZIP first.'} · Profile: {status.status==='enrolled'?'enrolled':status.status==='enrollment_invalid'?'invalid':'not enrolled'}</Text>
        {Btn('Import local owner model ZIP',()=>work(async()=>{if(!await consent('Import local models','Select the exact pinned owner-model ZIP you prepared from the public model sources. The app checks every file hash. Models stay on this device; no voice data is uploaded.'))return {status:'cancelled'};return bridge.selectModelPack(account)}),busy)}
        {Btn(status.status==='enrolled'?'Replace voice template':guided?'Learn my voice':'Set up my voice',()=>work(async()=>{if(!await consent('Owner voice enrollment',(guided?'Answer three ordinary questions and one independent voice test. AIR learns during this explicitly approved session, then asks before saving your profile. ':'Record three explicit example phrases. ')+'AIR saves only an encrypted numerical template on this device. No recordings are saved or shared. Android will ask you to confirm your device credentials. Offer consent only if this is your voice and device.'))return {status:'cancelled'};return guided?bridge.enrollConversation(account):bridge.enroll(account)}),busy||!status.packReady)}
        {step>0&&<View style={{gap:8,padding:10}}>
          <Text style={{color:text,fontWeight:'700'}}>{guided?(step===5?'Voice test passed':step===4?'Independent voice test':'Speak naturally · '+step+' of 3'):'Voice sample '+step+' of 3'}</Text>
          <Text style={{color:text}}>{guided?(step===5?'Save this local encrypted profile?':guidedQuestions[step-1]):samples[step-1]||'Speak naturally for at least three seconds.'}</Text>
          {(!guided||step===5)&&Btn(guided?'Confirm and save profile':'Record this sample',async()=>{try{if(await bridge.recordEnrollmentStep(account,step)){setStep(0);setMessage('Listening / checking your sample…')}}catch(e){setMessage(e.message)}},false)}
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
