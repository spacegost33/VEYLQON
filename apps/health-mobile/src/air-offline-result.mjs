import {safeResult} from './offline-coach-model.mjs';
import {permitsAirModelAction} from './air-model.mjs';
// Model text is never sent to the action router. Suppress common false
// completion claims and private thinking markup before displaying or speaking.
export function naturalLocalAirAnswer(raw,language){
 if(typeof raw!=='string'||!['en','kn','hi'].includes(language))return null;
 const text=raw.replace(/<think>[\s\S]*?<\/think>/gi,'').trim();
 if(!text||/<\/?think>/i.test(text)||text.length>1800)return null;
 if(/\b(?:i(?:'ve| have)? (?:successfully )?(?:started|paused|resumed|finished|stopped|recorded|saved|sent|opened|deleted|set)|your (?:run|walk|activity|workout|alarm) (?:has been|is now) (?:started|paused|recorded|saved|set))\b/i.test(text))return {action:'clarify',language,reply:'I can suggest a command, sir, but no action has been executed. Tell me exactly what you want AIR to do.'};
 return {action:'answer',language,reply:safeResult(text)};
}
const actions=new Set(['health.run.start','health.run.pause','health.run.resume','health.run.finish','health.coach.open','health.map.open','health.history.open','health.feed.open','health.progress.open','health.messages.open','health.profile.open','life.plan.open','time.now','answer','clarify']);
export function validateLocalAirResult(raw,question){
 let result;try{result=JSON.parse(raw.trim())}catch{return null}
 if(!result||typeof result!=='object'||Array.isArray(result)||!actions.has(result.action)||!['en','kn','hi'].includes(result.language))return null;
 const {action,language}=result;
 if(action==='answer'||action==='clarify'){
  if(typeof result.reply!=='string'||!result.reply.trim()||result.reply.length>1800)return null;
  const checked=naturalLocalAirAnswer(result.reply,language);return checked?{...checked,action:checked.action==='clarify'?'clarify':action}:null;
 }
 if(!permitsAirModelAction(action,question))return null;
 return {action,language};
}
