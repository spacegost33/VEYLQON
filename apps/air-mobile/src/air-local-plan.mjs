// The small local model is an optional proposal writer, never an executor.
import {validateSuggestedDraft} from './air-plan-schema.mjs';
const forbidden=/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|\b(?:password|otp|token|secret|send|delete|buy|pay|bank|call|unlock|bypass|accessibility|not|never|without|unless|maybe)\b|https?:|@/iu;
export function localPlanMessages(goal,language='en'){
 if(typeof goal!=='string'||!goal.trim()||goal.length>300||forbidden.test(goal)||!['en','kn','hi'].includes(language))return null;
 return [{role:'system',content:'Return JSON only: {"kind":"draft","steps":[...]} with 1 to 3 exact steps. Allowed: {"kind":"time"}, {"kind":"calculate","expression":"3*4"}, {"kind":"volume","percent":20}, {"kind":"media","action":"pause"}, {"kind":"timer","seconds":60}, {"kind":"alarm","hour":7,"minute":30}, {"kind":"launch","app":"spotify"}. Media: play/pause/next/previous. App: spotify/instagram/youtube/chrome/veylqon health/veylqon life os/veylqon learn/veylqon shop. Alarm/timer/app must be last. Use only explicit values; never guess. If incomplete or unsupported: {"kind":"clarify","question":"Ask one question."}. No execution. User will review. Question language: '+language+'.'},{role:'user',content:goal.trim()}];
}
export function localPlanResult(raw){
 if(typeof raw!=='string'||raw.length>2400)return null;
 try{
  const result=validateSuggestedDraft(JSON.parse(raw));
  if(result.kind==='draft'&&(result.steps.length>3||result.steps.some(s=>!['time','calculate','volume','media','timer','alarm','launch'].includes(s.kind))))return null;
  return result;
 }catch{return null}
}
