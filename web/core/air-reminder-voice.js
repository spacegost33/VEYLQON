import {quiet} from './reminder-model.js';

// Never put a reminder title, body, account identifier, or other private data
// into the speech engine. This is foreground-only and deliberately separate
// from microphone permission, persisted notifications and alarm overrides.
export const AIR_REMINDER_MESSAGE='AIR reminder. An item is due. Open your reminders to review it.';
export function maySpeakReminder(alert,pref,environment){
 const age=Date.parse(alert.clock+'Z')-Date.parse(alert.occ+'Z');
 return environment.enabled===true&&environment.visible===true&&environment.notificationsAllowed===true&&environment.busy!==true
   &&!quiet(alert.clock,pref)&&Number.isFinite(age)&&age>=0&&age<=120000;
}
let owner='',active=null;
function engine(){return globalThis.speechSynthesis;}
export function reminderVoiceEnabled(account){return !!account&&owner===account;}
export function setReminderVoice(account,enabled){
 if(enabled){
  if(!account||!engine()||typeof globalThis.SpeechSynthesisUtterance!=='function')throw Error('Spoken reminders are not supported in this browser.');
  owner=account;
 }else{owner='';stopReminderVoice();}
}
export function stopReminderVoice(){
 if(active){const e=engine();active=null;try{e?.cancel();}catch{}}
}
export function speakDueReminder(account,alert,pref,{busy=false}={}){
 const e=engine();
 if(!e||!maySpeakReminder(alert,pref,{
  enabled:reminderVoiceEnabled(account),
  visible:globalThis.document?.visibilityState==='visible',
  notificationsAllowed:globalThis.Notification?.permission==='granted',
  busy:busy||!!active||e.speaking||e.pending
 }))return false;
 try{
  const sentence=new SpeechSynthesisUtterance(AIR_REMINDER_MESSAGE);
  sentence.lang='en-IN';sentence.rate=.92;
  active=sentence;
  sentence.onend=sentence.onerror=()=>{if(active===sentence)active=null;};
  e.speak(sentence);return true;
 }catch{active=null;return false;}
}
if(typeof document!=='undefined')document.addEventListener?.('visibilitychange',()=>{if(document.visibilityState!=='visible')stopReminderVoice();});
