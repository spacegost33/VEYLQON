import {classifyAirIntent,permitsAirModelAction} from '../../health-mobile/src/air-model.mjs';
import {parseHealthWorkoutCommand} from '../../health-mobile/src/health-air-activity.mjs';
// Exact local origin, and tightly bounded app handoffs.
export const DEVICE='local-device';
export function wakeKey(origin,userId){const account=userId==null?DEVICE:String(userId);return /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)&&/^[A-Za-z0-9_-]{1,160}$/.test(account)&&(!userId||account!==DEVICE)?origin+'|'+account:''}
export function ownerProfileKey(origin,userId){return userId==null||userId===''||userId===DEVICE?'':wakeKey(origin,userId)}
export function preferenceStorageKey(origin,userId){const key=wakeKey(origin,userId);return key?'veylqon-air-local-v2.'+Array.from(key,c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join(''):''}
export function nonceFromUrl(url){return /^veylqonair:\/\/air\?wake=([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.exec(url||'')?.[1]||null}
export function validNonce(value){return typeof value==='string'&&!!nonceFromUrl('veylqonair://air?wake='+value)}
export function healthReview(text){
 const value=String(text||'').toLowerCase().trim().replace(/[.!?,]+$/,'').replace(/\s+/g,' ');
 if(value.length>100||/\b(?:not|never|don't|dont|and|or|then|maybe|if)\b/.test(value))return null;
 if(/^(?:open|launch|show)(?: the)? (?:veylqon )?health$/.test(value))return {review:'',label:'Open VEYLQON Health'};
 // Reuse the Health app's tested explicit named-workout grammar. Repaired
 // speech spellings require clarification in AIR, rather than silently guessing.
 const activity=parseHealthWorkoutCommand(text);
 if(activity?.confirm)return null;
 if(activity?.sport&&['start','pause','resume','finish'].includes(activity.phase)){
  const type=activity.sport.toLowerCase(),phase=activity.phase;
  return {review:type+'.'+phase,label:phase[0].toUpperCase()+phase.slice(1)+' '+type+' review'};
 }
 for(const [patterns,review,label] of [
   [/^(?:start|record|begin recording|start recording|start tracking) (?:my |a |the )?(?:run|running|jog|jogging)$/,'run.start','Start run review'],
   [/^pause (?:my |the )?(?:run|running)$/,'run.pause','Pause run review'],
   [/^resume (?:my |the )?(?:run|running)$/,'run.resume','Resume run review'],
   [/^(?:finish|stop|end) (?:my |the )?(?:run|running)$/,'run.finish','Finish run review']
 ]) if(patterns.test(value)) return {review,label};
 // The local trained AIR-Intent model supports code-switching and more
 // natural run phrases. Always hand off to the same explicit Health review.
 if(!/\b(?:run|running|jog|jogging)\b|ಓಟ|दौड़|दौड|ರೂನ್|रन/u.test(value))return null;
 const inferred=classifyAirIntent(text);
 const learned={'health.run.start':['run.start','Start run review'],'health.run.pause':['run.pause','Pause run review'],'health.run.resume':['run.resume','Resume run review'],'health.run.finish':['run.finish','Finish run review']}[inferred?.action];
 if(learned&&permitsAirModelAction(inferred.action,text))return {review:learned[0],label:learned[1]};
 return null;
}
export function spokenText(raw){return String(raw||'').replace(/\bV[- ]?E[- ]?Y[- ]?L[- ]?Q[- ]?O[- ]?N\b/gi,'Vayl-kon').replace(/[*#`]/g,'').slice(0,1800)}

export function serviceFromUrl(url){return /^veylqonair:\/\/air\?service=(health|life|learn|shop)$/.exec(typeof url==='string'?url:'')?.[1]||null}

// Native request results are not all proof of completion. Tactical phrasing
// deliberately distinguishes a requested handoff from a verified local change.
export function tacticalActionReply(raw){
 const text=String(raw||'').trim();
 if(/^Requested /i.test(text))return 'Copy, sir. '+text;
 if(/^Media volume confirmed at \d+ percent\.$/i.test(text))return 'Affirmative, sir. '+text;
 if(/^Opened SMS draft\./i.test(text))return 'Copy, sir. '+text;
 if(/^(?:Android (?:could not|couldn't|does not|did not)|Unsupported|Invalid|No compatible|Unlock your phone|Enable the .*permission|AIR doesn't support|Scrolling other apps is not available)/i.test(text))return 'Negative, sir. '+text;
 return text;
}
