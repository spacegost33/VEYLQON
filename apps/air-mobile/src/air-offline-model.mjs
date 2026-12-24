// Qwen official GGUF; immutable revision + exact byte count and content digest.
// Download only after the owner approves. No personal/account data is involved.
export const AIR_MODEL_PACK=Object.freeze({
 id:'qwen-lite',name:'AIR Local Lite',model:'Qwen2.5-0.5B-Instruct Q4_K_M',
 url:'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf',
 bytes:491400032,sha256:'74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db',
 minRam:2.7*1024**3,minAvailable:750*1024**2,minFree:800*1024**2
});
export function modelReadiness(device,{install=false}={}){
 if(!device?.supported||!Number.isFinite(device.totalRam)||!Number.isFinite(device.availableRam)||!Number.isFinite(device.freeBytes))return 'On-device AI requires a supported 64-bit ARM Android phone.';
 if(device.totalRam<AIR_MODEL_PACK.minRam)return 'At least 3 GB advertised device RAM is recommended. Use the built-in local commands instead.';
 if(device.lowMemory||device.availableRam<AIR_MODEL_PACK.minAvailable)return 'Close other apps to free available memory.';
 if(install&&device.freeBytes<AIR_MODEL_PACK.minFree)return 'Free at least 800 MB of device storage before downloading.';
 return '';
}
export function verifiedModelFile(file,digest){return !!file?.exists&&!file.isDirectory&&file.size===AIR_MODEL_PACK.bytes&&digest===AIR_MODEL_PACK.sha256;}
export function localRuntimeOptions(model){return {model,n_ctx:1024,n_batch:64,n_threads:2,n_gpu_layers:0,use_mlock:false,use_mmap:true};}
export function localPrompt(raw,language='en'){
 const text=typeof raw==='string'?raw.trim():'';
 if(!text||text.length>1200||!['en','kn','hi'].includes(language)||/[\u0000-\u001f\u007f]/u.test(text))return null;
 return [{role:'system',content:'You are AIR, a small offline text assistant from VEYLQON. Use a calm, restrained tactical personality. Say “Copy, sir”, “Stand by”, or “Negative, sir” sparingly when appropriate. Give natural explanations and never confuse acknowledgment with successful action. Give a concise helpful answer in '+language+', adapt to the immediate conversation, and avoid repetitive stock phrases. Be honest that you are an AI. You have no tools, internet, account, phone controls or environment access. You cannot open, send, edit, install or perform anything; explain or ask clarification only. Never claim actions completed, infer private data or make up current facts. Say when uncertain. Do not reveal private reasoning. Do not give professional medical, legal or financial advice.'},{role:'user',content:text}];
}
export function localModelText(raw){
 if(typeof raw!=='string'||!raw.trim()||raw.length>2500)return null;
 const text=raw.replace(/<think>[\s\S]*?<\/think>/gi,'').trim();
 if(!text||/<\/?think>|<\|(?:im_start|im_end|endoftext)\|>/i.test(text)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text))return null;
 // Reject likely completion claims from this text-only model. The model is
 // never a source of an action, message, or executable artifact.
 if(/\b(?:i(?:'ve| have| just)? (?:sent|opened|set|deleted|executed|installed|purchased|transferred|changed|called|recorded)|(?:alarm|timer|message|task|app) (?:has been |was |is now )?(?:sent|set|opened|created|deleted|started)|done, sir)\b/i.test(text))return null;
 return text.slice(0,1200);
}
const normalized=raw=>String(raw||'').normalize('NFKC').toLowerCase().trim().replace(/[?.!]+$/,'').replace(/^(?:hey air[, ]+|please )/,'');
export function offlineHelp(raw,language='en'){
 if(language!=='en')return null;
 const t=normalized(raw);
 if(/^(?:are you offline|can you (?:work|answer) offline|how does offline mode work|what can you do offline|do you need internet|is internet required)$/.test(t))
  return 'Time, date, arithmetic, and approved phone commands work without a hosted model. With AIR Local Lite installed and enabled, I can also answer some questions on-device. Current online information, account data and complex tasks need a connection.';
 if(/^(?:what (?:is|does) (?:air local lite|the offline model|offline ai model)(?: do)?|how (?:can i|do i) (?:install|download) (?:the )?(?:offline )?model)$/.test(t))
  return 'AIR Local Lite is an optional small Qwen model. Go to Settings, Tools, then Offline answers to download it over Wi-Fi. It uses about 491 MB and gives text answers, not phone actions.';
 if(/^(?:who (?:made|created|developed) you|who is your developer|who created air)$/.test(t))
  return 'I am AIR, part of the VEYLQON ecosystem.';
 if(/^(?:what(?: is|'s) pi|value of pi)$/.test(t))return 'Pi is approximately 3.14159265.';
 if(/^(?:what is a kilobyte|how many bytes (?:in|are in) a kilobyte)$/.test(t))return 'A decimal kilobyte is 1,000 bytes; a kibibyte is 1,024 bytes.';
 return null;
}
export function offlineFallback(raw,previous,language='en',{onlineFailed=false,installed=false,partial=false}={}){
 const t=normalized(raw),same=t===previous;
 const help=offlineHelp(raw,language);if(help)return help;
 if(language==='kn')return onlineFailed?'ಸರ್, ಆನ್‌ಲೈನ್ ಉತ್ತರ ಸಿಗಲಿಲ್ಲ. ಸಮಯ, ಲೆಕ್ಕ ಅಥವಾ ಬೆಂಬಲಿತ ಫೋನ್ ಕೆಲಸಗಳನ್ನು ಕೇಳಬಹುದು. ದೊಡ್ಡ ಪ್ರಶ್ನೆಗಳಿಗೆ ಸಂಪರ್ಕ ಬೇಕಾಗಬಹುದು.':same?'ಸರ್, ಬೇರೆ ರೀತಿಯಲ್ಲಿ ಕೇಳಿ. ಸಮಯ, ಲೆಕ್ಕ ಅಥವಾ ಬೆಂಬಲಿತ ಫೋನ್ ಕೆಲಸಗಳನ್ನು ಕೇಳಬಹುದು.':'ಸರ್, ಈ ಪ್ರಶ್ನೆಗೆ ಸ್ಥಳೀಯ ಉತ್ತರ ಸಿಗಲಿಲ್ಲ. ಸಮಯ, ಲೆಕ್ಕ ಅಥವಾ ಬೆಂಬಲಿತ ಫೋನ್ ಕೆಲಸಗಳನ್ನು ಹೇಳಿ.';
 if(language==='hi')return onlineFailed?'सर, ऑनलाइन उत्तर उपलब्ध नहीं हुआ। समय, गणना या समर्थित फोन काम पूछ सकते हैं। बड़े सवालों के लिए कनेक्शन चाहिए हो सकता है।':same?'सर, दूसरे शब्दों में पूछें। समय, गणना या समर्थित फोन काम बता सकते हैं।':'सर, इस सवाल का स्थानीय जवाब नहीं मिला। समय, गणना या समर्थित फोन काम पूछें।';
 const prefix=partial?'The online reply was interrupted. ':onlineFailed?'Negative, sir. The online model is unavailable. ':'';
 if(/\b(?:weather|news|latest|current price|today's price|live score)\b/.test(t))return prefix+'That needs current online information. I cannot verify it offline.';
 if(/\b(?:timer|alarm)\b/.test(t))return prefix+'Tell me the timer duration, or the alarm time with AM or PM.';
 if(/\b(?:open|launch)\b/.test(t))return prefix+'Name the supported app you want to open, sir.';
 if(/\b(?:scroll|swipe|reel)\b/.test(t))return prefix+'I cannot control the scrolling inside another app. I can open supported apps.';
 if(/\b(?:write|fix|generate|debug)\b.*\b(?:program|code|script|app|python|javascript)\b/.test(t))return prefix+'Complex code drafts need the connected Agent. The offline model can only give a short text answer; no code has run.';
 return prefix+(same?'I still cannot answer that locally, sir. ':'I cannot answer that locally yet, sir. ')+(installed?'Try a shorter question. ':'Download AIR Local Lite in Settings for optional offline questions, or turn on online answers. ')+'Time, calculations, alarms and other supported local commands are still available in a signed-in session.';
}

// Deadline only for *read-only* ordinary answer streaming, so an outage cannot
// keep AIR waiting on an unresponsive provider for a whole voice conversation.
// Once actual text has started, let its existing total timeout finish. Late
// events after cancellation are ignored. Never use this for mutating calls.
export async function boundedCloudAnswer(stream,options,{firstTextMs=8000,signal=options.signal}={}){
 const control=new AbortController();
 let timer,settled=false,firstText=false;
 const stop=()=>control.abort();
 if(signal?.aborted)throw Error('Cancelled');
 let interrupt;
 const boundary=new Promise((_,reject)=>{interrupt=reject});
 const abort=()=>{stop();interrupt(Error('Cancelled'))};
 signal?.addEventListener('abort',abort,{once:true});
 timer=setTimeout(()=>{if(!firstText){stop();interrupt(Error('Online first reply timed out'))}},firstTextMs);
 const active=()=>!settled&&!control.signal.aborted&&!signal?.aborted;
 const wrapped={...options,signal:control.signal,
  onStart:(...x)=>{if(active())options.onStart?.(...x)},
  onDelta:(...x)=>{if(active()){if(typeof x[0]==='string'&&x[0].trim()&&!firstText){firstText=true;clearTimeout(timer)}options.onDelta?.(...x)}},
  onSentence:(...x)=>{if(active())options.onSentence?.(...x)}};
 try{return await Promise.race([Promise.resolve().then(()=>stream(wrapped)),boundary]);}
 finally{settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);stop();}
}
