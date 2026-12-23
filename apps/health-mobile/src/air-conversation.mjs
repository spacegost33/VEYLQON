import {airLanguages,detectAirLanguage,normalizeVoiceCommand} from './air-language.mjs';
// Small deterministic conversational abilities; no network, private records or
// fabricated answers. Unsupported general questions still need a real model.
const phrases=[
 ['greeting',/^(?:hello|hi|hey|air|air wake up|wake up|good morning|good evening|good afternoon|namaskara|namaste|namaskar|ನಮಸ್ಕಾರ|ಹಲೋ|ಹಾಯ್|ನಮಸ್ಕಾರ ಏರ್|नमस्ते|नमस्कार|हैलो|हेलो|हाय)(?: air)?$/iu],
 ['identity',/^(?:who are you|what are you|what(?:'s| is) your name|who is air|what is air|are you air|ನೀನು ಯಾರು|ನಿನ್ನ ಹೆಸರು ಏನು|ನೀವು ಯಾರು|ninu yaaru|neevu yaaru|ninna hesaru enu|तुम कौन हो|आप कौन हैं|तुम्हारा नाम क्या है|आपका नाम क्या है|tum kaun ho|aap kaun ho|tumhara naam kya hai)$/iu],
 ['capabilities',/^(?:open air|open the air assistant|what can you do|how can you help me|what can air do|help|show me your commands|ನೀನು ಏನು ಮಾಡಬಹುದು|ನೀವು ಏನು ಮಾಡಬಹುದು|ನನಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡುತ್ತೀಯ|neenu enu maadbahudu|ninu enu maduve|तुम क्या कर सकते हो|आप क्या कर सकते हैं|मेरी क्या मदद कर सकते हो|tum kya kar sakte ho|aap kya kar sakte hain)$/iu],
 ['thanks',/^(?:thank you|thanks|thanks air|thank you air|dhanyavada|dhanyavadagalu|ಧನ್ಯವಾದ|ಧನ್ಯವಾದಗಳು|शुक्रिया|धन्यवाद|shukriya|dhanyavad)$/iu],
 ['wellbeing',/^(?:how are you|how are you doing|hegiddiya|hegiddiri|ಹೇಗಿದ್ದೀಯ|ಹೇಗಿದ್ದೀರಿ|कैसे हो|कैसे हैं|kaise ho|kaise hain)$/iu],
 ['date',/^(?:(?:what(?:'s| is) )?(?:the )?(?:date today|today's date)|what date is it|tell me (?:the )?date|ಇವತ್ತಿನ ದಿನಾಂಕ ಏನು|ಈ ದಿನದ ದಿನಾಂಕ ಹೇಳು|ivattina date enu|आज की तारीख क्या है|आज कौन सी तारीख है|aaj ki date kya hai|aaj ki tarikh kya hai)$/iu]
];
const replies={
 en:{greeting:"Hello, sir. How may I help?",identity:"I’m AIR, sir, VEYLQON’s assistant. I can understand supported commands on this device and help you use Health and Life OS.",capabilities:"I can start, pause, resume or finish a run with your permission, open Health screens, help you reach your day planner, or tell you the time and date. General questions may need an installed offline model or a connected VEYLQON model.",thanks:"You’re welcome.",wellbeing:"I’m ready to help. What would you like to do?"},
 kn:{greeting:'ನಮಸ್ಕಾರ ಸರ್. ಏನು ಸಹಾಯ ಬೇಕು?',identity:'ನಾನು AIR, VEYLQON ಸಹಾಯಕ. Health ಮತ್ತು Life OS ನ ಬೆಂಬಲಿತ ಕೆಲಸಗಳನ್ನು ಮಾಡಲು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ.',capabilities:'ನಿಮ್ಮ ಅನುಮತಿಯಿಂದ ಓಟ ಪ್ರಾರಂಭಿಸಲು, ವಿರಾಮ ನೀಡಲು, ಮುಂದುವರಿಸಲು ಅಥವಾ ಮುಗಿಸಲು, Health ಪುಟಗಳನ್ನು ತೆರೆಯಲು, ದಿನದ ಯೋಜನೆಗೆ ಹೋಗಲು ಹಾಗೂ ಸಮಯ ಮತ್ತು ದಿನಾಂಕ ತಿಳಿಸಲು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ. ಇತರ ಪ್ರಶ್ನೆಗಳಿಗೆ ದೊಡ್ಡ AI ಮಾದರಿ ಬೇಕಾಗಬಹುದು.',thanks:'ಪರವಾಗಿಲ್ಲ!',wellbeing:'ಸಹಾಯ ಮಾಡಲು ಸಿದ್ಧನಿದ್ದೇನೆ. ಏನು ಮಾಡೋಣ?'},
 hi:{greeting:'नमस्ते सर। बताइए, मैं कैसे मदद करूँ?',identity:'मैं AIR हूँ, VEYLQON का सहायक। Health और Life OS के समर्थित कामों में मदद कर सकता हूँ।',capabilities:'आपकी अनुमति से दौड़ शुरू, पॉज, फिर चालू या समाप्त कर सकता हूँ, Health स्क्रीन और दिन का प्लानर खोल सकता हूँ, समय व तारीख बता सकता हूँ। दूसरे सवालों के लिए बड़ा AI मॉडल चाहिए हो सकता है।',thanks:'आपका स्वागत है।',wellbeing:'मदद के लिए तैयार हूँ। बताइए क्या करना है?'}
};
export function localAirConversation(raw,preferred='auto',{includeDate=true,now=new Date()}={}){
 if(typeof raw!=='string'||raw.length>160)return null;
 const text=normalizeVoiceCommand(raw).normalize('NFKC').toLowerCase().replace(/’/g,"'").replace(/\s+/g,' ').trim();
 const language=detectAirLanguage(text||raw,preferred);
 const kind=phrases.find(([,pattern])=>pattern.test(text))?.[0]||(!text&&/^(?:hey|hello|hi|okay|ok|wake up)\s+(?:air|ayr|a i r)$/iu.test(raw.trim())?'greeting':null);
 if(!kind)return null;
 if(kind==='date'){
  if(!includeDate)return null;
  const date=new Intl.DateTimeFormat(airLanguages[language],{weekday:'long',year:'numeric',month:'long',day:'numeric'}).format(now);
  return {action:'answer',language,reply:({en:'Today is ',kn:'ಇವತ್ತು ',hi:'आज है '})[language]+date+'.'};
 }
 return {action:'answer',language,reply:replies[language][kind]};
}

// Display retains VEYLQON; voice reads the owner's approved pronunciation.
export function airSpeechText(value){return String(value??'').replace(/\b(?:VEYLQON|V[ .-]E[ .-]Y[ .-]L[ .-]Q[ .-]O[ .-]N)\b/gi,'Vayl-kon');}
export function airWakeGreeting(language='en'){return ({en:'Yes, sir.',kn:'ಹೇಳಿ, ಸರ್.',hi:'जी, सर।'})[language]||'Yes, sir.';}
