// Bundled custom model, available without paid inference or third-party AI.
import {airIntent} from '../../../apps/health-mobile/src/air-core.mjs';
import {classifyAirIntent,localAirConversation,AIR_MODEL_VERSION} from '../../../apps/health-mobile/src/air-model.mjs';
import {localAirTime,detectAirLanguage,normalizeVoiceCommand} from '../../../apps/health-mobile/src/air-language.mjs';
export async function builtInAirComplete(provider,messages,system,{language:preferred='auto'}={}){
 const raw=messages.at(-1)?.content||'';
 const command=normalizeVoiceCommand(raw);
 const language=detectAirLanguage(command,preferred);
 const action=localAirTime(command)?'time.now':airIntent(command)||classifyAirIntent(command)?.action;
 const reply=action?{action,language}:localAirConversation(raw,preferred,{includeDate:false})||{action:'clarify',language,reply:({
 en:'The VEYLQON command model cannot understand that request confidently. Try one action at a time, such as recording a run or opening your map. General questions need an installed offline model or a connected VEYLQON model service.',
 kn:'ಈ ವಿನಂತಿ ನನಗೆ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ಓಟ ದಾಖಲಿಸು ಅಥವಾ ನಕ್ಷೆ ತೆರೆಯಿರಿ ಎಂದು ಒಂದೇ ಕೆಲಸವನ್ನು ಹೇಳಿ. ಸಾಮಾನ್ಯ ಪ್ರಶ್ನೆಗಳಿಗೆ ದೊಡ್ಡ AI ಮಾದರಿ ಬೇಕು.',
 hi:'यह अनुरोध स्पष्ट नहीं है। एक बार में एक काम कहें, जैसे दौड़ रिकॉर्ड करो या मैप खोलो। सामान्य सवालों के लिए बड़ा AI मॉडल चाहिए।'
 })[language]};
 return {reply:JSON.stringify(reply),provider,model:AIR_MODEL_VERSION};
}
