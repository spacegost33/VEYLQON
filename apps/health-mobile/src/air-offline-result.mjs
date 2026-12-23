import {safeResult} from './offline-coach-model.mjs';
import {permitsAirModelAction} from './air-model.mjs';
const actions=new Set(['health.run.start','health.run.pause','health.run.resume','health.run.finish','health.coach.open','health.map.open','health.history.open','health.feed.open','health.progress.open','health.messages.open','health.profile.open','life.plan.open','time.now','answer','clarify']);
export function validateLocalAirResult(raw,question){
 let result;try{result=JSON.parse(raw.trim())}catch{return null}
 if(!result||typeof result!=='object'||Array.isArray(result)||!actions.has(result.action)||!['en','kn','hi'].includes(result.language))return null;
 const {action,language}=result;
 if(action==='answer'||action==='clarify'){
  if(typeof result.reply!=='string'||!result.reply.trim()||result.reply.length>1800)return null;
  return {action,language,reply:safeResult(result.reply)};
 }
 if(action!=='time.now'&&!permitsAirModelAction(action,question))return null;
 return {action,language};
}
