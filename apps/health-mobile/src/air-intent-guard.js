// AIR commands are bounded, not open-ended tool calls. This lexical layer limits
// learned and generative suggestions to one explicitly requested action/target.
export const AIR_SERVICE_ACTIONS=Object.freeze([
 'health.run.start','health.run.pause','health.run.resume','health.run.finish',
 'health.map.open','health.history.open','health.feed.open','health.progress.open','health.messages.open','health.profile.open','health.coach.open','life.plan.open'
]);
export function normalizedAirText(raw){
 return typeof raw==='string'?raw.normalize('NFKC').toLowerCase().replace(/[’‘]/gu,"'").replace(/[\u200c\u200d]/gu,'').replace(/\s+/gu,' ').trim():'';
}
const negation=/\b(?:not|never|dont|don't|cannot|cant|can't|no|without|nahi|nahin|nahii|mat|ma?adbed[ai]|ma?adbedi|beda|bedi|madbeda|madbedi|matkar)\b|ಬೇಡ|ಮಾಡಬೇಡಿ|(?:^|[\s,.!?])ಇಲ್ಲ(?:$|[\s,.!?])|ಮಾಡಬೇಡ|मत|नहीं|न करना|ना करना/iu;
const future=/\b(?:later|tomorrow|yesterday|might|should|whether|unless|instead|imagine|pretend|quote|if|when|why|how|afterwards|next week|tonight|tomorrow morning|kal|parso|naale|nale|nalle|amele|baad me|badme|hege|maadodu|kaise)\b|ನಾಳೆ|ನಿನ್ನೆ|ಆಮೇಲೆ|ಹೇಗೆ|कल|परसों|बाद में|कैसे/iu;
const multi=/\b(?:and|or|then|also|plus|mattu|aur|phir uske baad)\b|ಮತ್ತು|ಹಾಗೂ|और|या फिर/iu;
const forbidden=/\b(?:send|publish|post|share|reply|forward|change|edit|delete|remove|erase|read aloud|call|message bhej|bhej|badal|private data|other people|someone else's|his profile|her profile|their profile|friend's profile)\b|ಕಳುಹಿಸ|ಬದಲಾಯಿಸ|ಅಳಿಸು|ಹಂಚಿಕೊಳ್ಳ|ಮೆಸೇಜ್ ಕಳುಹಿಸ|ಭೇಜ್|भेज|बदल|मिटा|हटा|शेयर|पोस्ट कर|कॉल कर/iu;
const quoted=/["“”]/u;
const unsupportedWorkout=/\b(?:walking|walk|cycling|cycle|biking|bike|swimming|swim|trek|hike|hiking|music|playlist|song|podcast|video|camera|movie|lecture|script|code|program|command)\b|ಸೈಕಲ್|ಸೈಕ್ಲಿಂಗ್|ಈಜು|ನಡಿಗೆ|ನಡೆಯು|ಪ್ಲೇಲಿಸ್ಟ್|ಹಾಡು|ವಿಡಿಯೋ|ವೀಡಿಯೋ|ಸಂಗೀತ|साइकिल|तैर|पैदल|प्लेलिस्ट|गाना|संगीत|वीडियो|फिल्म/u;
const runTarget=/\b(?:run|running|jog|jogging|ota|ooda|odta|ododu|ott|daud|daudna|daur|doud)\b|ಓಟ|ಓಡ|ರನ್|ರನ್ನಿಂಗ್|ಜಾಗಿಂಗ್|ಜೋಗಿಂಗ್|दौ[ड़ड़]|दौड़ना|रन|जॉगिंग/iu;
const genericWorkout=/\b(?:workout|activity|recording|gps tracker)\b|ವರ್ಕೌಟ್|ಚಟುವಟಿಕೆ|ರೆಕಾರ್ಡಿಂಗ್|वर्कआउट|गतिविधि|रिकॉर्डिंग/iu;
const deliberateQuestion=/^(?:what is|what's|what does|what was|what should|who|which|how|why|when|where is|where are|is my|do i need|can i|did i|am i)\b|^(?:ಏನು|ಯಾಕೆ|ಹೇಗೆ|ಯಾವ|ಎಲ್ಲಿ|ಏಕೆ)|^(?:क्या है|क्या करना|क्यों|कैसे|कौन|कहाँ)/iu;
const requestPrefix=/^(?:please|kindly|could you|can you|would you|will you|i want you to|i need you to|help me|let me)\b/iu;
const navVerb=/\b(?:open|show|display|navigate|take me|bring me|bring up|pull up|go to|lead me|connect me to|talk to|speak with|speak to|chat with|launch|torisu|torisi|thoris|hog(u|beku)|hogu|khol(?:o| do| dijiye)?|dikha(?:o| do| dijiye)?|dikhao|le ja(?:o|iye)|baat kar(?:wa|a|ni)|baat karni)\b|ತೆರೆ|ತೋರಿಸ|ತೋರಿಸಿ|ಓಪನ್|ಹೋಗು|ಹೋಗಿ|ಹೋಗ್ಬೇಕು|ಕರೆದುಕೊಂಡು|ಮಾತಾಡ|ಮಾತನಾಡ|खोल|दिखा|दिखाइए|ले चल|ले जा|बात करवा|बात करा|बात करनी/iu;
const start=/\b(?:record|recording|log|logging|track|tracking|start|begin|activate|turn on|switch on|going|on|capture|shuru|suru|chalu|record madu|record maadu|record madi|prarambha)\b|ಶುರು|ಪ್ರಾರಂಭ|ಆರಂಭ|ದಾಖಲಿಸ|ರೆಕಾರ್ಡ್|ಟ್ರ್ಯಾಕ್|ಆನ್|ಚಾಲನೆ|रिकॉर्ड|ट्रैक|शुरू|चालू|दर्ज|लॉग|ऑन|लगाओ/iu;
const resume=/\b(?:resume|resuming|continue|continuing|unpause|again|carry on|pick up|where we left off|keep recording|keep tracking|paused|matte|munduvarisu|munduvare|innomme|punah|firse|fir se|phir se|dobara|rukhi|ruki|ruka)\b|ಮುಂದುವರಿಸ|ಮತ್ತೆ|ಪುನಃ|ಪುನ:|ರಿಸ್ಯೂಮ್|ರಿಜ್ಯೂಮ್|ವಿರಾಮಗೊಂಡ|फिर|दोबारा|जारी|रिज्यूम|रुकी|रुके|रुका/iu;
const pauseExplicit=/\b(?:pause|pausing|hold|hold off|breather|break|temporarily|temporary|rest|swalpa|solpa|thodi der|kuch der|for a (?:little )?(?:bit|minute|moment|while)|for now)\b|ಸ್ವಲ್ಪ|ವಿರಾಮ|ತಾತ್ಕಾಲಿಕ|ಪಾಸ್|ಪಾಜ್|ತಡೆಹಿಡಿ|पॉज|पॉज़|विराम|थोड़ी देर|कुछ देर|होल्ड/iu;
const finishExplicit=/\b(?:finish|finishing|end|ending|complete|wrap up|close out|mugisu|mugisi|khatam|khatham|samapt)\b|ಮುಗಿಸ|ಮುಕ್ತಾಯ|ಕೊನೆಗೊಳಿಸ|समाप्त|खत्म|ख़त्म|पूर[ाीे]/iu;
const stop=/\b(?:stop|halt|off|nilsu|nilsi|nilisu|band|rok|roko|rokna)\b|ನಿಲ್ಲಿಸ|ನಿಲ್ಸು|ಆಫ್|बंद|रोक/iu;
const targetRules=[
 ['health.map.open',/\b(?:maps?|map view|nakshe)\b|ಮ್ಯಾಪ್|ನಕ್ಷೆ|मैप|नक्श|मानचित्र/iu],
 ['health.history.open',/\b(?:history|(?:activity|workout|run) log|archive|(?:old|past|previous|prior|completed|recorded) (?:runs|workouts|activities|activity)|hindina (?:runs?|ota|workouts?))\b|ಹಿಸ್ಟರಿ|ಇತಿಹಾಸ|ಹಿಂದಿನ ಓಟ|ಹಿಂದಿನ ವ್ಯಾಯಾಮ|हिस्ट्री|इतिहास|पिछली दौड़|पुरानी गतिविध|पुराने वर्कआउट/iu],
 ['health.feed.open',/\b(?:feed|social timeline|friends activity)\b|ಫೀಡ್|फीड|फ़ीड/iu],
 ['health.progress.open',/\b(?:progress|statistics|stats|analytics|dashboard|weekly overview)\b|ಪ್ರಗತಿ|ಪ್ರೋಗ್ರೆಸ್|ಅಂಕಿಅಂಶ|प्रगति|प्रोग्रेस|आँक(?:ड\u093c?|ड़)े|आंक(?:ड\u093c?|ड़)े/iu],
 ['health.messages.open',/\b(?:messages?|inbox|dms?|direct messages|message list|message screen)\b|ಸಂದೇಶ|ಮೆಸೇಜ್|ಇನ್.?ಬಾಕ್ಸ್|मैसेज|मेसेज|संदेश|इनबॉक्स/iu],
 ['health.profile.open',/\b(?:profile|athlete page)\b|ಪ್ರೊಫೈಲ್|ಪ್ರೋಫೈಲ್|प्रोफाइल|प्रोफ़ाइल/iu],
 ['health.coach.open',/\b(?:coach|trainer|training assistant|fitness assistant)\b|ಕೋಚ್|कोच|ट्रेनर/iu],
 ['life.plan.open',/\b(?:planner|daily planning|day planning|day plan|plan (?:my |the |this )?day|plan today|(?:organize|organise|schedule|plan) (?:my |the rest of |rest of )?today|today schedule|day schedule)\b|ದಿನದ ಯೋಜನೆ|ದಿನ.*ಪ್ಲಾನ್|ದಿನ.*ಪ್ಲಾನರ್|ದಿನವನ್ನು ಯೋಜಿ|ದಿನಚರಿ ಯೋಜ|दिन.*प्लान|दिन.*योजना|डेली प्लानर|आज.*प्लान/iu]
];
const planVerb=/\b(?:plan|organize|organise|schedule|help me organize|help me plan|maadu|madu|maadi|madi|karo|kar do|kar dijiye)\b|ಯೋಜಿ|ಪ್ಲಾನ್ ಮಾಡ|ಸಹಾಯ ಮಾಡ|योजना बन|प्लान कर/iu;
const coachVerb=/\b(?:speak with|speak to|talk to|talk with|connect me|coach jote|coach jothe|coach se baat)\b|ಮಾತಾಡ|ಮಾತನಾಡ|बात करवा|बात करा|बात करनी/iu;
const thirdPerson=/\b(?:his|her|their|friend's|partner's|someone else's|another person's|[a-z]{2,}'s)\s+(?:(?:activity|workout|health|training|run|running|social|fitness) )?(?:profile|messages|inbox|history|activities|workouts)\b|ಅವರ|ಬೇರೆ ಸ್ನೇಹಿತ|ಸ್ನೇಹಿತನ|उसका|उसकी|मेरे दोस्त|किसी और/iu;
export function blocksExplicitAirAction(raw){
 const text=normalizedAirText(raw);
 if(!text||text.length>240)return true;
 if(quoted.test(text)||negation.test(text)||future.test(text)||multi.test(text)||forbidden.test(text)||thirdPerson.test(text))return true;
 const timing=text.replace(/\bafter (?:the |a |my )?pause\b|\bafter (?:i|we) stopped for a (?:break|rest)\b|ವಿರಾಮದ ನಂತರ|पॉज के बाद|विराम के बाद/giu,'');
 if(/\b(?:after|before)\b|ನಂತರ|ಆದ ಮೇಲೆ|ಮೊದಲು|के बाद|से पहले/iu.test(timing))return true;
 // Permit explicit requests that happen to end with a question mark; refuse discussion.
 return deliberateQuestion.test(text)&&!requestPrefix.test(text);
}
function workoutPhase(text){
 const a=start.test(text)&&(!/\bgoing\b/iu.test(text)||/\b(?:get|keep|tracker|track|record|log)\b/iu.test(text)),r=resume.test(text),p=pauseExplicit.test(text),f=finishExplicit.test(text),s=stop.test(text)&&!/(?:where we left off|after (?:i|we) stopped for a (?:break|rest))/iu.test(text);
 const priorPause=/\bafter (?:the |a |my )?pause\b|\bafter (?:i|we) stopped for a (?:break|rest)\b|ವಿರಾಮಗೊಂಡ|paused recording|paused run|paused workout/iu.test(text);
 const clearStart=/\b(?:start|begin|activate|turn on|switch on|shuru|chalu)\b|ಶುರು|ಪ್ರಾರಂಭ|ಆರಂಭ|शुरू|चालू/iu.test(text);
 // "continue recording" and "start again" are resume; "pause recording
 // temporarily" is pause. A contradictory phase is never auto-resolved.
 if(r&&((p&&!priorPause)||f||s))return null;
 if(clearStart&&!r&&(p||f||s))return null;
 if(p&&f)return null;
 if(f)return 'health.run.finish';
 if(r)return 'health.run.resume';
 if(p)return 'health.run.pause';
 if(s)return 'health.run.finish';
 if(a)return 'health.run.start';
 return null;
}
export function airCommandEvidence(raw){
 const text=normalizedAirText(raw);
 if(blocksExplicitAirAction(text))return null;
 const targets=targetRules.filter(([,pattern])=>pattern.test(text)).map(([action])=>action);
 if(targets.length>1)return null;
 if(targets[0]==='health.map.open'&&/\b(?:weather|forecast|rain|traffic|flight|world|outside my area)\b|ಹವಾಮಾನ|ಮಳೆ|ಟ್ರಾಫಿಕ್|मौसम|बारिश|ट्रैफिक/iu.test(text))return null;
 const run=runTarget.test(text),generic=genericWorkout.test(text),phase=(run||generic)&&!unsupportedWorkout.test(text)?workoutPhase(text):null;
 if(targets.length){
  const action=targets[0],explicit=navVerb.test(text)||(action==='life.plan.open'&&planVerb.test(text))||(action==='health.coach.open'&&coachVerb.test(text));
  // A run word in "show my running progress" is not a recording instruction.
  // Contradictory run control + screen navigation is ambiguous.
  if(phase&&/\b(?:start|pause|resume|finish|stop|end|record|track)\b|ಶುರು|ವಿರಾಮ|ಮುಕ್ತಾಯ|शुरू|पॉज|खत्म/iu.test(text))return null;
  return explicit?{action,strong:true}:null;
 }
 if(!phase||(!run&&phase==='health.run.start'))return null;
 return {action:phase,strong:run||/\b(?:pause|resume|finish|stop|continue)\b|ವಿರಾಮ|ಮುಂದುವರಿಸ|ಮುಗಿಸ|पॉज|जारी|खत्म/iu.test(text)};
}
