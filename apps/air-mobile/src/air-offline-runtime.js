import {AppState,NativeModules,Platform} from 'react-native';
import * as FS from 'expo-file-system/legacy';
import {AIR_MODEL_PACK,modelReadiness,verifiedModelFile,localRuntimeOptions,localPrompt,localModelText} from './air-offline-model.mjs';
import {getNetwork,wifiDownloadAllowed} from './air-auto-routing.mjs';
import {localPlanMessages,localPlanResult} from './air-local-plan.mjs';
import {airHistoryMessages} from '../../health-mobile/src/air-context.mjs';
const bridge=NativeModules.AirLocalModel;
const dir=()=>FS.documentDirectory+'air-models/';
const file=(part=false)=>dir()+'qwen-lite.gguf'+(part?'.part':'');
let active=null,verified=false;
const ready=()=>Platform.OS==='android'&&AppState.currentState==='active'&&!!bridge&&!!FS.documentDirectory;
const stop=j=>{j.cancelled=true;j.interrupt?.();j.download?.pauseAsync().catch(()=>{});if(j.nativeDownload)bridge?.cancelWifiDownload?.().catch(()=>{});j.context?.stopCompletion().catch(()=>{});};
function start(kind,signal){
 if(active||!ready()||signal?.aborted)return null;
 const j={kind,cancelled:false,context:null,download:null,signal};
 const cancel=()=>stop(j);
 j.cancel=cancel;
 j.subscription=AppState.addEventListener('change',s=>{if(s!=='active')cancel()});
 signal?.addEventListener('abort',cancel,{once:true});
 active=j;
 return j;
}
function live(j){return active===j&&!j.cancelled&&!j.signal?.aborted&&ready();}
async function finish(j){
 j.signal?.removeEventListener('abort',j.cancel);j.subscription.remove();
 if(j.context)await j.context.release().catch(()=>{});
 if(active===j)active=null;
}
export function stopOfflineModel(){if(active)stop(active);}
export async function offlineModelStatus(){
 if(!ready())return {installed:false,busy:!!active,reason:'Local language model needs the supported Android build.'};
 const info=await bridge.deviceInfo();
 const f=await FS.getInfoAsync(file());
 return {installed:!!f.exists&&!f.isDirectory&&f.size===AIR_MODEL_PACK.bytes,verified:verified===true,busy:!!active,
  reason:modelReadiness(info,{install:!f.exists}),info};
}
export async function removeOfflineModel(){
 const job=start('delete');if(!job)throw Error('Another local model operation is finishing.');
 try{await FS.deleteAsync(file(),{idempotent:true});await FS.deleteAsync(file(true),{idempotent:true});verified=false;}
 finally{await finish(job);}
}
// Download must be expressly approved by its caller. No session token, output,
// user text or conversation context is passed to the model-weight provider.
export async function downloadOfflineModel({confirmed=false,onProgress=()=>{},signal,wifiOnly=false}={}){
 if(confirmed!==true)throw Error('Confirm the optional model download first.');
 const job=start('download',signal);
 if(!job)throw Error('Local AI unavailable or another operation is finishing.');
 let moved=false,networkTimer;
 try{
  if(wifiOnly&&!wifiDownloadAllowed(await getNetwork(bridge)))throw Error('Waiting for unmetered Wi-Fi.');
  await FS.makeDirectoryAsync(dir(),{intermediates:true});
  const old=await FS.getInfoAsync(file());if(old.exists)throw Error('Remove the current model before downloading a new copy.');
  await FS.deleteAsync(file(true),{idempotent:true});
  const reason=modelReadiness(await bridge.deviceInfo(),{install:true});if(reason)throw Error(reason);
  if(!live(job))throw Error('Download cancelled.');
  if(wifiOnly){
   if(!bridge.downloadWifiModel||!bridge.wifiDownloadProgress)throw Error('Automatic Wi-Fi model preparation is unavailable on this APK.');
   job.nativeDownload=true;
   networkTimer=setInterval(async()=>{try{if(live(job)){const n=await bridge.wifiDownloadProgress();if(live(job)&&Number.isFinite(n))onProgress(Math.min(100,Math.floor(n*100/AIR_MODEL_PACK.bytes))+'% downloaded over Wi-Fi');}}catch{}},600);
   const success=await bridge.downloadWifiModel(true);
   clearInterval(networkTimer);networkTimer=null;job.nativeDownload=false;
   if(!success||!live(job))throw Error('Model Wi-Fi download stopped.');
  }else{
   job.download=FS.createDownloadResumable(AIR_MODEL_PACK.url,file(true),{},progress=>{
    if(!live(job))return;
    if(progress.totalBytesWritten>AIR_MODEL_PACK.bytes){stop(job);return;}
    onProgress(Math.min(100,Math.floor(progress.totalBytesWritten*100/AIR_MODEL_PACK.bytes))+'% downloaded');
   });
   const result=await job.download.downloadAsync();
   job.download=null;
   if(!live(job))throw Error('Download cancelled.');
   if(result?.status!==200)throw Error('Model download failed. No model installed.');
  }
  onProgress('Checking exact file and SHA-256…');
  const candidate=await FS.getInfoAsync(file(true));
  if(!candidate.exists||candidate.size!==AIR_MODEL_PACK.bytes||!verifiedModelFile(candidate,await bridge.sha256(file(true))))throw Error('Model integrity check failed.');
  if(!live(job))throw Error('Download cancelled.');
  const ram=modelReadiness(await bridge.deviceInfo());if(ram)throw Error(ram);
  onProgress('Testing on-device inference…');
  const {initLlama}=require('llama.rn');
  const deadline=setTimeout(()=>stop(job),30000);
  try{
   job.context=await initLlama(localRuntimeOptions(file(true)));
   if(!live(job))throw Error('Model startup interrupted.');
   const check=await job.context.completion({messages:[{role:'user',content:'Say hello.'}],temperature:0,n_predict:12});
   if(!live(job)||!localModelText(check?.text))throw Error('Local inference self-test did not complete.');
   await job.context.release();job.context=null;
  }finally{clearTimeout(deadline);}
  if(!live(job))throw Error('Model setup interrupted.');
  await FS.moveAsync({from:file(true),to:file()});
  moved=true;verified=true;
  return true;
 }finally{
  clearInterval(networkTimer);
  if(!moved){verified=false;await FS.deleteAsync(file(true),{idempotent:true}).catch(()=>{});}
  await finish(job);
 }
}
export async function optionalLocalAnswer(raw,{signal,language='en',history=[]}={}){
 const messages=localPrompt(raw,language);
 return localCompletion(messages,{signal,history,plan:false});
}
export async function optionalLocalWorkflow(goal,{signal,language='en'}={}){
 const messages=localPlanMessages(goal,language);
 return localCompletion(messages,{signal,history:[],plan:true});
}
async function localCompletion(messages,{signal,history,plan}){
 if(!messages)return null;
 const job=start(plan?'plan':'answer',signal);if(!job)return null;
 // Keep native ownership until actual completion/release even when the UI
 // deadline wins. No second model or deletion may race loading/inference.
 let timer;
 const compute=(async()=>{
  try{
   const f=await FS.getInfoAsync(file());if(!f.exists||f.size!==AIR_MODEL_PACK.bytes||f.isDirectory||!live(job))return null;
   if(modelReadiness(await bridge.deviceInfo())||!live(job))return null;
   if(!verified){
    if(!verifiedModelFile(f,await bridge.sha256(file()))||!live(job))return null;
    verified=true;
   }
   if(!live(job))return null;
   const {initLlama}=require('llama.rn');
   job.context=await initLlama(localRuntimeOptions(file()));
   if(!live(job))return null;
   const result=await job.context.completion({messages:[messages[0],...airHistoryMessages(history,{local:true}),messages[1]],temperature:plan?0:0.2,n_predict:plan?192:112,stop:['<|im_end|>','<|endoftext|>']});
   return live(job)?(plan?localPlanResult(result?.text):localModelText(result?.text)):null;
  }catch{return null}
  finally{clearTimeout(timer);await finish(job);}
 })();
 const timeout=new Promise(resolve=>{job.interrupt=()=>resolve(null);timer=setTimeout(()=>stop(job),plan?25000:18000);if(job.cancelled)job.interrupt();});
 try{return await Promise.race([compute,timeout]);}
 finally{clearTimeout(timer);}
}
