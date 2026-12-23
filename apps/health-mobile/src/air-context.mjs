// A short, in-memory history of completed model answers only. Callers keep
// separate local and hosted histories. Never add device commands or messages.
export const AIR_CONTEXT_TURNS=3;
export const AIR_CONTEXT_REQUEST=320;
export const AIR_CONTEXT_REPLY=480;
const nonEmpty=(v,max)=>typeof v==='string'&&!!v.trim()&&v.length<=max;
export function validAirHistory(value){
 return Array.isArray(value)&&value.length<=AIR_CONTEXT_TURNS&&value.every(t=>t&&typeof t==='object'&&!Array.isArray(t)&&Object.keys(t).length===2&&nonEmpty(t.request,AIR_CONTEXT_REQUEST)&&nonEmpty(t.reply,AIR_CONTEXT_REPLY));
}
export function rememberAirAnswer(history,request,reply){
 if(typeof request!=='string'||typeof reply!=='string'||!request.trim()||!reply.trim())return validAirHistory(history)?history:[];
 return [...(validAirHistory(history)?history:[]),{request:request.trim().slice(0,AIR_CONTEXT_REQUEST),reply:reply.trim().slice(0,AIR_CONTEXT_REPLY)}].slice(-AIR_CONTEXT_TURNS);
}
export function airHistoryMessages(history,{local=false}={}){
 if(!validAirHistory(history))return [];
 return history.slice(local?-2:-AIR_CONTEXT_TURNS).flatMap(t=>[
  {role:'user',content:local?t.request.slice(0,220):t.request},
  {role:'assistant',content:local?t.reply.slice(0,320):t.reply}
 ]);
}
