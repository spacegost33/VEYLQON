// Shared UI lifecycle rules: a collapsed session may still own speech or a request.
export function wakeReady({minimized,busy,listening,speaking,settings,dialog,pending=false,conversation=false}) {
  return !conversation&&!pending&&!busy&&!listening&&!speaking&&!settings&&!dialog;
}
export function wakeTranscript(handoff) {
  const text=typeof handoff==='object'&&handoff!==null&&typeof handoff.transcript==='string'?handoff.transcript:'';
  return text.trim().slice(0,1200);
}
export function automaticMic(activation,transcript){
  return Number.isSafeInteger(activation)&&activation>0&&!transcript;
}
// Speech services may return -1 for unavailable confidence. Do not invent a score.
// A close alternative or low measured confidence requires explicit confirmation for actions.
export function uncertainVoice(results) {
  if(!Array.isArray(results)||!results.length)return false;
  const confidence=r=>typeof r?.confidence==='number'&&r.confidence>=0&&r.confidence<=1?r.confidence:null;
  const normalized=t=>String(t||'').toLowerCase().replace(/[\p{P}\p{Z}]+/gu,' ').trim();
  const top=results[0],score=confidence(top);
  if(score===null)return false;
  if(score<0.65)return true;
  return results.slice(1,3).some(r=>{const alt=confidence(r);return alt!==null&&score-alt<=0.10&&normalized(top.transcript)!==normalized(r.transcript)});
}

// Local voice turns are bounded: never keep a recording mic open indefinitely,
// and never silently renew an "allow this time" permission after a response.
export const AIR_CONVERSATION_MAX_MS=120000;
export const AIR_CONVERSATION_MAX_TURNS=8;
export const AIR_CONVERSATION_IDLE_MS=15000;
export const AIR_RECOGNITION_RETRIES=5;
// An OEM recognizer may end immediately during microphone handoff, or time out
// earlier than the conversational window. Retry only clean, transient outcomes.
export function retryableVoiceEnd(reason){return ['no-speech','speech-timeout','busy','audio-capture','empty'].includes(reason)}

export function startVoiceConversation(activation,initialTranscript='',now=Date.now()){
  if(!Number.isSafeInteger(activation)||activation<=0)return null;
  return {activation,capture:initialTranscript?0:1,turns:0,deadline:now+AIR_CONVERSATION_MAX_MS};
}
export function nextVoiceConversation(session,{now=Date.now(),rememberedMicrophone=false,active=false,spoken=false}={}){
  if(!session||!rememberedMicrophone||!active||!spoken||now>=session.deadline||session.turns+1>=AIR_CONVERSATION_MAX_TURNS)return null;
  return {...session,turns:session.turns+1,capture:session.capture+1};
}
export function airSleepCommand(value){
  const phrase=String(value||'').normalize('NFKC').replace(/’/g,"'").toLowerCase().replace(/[.!?।]+$/u,'').replace(/\s+/g,' ').trim();
  return /^(?:(?:please|kindly) )?(?:(?:air[ ,]+)?(?:go to sleep|sleep|sleep now|stop listening|stop talking|end (?:the |this )?conversation|that's all|that is all|rest now)(?:[ ,]+air)?)(?: please)?$/iu.test(phrase)
    || /^(?:ಏರ್[ ,]+)?(?:ಮಲಗು|ನಿದ್ರೆ ಮಾಡು|ಕೇಳುವುದನ್ನು ನಿಲ್ಲಿಸು|ಸಾಕು)(?:[ ,]+ಏರ್)?$/u.test(phrase)
    || /^(?:एयर[ ,]+)?(?:सो जाओ|अब सो जाओ|सुनना बंद करो|बातचीत बंद करो|बस इतना)(?:[ ,]+एयर)?$/u.test(phrase);
}

// Speech engines may pick up AIR's own just-spoken reply. Only suppress an
// exact normalized echo or a substantial contained phrase, not a short user
// confirmation or unrelated command. The caller limits silent retries.
export function airReplyEcho(transcript,reply){
 const clean=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
 const a=clean(transcript),b=clean(reply);
 if(!a||!b)return false;
 const count=a.split(' ').length;
 if(count<2)return false;
 return a===b||count>=4&&!/^(?:please )?(?:start|record|track|pause|resume|finish|stop|open|show|tell|confirm|cancel|begin|end|continue)\b/u.test(a)&&(' '+b+' ').includes(' '+a+' ');
}
