import {parsePhoneCommand} from './phone-controls.mjs';
// Normalize only explicit, single human requests; no model-generated action enters here.
export function naturalRequest(raw){
 const text=String(raw||'').trim();
 let v=text.toLowerCase().replace(/[?!.,]+$/,'').replace(/[’]/g,"'").replace(/^((hey|hello|hi) air|air)[,: ]+/,'').replace(/^(could|can|would) you (please )?/,'').replace(/^i (want (you )?to|would like to) /,'').replace(/^please /,'').replace(/ (for me|please)$/,'').replace(/ please$/,'').replace(/ for me$/,'');
 if(/^(?:(?:send|draft|compose|write)\s+(?:an?\s+)?(?:sms|text\s+message|message)\s+(?:to\s+)?|text\s+(?:to\s+)?).{1,80}?\s+(?:saying|that\s+says|with\s+the\s+message)\s+.{1,500}$/i.test(text))return {kind:'command',text};
 if(['musicSearch','webSearch','mapSearch','website'].includes(parsePhoneCommand(text)?.type))return {kind:'command',text};
 const actionWords='(?:open|launch|send|set|start|stop|record|create|add|delete|pay|buy|pause|resume|finish)';
 const actionLike=new RegExp('^(?:(?:no|do not|don[\x27]?t|never|not|maybe|if|unless)\\b[^.?!]{0,100}\\b)?'+actionWords+'\\b').test(v)||/^i have .*set (?:a )?timer/.test(v);
 if(actionLike&&/^(?:no|don'?t|do not|never|not|maybe|if|unless)\b/.test(v))return {kind:'clarify',reply:'Understood. I will not act on that request. What would you like me to do instead?'};
 if(actionLike&&!/^(?:create|add|make) (?:a )?(?:life os )?task (?:titled|called|named)\b/.test(v)&&/\b(?:and|then|also)\b.*\b(?:open|launch|send|set|start|stop|record|create|add|delete|pay|buy)\b/.test(v))return {kind:'clarify',reply:'Which action should I handle first? For a workflow, join supported explicit commands with “then”; I will review them before running.'};
 if(/^(?:stop talking|stop listening|go to sleep|sleep|that is all|that's all)$/.test(v))return {kind:'sleep'};
 if(/^(?:no,? )?not a run$/.test(v))return {kind:'clarify',reply:'Okay, no run. Which activity did you mean, sir?'};
 if(/^record marun$/.test(v))return {kind:'clarify',reply:'Did you mean record a run, sir? Please say “start tracking my run” if so.'};
 if(/^(?:start (?:tracking|recording)|record|begin tracking) (?:my |a |the )?(?:morning |evening |daily )?(?:run|running|jog|jogging)$/.test(v))return {kind:'command',text:'start tracking my run'};
 const workout=v.match(/^(start(?: tracking| recording)?|record|begin tracking|pause|resume|finish|stop|end) (?:my |a |the )?(?:morning |evening |daily )?(walk|walking|cycle|cycling|bike ride|hike|hiking)(?: activity)?$/);
 if(workout){const verb=/^(pause|resume|finish)$/.test(workout[1])?workout[1]:/^(stop|end)$/.test(workout[1])?'finish':'start';const activity=/^walk/.test(workout[2])?'walk':/^(cycle|cycling|bike)/.test(workout[2])?'cycle':'hike';return {kind:'command',text:verb+' my '+activity};}

 if(/^i have .* in \d+ (?:seconds?|minutes?|hours?),? set (?:a )?timer(?: for me)?$/.test(v))return {kind:'clarify',reply:'What exact timer duration should I set, sir?'};
 if(/^add (?:a )?task (?:called|named|titled) /i.test(v)){
  const title=text.match(/(?:called|named|titled) (.+)$/i)?.[1];if(title)return {kind:'command',text:'create Life OS task titled '+title};
 }
 if(/^what are my tasks for today$/.test(v))return {kind:'clarify',reply:'I can show recent pending Life OS tasks, but not a date-filtered list yet. Say “show my Life OS tasks” to see them.'};
 const conv=v.match(/^how many (\w+) (?:is|are) (\d+(?:\.\d+)?) (\w+)$/);if(conv)return {kind:'command',text:'convert '+conv[2]+' '+conv[3]+' to '+conv[1]};
 // Preserve message bodies, code, text, and task titles. Only narrow phone action wrappers normalize.
 const phone=parsePhoneCommand(v);if(phone&&phone.type!=='message')return {kind:'command',text:v};
 if(/^(?:open|launch) (?:spotify|instagram|youtube|youtube music|whatsapp|chrome|clock|settings|wi-fi settings|wifi settings|wi fi settings|bluetooth settings|display settings|sound settings|battery settings|battery saver settings|health|veylqon health|life os|veylqon life os|learn|veylqon learn|shop|veylqon shop)$/.test(v))return {kind:'command',text:v};
 return {kind:'command',text};
}
export function offlineClarification(raw,previous,language='en'){
 const same=String(raw||'').trim().toLowerCase()===previous;
 const v=String(raw||'').toLowerCase();
 if(language==='kn')return same?'ಸರ್, ಇನ್ನೂ ಅರ್ಥವಾಗಲಿಲ್ಲ. ಸ್ವಲ್ಪ ಬೇರೆ ರೀತಿಯಲ್ಲಿ ಹೇಳಿ.':'ಸರ್, ನಿಮಗೆ ಏನು ಬೇಕು ಎಂದು ಸ್ವಲ್ಪ ವಿವರವಾಗಿ ಹೇಳುತ್ತೀರಾ?';
 if(language==='hi')return same?'सर, अभी भी समझ नहीं आया। कृपया दूसरे शब्दों में बताइए।':'सर, आप क्या जानना या करवाना चाहते हैं? कृपया थोड़ा स्पष्ट बताइए।';
 if(/\b(?:timer|alarm)\b/.test(v))return 'Tell me the timer duration, or the alarm time with AM or PM.';
 if(/\b(?:open|launch)\b/.test(v))return 'Which supported app should I open, sir? Name it directly.';
 if(same)return 'I still could not work that out, sir. Try asking in fewer words, or enable online model answers for a general question.';
 return 'I did not understand that request, sir. Could you say what you want me to find out or do? Online model answers are optional.';
}
