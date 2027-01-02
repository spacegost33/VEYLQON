// Device actions are parsed only from explicit human speech/text. Never feed
// model-generated text or the output of another app into this command parser.
export const PHONE_SCOPES=Object.freeze(['alarm','launch','media','message','browser','volume']);
export const PHONE_SCOPE_COPY=Object.freeze({
  volume:'Change only music/media volume when you specify a percentage.',
  alarm:'Ask Android Clock to set alarms and timers you specify.',
  launch:'Open only listed installed apps or Android settings panels; AIR never silently switches connectivity or power settings.',
  media:'Request play, pause, next or previous, or ask an installed music player to search by title.',
  browser:'Send only explicitly requested search words, a public HTTPS website, or a Maps search. No screen/tab reading or location access.',
  message:'Review recipient and message, then open Android’s SMS composer. You choose whether to send.'
});
export const PHONE_APPS=Object.freeze({
  spotify:'Spotify',instagram:'Instagram',youtube:'YouTube','youtube music':'YouTube Music',
  whatsapp:'WhatsApp',chrome:'Chrome','veylqon health':'Fitvyn','veylqon life os':'Livtide','veylqon learn':'MentorSlate','veylqon shop':'Bookvyn',clock:'Clock',settings:'Settings','wifi settings':'Wi-Fi settings','bluetooth settings':'Bluetooth settings','display settings':'Display settings','sound settings':'Sound settings','battery saver settings':'Battery saver settings'
});
const APP_ALIAS=Object.freeze({'livtide':'veylqon life os','veyday':'veylqon life os','fitvyn':'veylqon health','mentorslate':'veylqon learn','mentor slate':'veylqon learn','skilqon':'veylqon learn','bookvyn':'veylqon shop','health':'veylqon health','veylqon':'veylqon health','life os':'veylqon life os','learn':'veylqon learn','shop':'veylqon shop','you tube':'youtube','you tube music':'youtube music','google chrome':'chrome','android settings':'settings','wi-fi settings':'wifi settings','wi fi settings':'wifi settings','battery settings':'battery saver settings'});
// Finite settings vocabulary, separate from the model's app-launch schema.
// Requested on/off describes the user-facing handoff, not a mutation.
export const SETTINGS_PANELS=Object.freeze({wifi:'Wi-Fi',data:'Mobile data',internet:'Internet connectivity',bluetooth:'Bluetooth',airplane:'Airplane mode',batterySaver:'Battery saver',wireless:'Wireless controls'});
const SETTINGS_ALIASES=Object.freeze({
  wifi:'wifi','wi-fi':'wifi','wi fi':'wifi',
  data:'data','mobile data':'data','cellular data':'data','mobile network':'data','cellular network':'data',
  internet:'internet','internet connection':'internet','internet connectivity':'internet',
  bluetooth:'bluetooth','blue tooth':'bluetooth',
  'airplane mode':'airplane','flight mode':'airplane','aeroplane mode':'airplane',
  'battery saver':'batterySaver','power saver':'batterySaver','power saving mode':'batterySaver','battery saving mode':'batterySaver',
  'wireless':'wireless','wireless controls':'wireless','network settings':'wireless','control panel':'wireless','quick settings':'wireless'
});
function settingsPanel(text){
  const name=raw=>Object.hasOwn(SETTINGS_ALIASES,raw)?SETTINGS_ALIASES[raw]:null;
  const toCommand=(raw,requested)=>{
    const setting=name(raw);
    if(!setting||(requested!=='open'&&setting==='wireless'))return null;
    return {type:'settingsPanel',setting,requested};
  };
  let m=text.match(/^(?:turn|switch) (on|off) (?:(?:the|my) )?(.+)$/);
  if(m)return toCommand(m[2],m[1]);
  m=text.match(/^(?:turn|switch|set) (?:(?:the|my) )?(.+?) (?:to )?(on|off)$/);
  if(m)return toCommand(m[1],m[2]);
  m=text.match(/^(enable|disable) (?:(?:the|my) )?(.+)$/);
  if(m)return toCommand(m[2],m[1]==='enable'?'on':'off');
  m=text.match(/^(?:open|show|bring up) (?:(?:the|my) )?(.+)$/);
  if(!m)return null;
  // Keep legacy, explicitly named app-settings commands unchanged.
  if(text.startsWith('open ')&&Object.hasOwn(PHONE_APPS,APP_ALIAS[m[1]]||m[1]))return null;
  return toCommand(m[1],'open')||toCommand(m[1].replace(/ (?:settings|controls|panel)$/,''),'open');
}
const NUM=Object.freeze({hundred:100,seventy:70,eighty:80,zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,ninety:90});
function asNumber(value){
  if(/^\d{1,4}$/.test(value))return Number(value);
  const pieces=value.toLowerCase().split(/[ -]+/);
  if(pieces.length===1&&Object.hasOwn(NUM,pieces[0]))return NUM[pieces[0]];
  if(pieces.length===2&&Object.hasOwn(NUM,pieces[0])&&NUM[pieces[0]]>=20&&NUM[pieces[0]]%10===0&&Object.hasOwn(NUM,pieces[1])&&NUM[pieces[1]]>0&&NUM[pieces[1]]<10)return NUM[pieces[0]]+NUM[pieces[1]];
  return NaN;
}
const NUMBER='(?:[0-9]{1,4}|[a-z]+(?:[ -][a-z]+)?)';
function clean(raw){
  if(typeof raw!=='string'||raw.length>1200||/[\u0000-\u001f\u007f]/u.test(raw))return '';
  return raw.normalize('NFKC').trim()
    .replace(/^(?:(?:hey|hello|hi)\s+air|wake\s+up\s+air)\b[,\s:]+/i,'')
    .replace(/^please\s+/i,'').replace(/\s+/g,' ');
}
export function normalizePhoneNumber(value){
  if(typeof value!=='string'||!/^\+?[\d ()-]+$/.test(value.trim()))return null;
  const digits=value.trim().replace(/[ ()-]/g,'');
  return /^\+?\d{7,15}$/.test(digits)?digits:null;
}
export const MEDIA_PLAYERS=Object.freeze(['default','spotify','youtube music']);
export function validMediaQuery(query){return typeof query==='string'&&query.length>=1&&query.length<=120&&query===query.trim()&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069;]|https?:|\b(?:then|and then)\b|\b(?:and|also)\s+(?:open|launch|set|start|send|delete|buy|pay|scroll|pause|stop|play)\b/iu.test(query);}
export const WEB_BROWSERS=Object.freeze(['default','chrome']);
export function validWebQuery(query){return typeof query==='string'&&query.length>=1&&query.length<=160&&query===query.trim()&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069;]|https?:|\b(?:then|and then)\b|\b(?:and|also)\s+(?:open|launch|set|start|send|delete|buy|pay|scroll|pause|stop|play|search)\b/iu.test(query);}
function parseAlarmTime(time){
  const normalized=time.toLowerCase().trim().replace(/\s+(?:in the )?morning$/,' am').replace(/\s+(?:in the )?(?:afternoon|evening)$/,' pm').replace(/\b(a|p)\.?\s*m\.?$/,'$1m').replace(/\s+/g,' ');
  const meridiem=normalized.match(/(?:\s*)(am|pm)$/);
  const numeric=normalized.replace(/(?:\s*)(?:am|pm)$/,'').trim();
  let h,m=0;
  let match=numeric.match(/^(\d{1,2}):(\d{2})$/);
  if(match){h=Number(match[1]);m=Number(match[2]);if(!meridiem&&h>=1&&h<=12&&!/^0/.test(match[1]))return null;}
  else if((match=numeric.match(/^(\d{1,2})\s+(\d{2})$/))){h=Number(match[1]);m=Number(match[2]);if(!meridiem&&h>=1&&h<=12&&!/^0/.test(match[1]))return null;}
  else if(meridiem){
    // "six thirty" and "seven oh five" are common recognizer transcripts.
    const parts=numeric.split(' ');
    h=asNumber(parts[0]);
    if(parts.length>1){m=asNumber(parts.slice(1).join(' ').replace(/^oh\s+/,'').replace(/^o\s+/,''));}
  } else if(/^\d{1,2}$/.test(numeric)&&Number(numeric)>=13){h=Number(numeric);}
  else return null;
  if(!Number.isInteger(h)||!Number.isInteger(m)||m<0||m>59)return null;
  if(meridiem){if(h<1||h>12)return null;h=(h%12)+(meridiem[1]==='pm'?12:0);}
  // Require AM/PM for ambiguous spoken hours; a zero-prefixed or 13–23 hour is explicit 24h.
  if(h<0||h>23)return null;
  return {hour:h,minute:m};
}
// Explicit destination only. Reject credentials, non-HTTPS, IP literals, query
// tokens, fragments, whitespace and control characters; never parse model text.
export function validWebsite(raw){
 if(typeof raw!=='string'||raw.length>240||! /^(?:https:\/\/)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?:\/[a-z0-9._~%/-]*)?$/i.test(raw)||/%(?![0-9a-f]{2})/i.test(raw)||/%(?:00|0a|0d|2f|5c)/i.test(raw))return null;
 return /^https:\/\//i.test(raw)?'https://'+raw.slice(8):'https://'+raw;
}
export function validMapQuery(query){return validWebQuery(query)&&!/[#?=&]/.test(query);}
export function parsePhoneCommand(raw){
  const original=clean(raw);
  if(!original)return null;
  // Body punctuation and case are deliberately preserved. No messages sent by AIR.
  const message=original.match(/^(?:(?:send|draft|compose|write)\s+(?:an?\s+)?(?:sms|text\s+message|message)\s+(?:to\s+)?|text\s+(?:to\s+)?)(.{1,80}?)\s+(?:saying|that\s+says|with\s+the\s+message)\s+(.{1,500})$/i);
  if(message){
    const recipient=message[1].trim(),body=message[2].trim();
    if(!recipient||!body||/\b(?:instagram|whatsapp|telegram|email)\b/i.test(recipient))return null;
    const number=normalizePhoneNumber(recipient);
    // A name must be resolved by the Android contact picker; never guess it.
    if(!number&&!/^[\p{L}][\p{L}\p{M} .'-]{0,78}$/u.test(recipient))return null;
    return {type:'message',recipient,number,body};
  }
  const single=original.replace(/^(?:(?:can|could|would) you (?:please )?|i (?:want (?:you )?to|would like to) )/i,'').replace(/^please\s+/i,'').replace(/\s+(?:please|for me)$/i,'').trim();
  const website=single.match(/^(?:open|visit|go to) (?:the )?website (.+)$/i);
  if(website){const url=validWebsite(website[1]);return url?{type:'website',url}:null;}
  const location=single.match(/^(?:show|find|search for) (.+?) (?:on|in) (?:google )?maps[.?!]?$/i)||single.match(/^(?:open (?:google )?maps and search for|search (?:google )?maps for) (.+)$/i);
  if(location){const query=location[1].trim();return validMapQuery(query)?{type:'mapSearch',query}:null;}
  const volume=single.match(/^(?:set|change|adjust|turn) (?:(?:the|my) )?(?:media |music )?volume to ([0-9]{1,3}|[a-z]+(?:[ -][a-z]+)?) ?(?:%|percent|per cent)$/i);
  if(volume){const percent=asNumber(volume[1]);return Number.isInteger(percent)&&percent>=0&&percent<=100?{type:'volume',percent}:{type:'clarify',scope:'volume',message:'Tell me the desired media volume from 0 to 100 percent.'};}
  const chromeSearch=single.match(/^(?:open|launch)\s+(?:google )?chrome\s+(?:and(?: then)?|then)\s+search(?:\s+for)?\s+(.+)$/i)||single.match(/^search\s+(?:in|on)\s+(?:google )?chrome\s+for\s+(.+)$/i)||single.match(/^search(?:\s+for)?\s+(.+?)\s+(?:in|on)\s+(?:google )?chrome[.?!]?$/i);
  const webSearch=single.match(/^(?:search\s+(?:(?:the web|google)\s+)?for|google)\s+(.+)$/i);
  const search=chromeSearch||webSearch;
  if(search){const query=search[1].trim();return validWebQuery(query)?{type:'webSearch',query,browser:chromeSearch?'chrome':'default'}:null;}
  const text=single.toLowerCase().replace(/\s+please$/,'').replace(/[.?!]+$/,'').trim();
  if(/^(?:mute (?:the |my )?(?:music|media)(?: volume)?|turn off (?:the |my )?(?:music|media) volume)$/.test(text))return {type:'volume',percent:0};
  const panel=settingsPanel(text.replace(/ (?:please|for me)$/,'').trim());
  if(panel)return panel;
  const alarm=text.match(/^(?:set\s+(?:an?\s+)?alarm\s+(?:for|at)|alarm\s+(?:for|at)|wake\s+me\s+(?:up\s+)?at)\s+(.+)$/);
  if(alarm){const time=parseAlarmTime(alarm[1]);return time?{type:'alarm',...time}:{type:'clarify',scope:'alarm',message:'Please tell me the exact alarm time, including AM or PM, or use a 24-hour time.'};}
  const timer=text.match(new RegExp('^(?:set|start)\\s+(?:an?\\s+)?timer\\s+for\\s+('+NUMBER+')\\s*(second|seconds|sec|minute|minutes|min|hour|hours|hr)$'))||text.match(new RegExp('^(?:set|start)\\s+(?:an?\\s+)?('+NUMBER+')[ -]*(second|seconds|sec|minute|minutes|min|hour|hours|hr)\\s+timer$'))||text.match(new RegExp('^timer\\s+for\\s+('+NUMBER+')\\s*(second|seconds|sec|minute|minutes|min|hour|hours|hr)$'));
  if(timer){
    const amount=asNumber(timer[1]),unit=timer[2];
    const seconds=amount*(unit.startsWith('h')?3600:unit.startsWith('m')?60:1);
    return Number.isInteger(seconds)&&seconds>=1&&seconds<=86400?{type:'timer',seconds}:{type:'clarify',scope:'alarm',message:'Please tell me a timer duration between one second and 24 hours.'};
  }
  const multi=text.match(/^(?:(?:set|start) (?:a )?timer for |timer for )(\d{1,2}) (hours?|minutes?) (?:and )?(\d{1,2}) (minutes?|seconds?)$/);
  if(multi){const first=Number(multi[1]),second=Number(multi[3]);const hours=multi[2].startsWith('h');if((hours&&!multi[4].startsWith('m'))||(!hours&&!multi[4].startsWith('s'))||second>59)return null;const seconds=first*(hours?3600:60)+second*(hours?60:1);if(seconds>=1&&seconds<=86400)return {type:'timer',seconds};return null;}
  // Only explicit song/music requests or a named music player. The query is
  // literal text sent to the installed player, never a URL or a command.
  const combined=single.match(/^(?:open|launch)\s+(spotify|youtube music)\s+(?:and(?: then)?|then)\s+(?:play|put on)\s+(?:(?:the )?(?:song|track|music)\s+)?(.+)$/i);
  if(combined){const query=combined[2].trim();if(validMediaQuery(query)&&!/(?:on|in)\s+(?:spotify|youtube music)$/i.test(query))return {type:'musicSearch',query,player:combined[1].toLowerCase()};return null;}
  const named=single.match(/^(?:play|put on)\s+(?:(?:the )?(?:song|track|music)\s+)?(.+?)\s+(?:on|in)\s+(spotify|youtube music)[.?!]?$/i);
  const generic=single.match(/^(?:play|put on)\s+(?:the )?(?:song|track|music)\s+(.+?)$/i);
  const song=named||generic;
  if(song){const query=song[1].trim();const player=named?song[2].toLowerCase():'default';if(validMediaQuery(query))return {type:'musicSearch',query,player};return null;}
  const app=text.match(/^(?:open|launch|start)\s+([a-z][a-z -]{1,39})$/);
  if(app){const id=APP_ALIAS[app[1]]||app[1];return Object.hasOwn(PHONE_APPS,id)?{type:'launch',app:id}:null;}
  if(/^(?:pause (?:the )?music|pause playback)$/.test(text))return {type:'media',action:'pause'};
  if(/^(?:play (?:the )?music|resume (?:the )?music|resume playback)$/.test(text))return {type:'media',action:'play'};
  if(/^(?:next (?:song|track)|skip (?:this |the )?(?:song|track))$/.test(text))return {type:'media',action:'next'};
  if(/^(?:previous (?:song|track)|go back (?:one |a )?(?:song|track))$/.test(text))return {type:'media',action:'previous'};
  if(/^(?:next reel|next short|scroll down|scroll to (?:the )?next reel|scroll to (?:the )?next short|swipe up)$/.test(text))return {type:'clarify',scope:'unavailable',message:'Scrolling other apps is not available in this version, sir.'};
  if(/^(?:previous reel|previous short|scroll up|swipe down)$/.test(text))return {type:'clarify',scope:'unavailable',message:'Scrolling other apps is not available in this version, sir.'};
  return null;
}
// Only an actual previous ambiguous alarm can authorize an AM/PM reply.
 // Carry no model text, or other data, and consume it after one next turn.
export function pendingAlarm(raw,{account,now=Date.now()}={}){
 const input=String(raw||'').trim().replace(/[.?!]+$/,'');
 if(!account||parsePhoneCommand(input)?.scope!=='alarm')return null;
 const am=parsePhoneCommand(input+' am'),pm=parsePhoneCommand(input+' pm');
 if(am?.type!=='alarm'||pm?.type!=='alarm'||am.minute!==pm.minute||pm.hour-am.hour!==12)return null;
 return Object.freeze({account,expires:now+45000,am:Object.freeze(am),pm:Object.freeze(pm)});
}
export function resolveAlarmFollowUp(raw,pending,{account,now=Date.now()}={}){
 if(!pending||pending.account!==account||now>=pending.expires)return null;
 const t=String(raw||'').trim().toLowerCase().replace(/[.?!]+$/,'').replace(/\./g,'');
 if(/^(?:am|a m|morning|in the morning)$/.test(t))return pending.am;
 if(/^(?:pm|p m|evening|in the evening|afternoon|in the afternoon)$/.test(t))return pending.pm;
 return null;
}
export function isPhoneControlCommand(command){return typeof command==='string'?parsePhoneCommand(command)!==null:scopeForPhoneCommand(command)!==null;}
export function scopeForPhoneCommand(c){
  if(!c||typeof c!=='object')return null;
  if(c.type==='clarify'&&typeof c.message==='string'&&['alarm','unavailable','volume'].includes(c.scope))return c.scope==='volume'?'volume':'alarm';
  if(c.type==='alarm'&&Number.isInteger(c.hour)&&c.hour>=0&&c.hour<=23&&Number.isInteger(c.minute)&&c.minute>=0&&c.minute<=59)return 'alarm';
  if(c.type==='timer'&&Number.isInteger(c.seconds)&&c.seconds>=1&&c.seconds<=86400)return 'alarm';
  if(c.type==='launch'&&Object.hasOwn(PHONE_APPS,c.app))return 'launch';
  if(c.type==='settingsPanel'&&typeof c.setting==='string'&&Object.hasOwn(SETTINGS_PANELS,c.setting)&&['open','on','off'].includes(c.requested)&&(c.requested==='open'||c.setting!=='wireless'))return 'launch';
  if(c.type==='media'&&['pause','play','next','previous'].includes(c.action))return 'media';
  if(c.type==='volume'&&Number.isInteger(c.percent)&&c.percent>=0&&c.percent<=100)return 'volume';
  if(c.type==='website'&&validWebsite(c.url)===c.url)return 'browser';
  if(c.type==='mapSearch'&&validMapQuery(c.query))return 'browser';
  if(c.type==='webSearch'&&WEB_BROWSERS.includes(c.browser)&&validWebQuery(c.query))return 'browser';
  if(c.type==='musicSearch'&&MEDIA_PLAYERS.includes(c.player)&&validMediaQuery(c.query))return 'media';
  if(c.type==='message'&&typeof c.recipient==='string'&&c.recipient.length>=1&&c.recipient.length<=80&&typeof c.body==='string'&&c.body.trim().length>0&&c.body.length<=500&&!/[\u0000-\u001f\u007f]/u.test(c.body)&&(!c.number||normalizePhoneNumber(c.number)))return 'message';
  return null;
}
export function phoneCommandPreview(c){
  if(!scopeForPhoneCommand(c))return null;
  if(c.type==='message')return {title:'Review SMS draft',detail:`To: ${c.recipient}${c.number&&c.number!==c.recipient?' ('+c.number+')':''}\nMessage: ${c.body}\nAIR will only open the draft. You send it yourself.`,requiresConfirmation:true,needsRecipient:!c.number};
  if(c.type==='alarm')return {title:'Alarm',detail:`${String(c.hour).padStart(2,'0')}:${String(c.minute).padStart(2,'0')}`,requiresConfirmation:false};
  if(c.type==='timer')return {title:'Timer',detail:`${c.seconds} seconds`,requiresConfirmation:false};
  if(c.type==='volume')return {title:'Set media volume',detail:c.percent+' percent',requiresConfirmation:false};
  if(c.type==='website')return {title:'Open website',detail:c.url,requiresConfirmation:false};
  if(c.type==='mapSearch')return {title:'Find on Maps',detail:c.query,requiresConfirmation:false};
  if(c.type==='webSearch')return {title:'Search the web',detail:c.query+' · '+(c.browser==='chrome'?'Chrome':'default browser')+' · Google search',requiresConfirmation:false};
  if(c.type==='musicSearch')return {title:'Search and play music',detail:c.query+' · '+(c.player==='default'?'Android music player':PHONE_APPS[c.player]),requiresConfirmation:false};
  if(c.type==='settingsPanel')return {title:'Open Android settings',detail:SETTINGS_PANELS[c.setting]+(c.requested==='open'?' controls':' · Switch '+c.requested+' yourself in Android'),requiresConfirmation:false};
  if(c.type==='launch')return {title:'Open app',detail:PHONE_APPS[c.app],requiresConfirmation:false};
  return {title:'Phone command',detail:c.type==='clarify'?c.message:c.action||c.direction||'',requiresConfirmation:false};
}
export async function executePhoneCommand(module,command,{confirmed=false,expectedAccount=null}={}){
  const scope=scopeForPhoneCommand(command);
  if(!scope)throw new Error('Unsupported or invalid phone command.');
  if(expectedAccount!==null&&(typeof expectedAccount!=='string'||!/^https:\/\/[a-z0-9.-]+(?::\d+)?\|[A-Za-z0-9_-]{1,160}$/i.test(expectedAccount)))throw new Error('Invalid workflow account.');
  if(command.type==='clarify')return command.message;
  if(!module?.getPermissions||!module?.execute)throw new Error('Phone controls are not available in this build.');
  if(!(await module.getPermissions())[scope])throw new Error(`Enable ${scope} permission in AIR first.`);
  if(command.type==='message'){
    if(!confirmed)throw new Error('Review and confirm the recipient and message first.');
    const number=normalizePhoneNumber(command.number||'');
    if(!number)throw new Error('Choose the recipient in Android Contacts before confirming.');
    return module.execute({...command,number,confirmed:true,...(expectedAccount?{expectedAccount}:{})});
  }
  return module.execute({...command,...(expectedAccount?{expectedAccount}:{})});
}
