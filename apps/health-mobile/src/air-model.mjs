import trained from './air-model-data.mjs';
import {airVector} from './air-features.mjs';
import {normalizeVoiceCommand} from './air-language.mjs';
// This is a conservative classifier, not a general LLM. Similarity is not a probability.
export const AIR_MODEL_VERSION=trained.version;
// Refuse negated, future, unsafe/multi-action or unsupported movement commands before inference.
const reject=/\b(?:send|post|publish|share|reply|change|read|not|never|can.t|don.t|without|later|tomorrow|yesterday|when|why|how|whether|if|might|should|instead|unless|after|before|delete|remove|walk(?:ing)?|cycl(?:e|ing)|bik(?:e|ing)|swim(?:ming)?|and|or|quote|imagine|pretend|mat|nahi|kal|maadbeda|madbeda|beda|naale|hege|maadodu|mattu|kaise|aur)\b|ಬೇಡ|ನಾಳೆ|ಹೇಗೆ|ಮತ್ತು|ಅಳಿಸು|ಸೈಕ್ಲಿಂಗ್|ಈಜು|ನಡೆಯ|मत|नहीं|कल|कैसे|और|मिटा|साइकिल|तैर|पैदल/iu;
export function blocksAirAction(raw){return typeof raw!=='string'||reject.test(raw)||/["“”]/u.test(raw)}
export function permitsAirModelAction(action,raw){
    if(typeof raw!=='string'||blocksAirAction(raw))return false;
    if(action.startsWith('health.run.')&&!/(?:\b(?:run|running|jog|jogging|workout|ota|daud)\b|ಓಟ|ರನ್|ರನ್ನಿಂಗ್|ಜಾಗಿಂಗ್|दौड़|रन|जॉगिंग)/iu.test(raw))return false;
    return true;
}
export function classifyAirIntent(raw){
    if(typeof raw!=='string'||raw.length>160)return null;
    const text=normalizeVoiceCommand(raw).toLowerCase().trim();
    if(text.length<5||blocksAirAction(text))return null;
    const {vector,coverage}=airVector(text,trained.idf),scores=new Map();
    if(coverage<.70)return null;
    for(const {action,prototype} of trained.templates){
        let similarity=0;
        for(const [feature,weight] of Object.entries(vector))if(Object.hasOwn(prototype,feature))similarity+=weight*prototype[feature];
        scores.set(action,Math.max(scores.get(action)||0,similarity*coverage));
    }
    const [[action,confidence],[,second]]=Array.from(scores).sort((a,b)=>b[1]-a[1]);
    const margin=confidence-second;
    if(action==='reject'||confidence<.38||margin<.055)return null;
    if(action.startsWith('health.run.')){
        if(!/(?:\b(?:run|running|jog|jogging|workout|ota|daud)\b|ಓಟ|ರನ್|ರನ್ನಿಂಗ್|ಜಾಗಿಂಗ್|दौड़|रन|जॉगिंग)/iu.test(text))return null;
        const resume=/\b(?:resume|continue|unpause|again|matte|munduvarisu|fir|firse|paused)\b|ಮುಂದುವರಿಸು|ಮತ್ತೆ|ರಿಸ್ಯೂಮ್|फिर|जारी|रिज्यूम|रुकी|रुका/iu.test(text);
        const pause=/\b(?:pause|hold|break|rest|temporarily|swalpa)\b|ವಿರಾಮ|ತಾತ್ಕಾಲಿಕ|ಪಾಸ್|पॉज|विराम|थोड़ी देर/iu.test(text);
        const finish=/\b(?:finish|end|complete|stop|khatam|band)\b|ಮುಗಿಸು|ಮುಕ್ತಾಯ|ಖತಮ್|समाप्त|खत्म|पूरा|बंद/iu.test(text);
        if((resume&&action!=='health.run.resume')||(!resume&&pause&&action!=='health.run.pause')||(action==='health.run.finish'&&!finish))return null;
    }
    if(action!=='time.now'&&/^(?:what is|what does|is my|do i need|can i|which|who)\b/iu.test(text))return null;
    return {action,confidence:+confidence.toFixed(3),margin:+margin.toFixed(3)};
}
