import trained from './air-model-data.mjs';
import {airVector} from './air-features.mjs';
import {airIntent} from './air-core.mjs';
import {normalizeVoiceCommand,localAirTime} from './air-language.mjs';
import {airCommandEvidence,blocksExplicitAirAction,normalizedAirText} from './air-intent-guard.js';
// Similarity is not a calibrated probability. A semantic-only result has null
// score, rather than pretending model certainty. UI must confirm all suggestions.
export const AIR_MODEL_VERSION=trained.version;
export function blocksAirAction(raw){return blocksExplicitAirAction(normalizeVoiceCommand(raw));}
export const isCurrentAirTime=localAirTime;
export function permitsAirModelAction(action,raw){
 if(action==='time.now')return isCurrentAirTime(raw);
 // Creation requests are drafts, never automatic saves. Future due dates are
 // expected here, but deletion, sending and negated/compound requests are not.
 if(action==='life.capture'){
  const text=normalizedAirText(normalizeVoiceCommand(raw));
  return !/\b(?:not|never|dont|don't|send|delete|remove|and|or|then|maybe|if|why|how|should)\b|ಬೇಡ|ಅಳಿಸು|ಮತ್ತು|मत|नहीं|मिटा|और/u.test(text)&&
   /\b(?:remind me|create (?:a )?(?:task|reminder)|add (?:a )?(?:task|reminder)|set (?:a )?reminder)\b|ಜ್ಞಾಪಿಸು|ರಿಮೈಂಡರ್ (?:ಮಾಡು|ಸೇರಿಸು)|रिमाइंडर (?:लगाओ|बनाओ)|याद दिला/u.test(text);
 }
 const text=normalizeVoiceCommand(raw);
 return airIntent(text)===action||airCommandEvidence(text)?.action===action;
}
function modelScores(text){
 const {vector,coverage}=airVector(text,trained.idf),scores=new Map();
 for(const {action,prototype} of trained.templates){
  let similarity=0;
  for(const [feature,weight] of Object.entries(vector))if(Object.hasOwn(prototype,feature))similarity+=weight*prototype[feature];
  scores.set(action,Math.max(scores.get(action)||0,similarity*coverage));
 }
 return {scores,coverage};
}
export function classifyAirIntent(raw){
 if(typeof raw!=='string'||raw.length>240)return null;
 const text=normalizedAirText(normalizeVoiceCommand(raw));
 if(text.length<5)return null;
 if(isCurrentAirTime(text))return {action:'time.now',confidence:null,margin:null,source:'semantic'};
 const evidence=airCommandEvidence(text);
 if(!evidence)return null;
 const {scores,coverage}=modelScores(text);
 const ranking=Array.from(scores).sort((a,b)=>b[1]-a[1]);
 const [[top,score],[,second]]=ranking;
 if(top===evidence.action&&coverage>=.65&&score>=.36&&score-second>=.045)
    return {action:top,confidence:+score.toFixed(3),margin:+(score-second).toFixed(3),source:'model+semantic'};
 // Deterministic explicit command grammar may stand alone, which is essential
 // for code-switching and speech spellings absent from the small training set.
 // A weak semantic suggestion never overrides the trained confidence gates.
 if(evidence.strong)return {action:evidence.action,confidence:null,margin:null,source:'semantic'};
 return null;
}


export {localAirConversation} from "./air-conversation.mjs";
