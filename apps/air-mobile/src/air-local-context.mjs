// Local-only bounded follow-up arithmetic. Never use model output, device
// status or private records as a calculation operand; never infer actions.
import {stripAirWake,airLanguages} from '../../health-mobile/src/air-language.mjs';

const MAX=1e15;
const number=/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?$/i;
const wordNum=Object.freeze({zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90});
const NUM='(?:-?\\d+(?:\\.\\d+)?|[a-z]+(?:[ -][a-z]+)?)';
const clean=raw=>typeof raw==='string'&&raw.length<=160?stripAirWake(raw).normalize('NFKC').toLowerCase().replace(/’/g,"'").replace(/[?!.।]+$/u,'').replace(/^(?:(?:can|could|would) you (?:please )?|please )/,'').replace(/ (?:please|for me)$/,'').replace(/\s+/g,' ').trim():'';
function numeric(v){
 if(number.test(v)){const n=Number(v);return Number.isFinite(n)&&Math.abs(n)<=MAX?n:NaN}
 if(Object.hasOwn(wordNum,v))return wordNum[v];
 const parts=v.split(/[ -]/);
 if(parts.length===2&&Object.hasOwn(wordNum,parts[0])&&Object.hasOwn(wordNum,parts[1])&&wordNum[parts[0]]>=20&&wordNum[parts[0]]%10===0&&wordNum[parts[1]]>0&&wordNum[parts[1]]<10)return wordNum[parts[0]]+wordNum[parts[1]];
 return NaN;
}
export function rememberLocalNumber(answer,{account,now=Date.now()}={}){
 if(typeof answer!=='string'||!number.test(answer)||!account||!Number.isFinite(now))return null;
 const value=Number(answer);return Number.isFinite(value)&&Math.abs(value)<=MAX?{account,value,expires:now+90000}:null;
}
function localResult(value){
 if(!Number.isFinite(value)||Math.abs(value)>MAX)return {reply:'Arithmetic result outside the supported range.',number:null};
 const string=String(Number(value.toPrecision(14)));
 return {reply:string,number:string};
}
function arithmetic(op,a,b){
 if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a)>MAX||Math.abs(b)>MAX||(op==='/'&&b===0))return {reply:op==='/'&&b===0?'Cannot divide by zero':'Use numbers in the supported range.',number:null};
 const n=op==='+'?a+b:op==='-'?a-b:op==='*'?a*b:a/b;
 return localResult(n);
}
export function localFollowUp(raw,memory,{account,now=Date.now()}={}){
 const text=clean(raw);
 const double=/^(?:and )?(?:double|halve) (?:it|that|the result)$/.test(text);
 const multiply=text.match(new RegExp('^(?:and )?(multiply|divide) (?:it|that|the result) by ('+NUM+')$'));
 const add=text.match(new RegExp('^(?:and )?(add|subtract) ('+NUM+') (to|from) (?:it|that|the result)$'));
 const percent=text.match(new RegExp('^(?:what(?: is|\'s) )?('+NUM+') (?:percent|per cent|%) of (?:it|that|the result)$'));
 if(!double&&!multiply&&!add&&!percent)return null;
 if(!memory||memory.account!==account||!Number.isFinite(memory.expires)||memory.expires<now||memory.expires>now+90000||!Number.isFinite(memory.value))return {reply:'Please ask for a calculation first, then refer to that result.',number:null};
 if(double)return arithmetic(text.includes('double')?'*':'/',memory.value,2);
 if(multiply)return arithmetic(multiply[1]==='multiply'?'*':'/',memory.value,numeric(multiply[2]));
 if(add){
  if((add[1]==='add'&&add[3]!=='to')||(add[1]==='subtract'&&add[3]!=='from'))return {reply:'Please use “add to” or “subtract from”.',number:null};
  return arithmetic(add[1]==='add'?'+':'-',memory.value,numeric(add[2]));
 }
 return arithmetic('*',memory.value,numeric(percent[1])/100);
}
export function localUtility(raw,{language='en',now=new Date()}={}){
 const text=clean(raw);if(!text)return null;
 const percentage=text.match(new RegExp('^(?:calculate |what(?: is|\'s) )?('+NUM+') (?:percent|per cent|%) of ('+NUM+')$'));
 if(percentage)return arithmetic('*',numeric(percentage[1])/100,numeric(percentage[2]));
 const temperature=text.match(/^convert (-?\d+(?:\.\d+)?)\s*(?:degrees? )?(celsius|fahrenheit|kelvin|°c|°f|c|f|k) (?:to|in) (celsius|fahrenheit|kelvin|°c|°f|c|f|k)$/u);
 if(temperature){
  const map={celsius:'C',fahrenheit:'F',kelvin:'K','°c':'C','°f':'F',c:'C',f:'F',k:'K'};
  const from=map[temperature[2]],to=map[temperature[3]],n=Number(temperature[1]);
  const c=from==='C'?n:from==='F'?(n-32)*5/9:n-273.15;
  if(!Number.isFinite(c)||c< -273.15-1e-10)return {reply:'That is below absolute zero or outside the supported range.',number:null};
  const result=localResult(to==='C'?c:to==='F'?c*9/5+32:c+273.15);
  return result.number===null?result:{reply:result.reply+(to==='K'?' K':' °'+to),number:null};
 }
 let days=null;
 if(/^(?:what (?:day is it|day is today|day of the week is it)|what is today's day|tell me the day)$/.test(text))days=0;
 else if(/^(?:what (?:is|will be) (?:the )?date tomorrow|what(?:'s| is) tomorrow's date|what day is tomorrow|tomorrow's date)$/.test(text))days=1;
 else if(/^(?:what (?:was|is) (?:the )?date yesterday|what was yesterday's date|what day was yesterday|yesterday's date)$/.test(text))days=-1;
 if(days!==null){const d=new Date(now);d.setDate(d.getDate()+days);const locale=airLanguages[language]||airLanguages.en;return {reply:new Intl.DateTimeFormat(locale,{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(d),number:null}}
 return null;
}
export function deviceStatusRequest(raw){
 const text=clean(raw);
 if(/^(?:(?:what(?: is|'s) (?:my |the |my phone's )?)?(?:battery(?: level| percentage| status)?|phone battery(?: level)?)|how much battery (?:do i have|is left)|is my phone charging|check (?:the |my )?battery)$/.test(text))return 'battery';
 if(/^(?:(?:what(?: is|'s)|check|tell me) (?:my |the )?(?:music|media) volume(?: level| percentage)?|how loud is (?:my |the )?(?:music|media) volume)$/.test(text))return 'mediaVolume';
 if(/^(?:check (?:my |the )?(?:phone )?(?:storage|memory|ram)|how much (?:free )?(?:storage|memory|ram) (?:is left|do i have)|what is my (?:phone )?(?:storage|memory|ram))$/.test(text))return text.includes('storage')?'storage':'memory';
 return null;
}
// Bridge returns bounded typed status data; do not forward it to the model.
export async function readDeviceStatus(module,kind,account){
 if(typeof account!=='string'||!/^https:\/\/[a-z0-9.-]+(?::\d+)?\|[A-Za-z0-9_-]{1,160}$/i.test(account)||!['battery','mediaVolume','memory','storage'].includes(kind))throw Error('Invalid device status request.');
 if(!module?.getPermissions||!module?.getDeviceStatus)throw Error('Device status requires the updated Android app.');
 const allowed=await module.getPermissions();
 if(allowed?.deviceStatus!==true)throw Error('Enable the separate device status permission in AIR settings.');
 const data=await module.getDeviceStatus(account,kind);
 if(kind==='battery'&&data&&Number.isInteger(data.percent)&&data.percent>=0&&data.percent<=100&&['charging','full','discharging','not charging','unknown'].includes(data.status))return 'Battery is at '+data.percent+' percent'+(data.status==='unknown'?'. Charging status is unknown.':', '+data.status+'.');
 if(kind==='mediaVolume'&&data&&Number.isInteger(data.max)&&data.max>0&&data.max<=200&&Number.isInteger(data.level)&&data.level>=0&&data.level<=data.max)return 'Media volume is '+data.level+' out of '+data.max+' ('+Math.round(100*data.level/data.max)+' percent).';
 if(['memory','storage'].includes(kind)&&data&&Number.isSafeInteger(data.freeBytes)&&Number.isSafeInteger(data.totalBytes)&&data.totalBytes>0&&data.freeBytes>=0&&data.freeBytes<=data.totalBytes)return (data.freeBytes/1073741824).toFixed(1)+' GiB of '+(data.totalBytes/1073741824).toFixed(1)+' GiB '+(kind==='memory'?'RAM':'internal storage')+' available.';
 throw Error('Android returned an unavailable device status.');
}
