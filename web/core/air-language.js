export const airLanguages=Object.freeze({en:'en-IN',kn:'kn-IN',hi:'hi-IN'});
export function stripAirWake(text){return String(text||'').trim().replace(/^(?:(?:hey|hello|hi|okay|ok|wake up)\s+(?:air|ayr|a i r)|(?:ಹೇ|ಹಲೋ)\s+ಏರ್|(?:हे|हेलो)\s+एयर)(?:[\s,!?।.!:–-]+|$)/iu,'').trim();}
export function normalizeVoiceCommand(text){return stripAirWake(text).replace(/[.?!।]+$/u,'').trim();}
export function localAirTime(text){
 const s=normalizeVoiceCommand(text).normalize('NFKC').toLowerCase().replace(/’/g,"'").replace(/\s+/g,' ');
 return [
 /^(?:(?:please|kindly) )?(?:what time is it|what time is it now|what's the time|what is the time|tell me the time now|tell me the current time)(?: please)?$/iu,
 /^(?:(?:please|kindly|can you|could you) )?(?:tell me )?(?:what(?:'s| is) )?(?:(?:the )?time(?: is it| is right now| right now| now)?|(?:the |today'?s )?current(?: clock)? time(?: now)?|(?:the )?clock showing)(?: please)?$/iu,
 /^(?:(?:can|could|would) you )?tell me what (?:the )?time (?:it is|is it|is)(?: right now| now)?$/iu,
 /^(?:ಈಗ |ಈ ಕ್ಷಣದ |ಈ ಕ್ಷಣ |ಇವಾಗ )?(?:ಎಷ್ಟು ಗಂಟೆ(?: ಆಯ್ತು| ಆಗಿದೆ)?|ಸಮಯ ಎಷ್ಟು|ಟೈಮ್ ಎಷ್ಟು|ಸಮಯ ಹೇಳ[ುಿ]|ಗಂಟೆ ಎಷ್ಟು)(?: ಹೇಳ[ುಿ]| ದಯವಿಟ್ಟು)?$/u,
 /^(?:ज़रा |जरा )?(?:अभी का |अभी |इस वक़्त |इस वक्त )?(?:समय बताइए|समय बता दीजिए|समय बता दो|समय बताओ|समय क्या है|कितने बजे (?:हैं|है|हुए हैं)|टाइम क्या है|टाइम बताओ)$/u,
 /^(?:eega |ivaga |abhi ka |abhi local |abhi )?(?:eshtu gante(?: aaytu| agide)?|time eshtu(?: heli)?|time kya hai|time bata(?: dijiye| do|o)?|kitne baje hain)(?: please)?$/iu
 ].some(pattern=>pattern.test(s));
}
export function detectAirLanguage(text,preferred='auto'){
 if(Object.hasOwn(airLanguages,preferred))return preferred;
 const value=String(text||'').toLowerCase();
 const kn=(value.match(/[\u0c80-\u0cff]/gu)||[]).length,hi=(value.match(/[\u0900-\u097f]/gu)||[]).length;
 if(kn||hi)return kn>=hi?'kn':'hi';
 // Code-switched Roman text is common in speech recognition. Distinctive
 // lexical cues choose a reply language; tied or purely English input stays EN.
 const kannada=(value.match(/\b(?:nanna|nanage|naanu|naan|nanu|ninu|neevu|yaaru|eega|ivaga|ivattu|maadu|madu|maadi|madi|madappa|maadappa|torisu|torisi|thoris|swalpa|solpa|eshtu|gante|hogbeku|hogu|beku|beda|madbedi|maadbedi|ota|odta|ododu|mugisu|mugisi|matte|munduvarisu|heli|namaskara|dhanyavada)\b/gu)||[]).length;
 const hindi=(value.match(/\b(?:mera|meri|mere|mujhe|aap|tum|kaun|abhi|aaj|kal|karo|kar do|karna|kar dijiye|dijiye|khol(?:o| do)|dikha(?:o| do)|daud|bata(?:o| do|iye)|baje|chalu|khatam|rukhi|ruki|dobara|thodi der|namaste|shukriya)\b/gu)||[]).length;
 return kannada>hindi?'kn':hindi>kannada?'hi':'en';
}
export function airTime(language,now=new Date()){const lang=Object.hasOwn(airLanguages,language)?language:'en';const time=new Intl.DateTimeFormat(airLanguages[lang],{hour:'numeric',minute:'2-digit'}).format(now);return ({kn:'ಈಗ ಸಮಯ ',hi:'अभी समय है ',en:'It’s '})[lang]+time+'.';}
const prompts=Object.freeze({
 en:{'health.run.start':'Start recording your run?','health.run.pause':'Pause your run?','health.run.resume':'Resume your run?','health.run.finish':'Finish recording and review your run?','health.map.open':'Open your map?','health.history.open':'Open your activity history?','health.feed.open':'Open your social feed?','health.progress.open':'Open your progress?','health.messages.open':'Open your messages?','health.profile.open':'Open your profile?','health.coach.open':'Open Health Coach?','life.plan.open':'Open your day planner?','life.capture':'Open a task or reminder draft?'},
 kn:{'health.run.start':'ನಿಮ್ಮ ಓಟವನ್ನು ದಾಖಲಿಸಲು ಪ್ರಾರಂಭಿಸಬೇಕೇ?','health.run.pause':'ನಿಮ್ಮ ಓಟಕ್ಕೆ ವಿರಾಮ ನೀಡಬೇಕೇ?','health.run.resume':'ನಿಮ್ಮ ಓಟದ ದಾಖಲೆಯನ್ನು ಮುಂದುವರಿಸಬೇಕೇ?','health.run.finish':'ಓಟದ ದಾಖಲೆಯನ್ನು ಮುಗಿಸಿ ಪರಿಶೀಲಿಸಬೇಕೇ?','health.map.open':'ನಿಮ್ಮ ನಕ್ಷೆ ತೆರೆಯಬೇಕೇ?','health.history.open':'ನಿಮ್ಮ ಚಟುವಟಿಕೆಯ ಇತಿಹಾಸ ತೆರೆಯಬೇಕೇ?','health.feed.open':'ನಿಮ್ಮ ಫೀಡ್ ತೆರೆಯಬೇಕೇ?','health.progress.open':'ನಿಮ್ಮ ಪ್ರಗತಿ ತೋರಿಸಬೇಕೇ?','health.messages.open':'ನಿಮ್ಮ ಸಂದೇಶಗಳನ್ನು ತೆರೆಯಬೇಕೇ?','health.profile.open':'ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ತೆರೆಯಬೇಕೇ?','health.coach.open':'ಹೆಲ್ತ್ ಕೋಚ್ ತೆರೆಯಬೇಕೇ?','life.plan.open':'ನಿಮ್ಮ ದಿನದ ಪ್ಲಾನರ್ ತೆರೆಯಬೇಕೇ?','life.capture':'ಟಾಸ್ಕ್ ಅಥವಾ ರಿಮೈಂಡರ್ ಡ್ರಾಫ್ಟ್ ತೆರೆಯಬೇಕೇ?'},
 hi:{'health.run.start':'आपकी दौड़ रिकॉर्ड करना शुरू करूँ?','health.run.pause':'आपकी दौड़ को विराम दूँ?','health.run.resume':'आपकी दौड़ फिर से रिकॉर्ड करूँ?','health.run.finish':'दौड़ की रिकॉर्डिंग समाप्त करके समीक्षा खोलूँ?','health.map.open':'आपका मैप खोलूँ?','health.history.open':'आपकी गतिविधि का इतिहास खोलूँ?','health.feed.open':'आपका सोशल फीड खोलूँ?','health.progress.open':'आपकी प्रगति दिखाऊँ?','health.messages.open':'आपके संदेश खोलूँ?','health.profile.open':'आपकी प्रोफाइल खोलूँ?','health.coach.open':'हेल्थ कोच खोलूँ?','life.plan.open':'आपका डेली प्लानर खोलूँ?','life.capture':'टास्क या रिमाइंडर का ड्राफ्ट खोलूँ?'}
});
export function actionPrompt(action,lang='en'){return (prompts[lang]||prompts.en)[action];}
