// Health-only bounded intents for the existing four GPS activity types.
// No arbitrary fuzzy model action, and no guesses about an unspecified sport.
import {blocksExplicitAirAction,normalizedAirText} from './air-intent-guard.js';
import {normalizeVoiceCommand} from './air-language.mjs';
export const airSports=Object.freeze(['Run','Walk','Cycle','Hike']);
const sports={
 Run:'run|running|jog|jogging',
 Walk:'walk|walking|stroll',
 Cycle:'cycle|cycling|bike ride|bicycle ride|biking|bicycling|ride',
 Hike:'hike|hiking|trek|trekking'
};
const phasePatterns={
 start:'(?:start|begin|record|track|log|capture|start (?:recording|tracking|logging)|begin (?:recording|tracking|logging)|turn on|activate)',
 pause:'(?:pause|hold|temporarily stop|take a break from)',
 resume:'(?:resume|continue|unpause|keep (?:recording|tracking)|start recording again|start tracking again)',
 finish:'(?:finish|stop|end|complete|wrap up|stop recording|stop tracking|finish recording)'
};
const sportFor=value=>Object.entries(sports).find(([,pattern])=>new RegExp('^(?:'+pattern+')$','i').test(value))?.[0]||null;
export function normalizeHealthRequest(raw){
 const text=normalizedAirText(normalizeVoiceCommand(raw)).replace(/^[,.:!?\s]+|[,.:!?\s]+$/g,'')
  .replace(/^(?:air(?:[, ]+)|(?:please|kindly)[, ]+)+/i,'')
  .replace(/^(?:(?:could|can|would|will) you|i (?:want|need) you to|help me|let's)[, ]+/i,'')
  .replace(/^(?:please|kindly)[, ]+/i,'').replace(/(?:[, ]+(?:please|sir|now|right now|for me))+$/i,'').trim();
 return text;
}
export function parseHealthWorkoutCommand(raw,{activeSport=null,awaitingSport=false}={}){
 if(typeof raw!=='string'||raw.length>240||blocksExplicitAirAction(normalizeVoiceCommand(raw)))return null;
 let text=normalizeHealthRequest(raw);
 // Only repair specific, known ASR conflations on an otherwise explicit command.
 // Repaired commands always require confirmation rather than silently guessing.
 const before=text;
 text=text.replace(/\b(?:marun|myrun|ma run|me run)\b/g,'my run')
  .replace(/\b(?:mywalk|mawalk|ma walk)\b/g,'my walk')
  .replace(/\b(?:mycycle|ma cycle)\b/g,'my cycle');
 const repaired=before!==text;
 if(awaitingSport){
  const sport=sportFor(text.replace(/^(?:a |my |the )/,'').replace(/ (?:activity|workout|session)$/,''));
  if(sport)return {phase:'start',sport,confirm:repaired};
 }
 for(const [phase,verb] of Object.entries(phasePatterns)){
  for(const [sport,word] of Object.entries(sports)){
   const pattern=new RegExp('^'+verb+'(?: (?:a|an|my|the|this|the current|my current))? (?:'+word+')(?: (?:activity|workout|session|recording|tracker|tracking))?$','i');
   if(pattern.test(text))return {phase,sport,confirm:repaired};
  }
  if(new RegExp('^'+verb+'(?: (?:my|the|this|current|the current|my current))? (?:activity|workout|recording|gps tracking|tracker|session)$','i').test(text)||phase!=='start'&&new RegExp('^'+verb+'$','i').test(text)){
   if(phase==='start')return {phase:'clarify',sport:null,confirm:false};
   return {phase,sport:airSports.includes(activeSport)?activeSport:null,confirm:repaired};
  }
 }
 // Additional natural utterances with explicit recording intent, never just
 // “I am going for a walk” or discussion of an activity.
 for(const [sport,word] of Object.entries(sports)){
  if(new RegExp("^(?:i (?:want|need) to (?:record|track|start|begin)|start recording for|(?:track|record) me while (?:i am|i'm)) (?:a |my |an )?(?:"+word+")(?: activity| workout| session)?$",'i').test(text))
   return {phase:'start',sport,confirm:repaired};
  if(new RegExp("^(?:i'm|i am) (?:going for|going on|starting) (?:a |my |an )?(?:"+word+")(?:,)? (?:please )?(?:record it|track it|start recording|start tracking)$",'i').test(text))
   return {phase:'start',sport,confirm:repaired};
 }
 // A few bounded Kannada/Hindi and mixed-language imperatives for each type.
 for(const [sport,word] of Object.entries({...sports,Walk:sports.Walk+'|ನಡಿಗೆ|ನಡೆಯುವುದು|पैदल चलना|वॉक|walk',Cycle:sports.Cycle+'|ಸೈಕ್ಲಿಂಗ್|ಸೈಕಲ್|साइकिल|साइक्लिंग',Hike:sports.Hike+'|ಹೈಕ್|ಹೈಕಿಂಗ್|हाइकिंग'})){
  const target='(?:'+word+')';
  if(new RegExp('^(?:nanna |mera |meri |ನನ್ನ |मेरी |मेरा )?'+target+'(?: activity| workout|ವನ್ನು| को)? (?:record madu|start madu|record maadi|start maadi|record karo|start karo|ದಾಖಲಿಸು|ರೆಕಾರ್ಡ್ ಮಾಡು|ಪ್ರಾರಂಭಿಸು|रिकॉर्ड करो|शुरू करो)$','iu').test(text))
   return {phase:'start',sport,confirm:repaired};
 }
 return null;
}
export function healthWorkoutPrompt(command){
 const action={start:'Start recording',pause:'Pause',resume:'Resume',finish:'Finish and review'}[command.phase];
 return action+' your '+command.sport.toLowerCase()+'?';
}
export function healthWorkoutId(command){
 return command?.sport&&['start','pause','resume','finish'].includes(command.phase)
  ?'health.'+(command.sport==='Run'?'run':'activity')+'.'+command.phase:null;
}
