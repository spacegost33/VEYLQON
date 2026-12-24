// Shared finite protocol for *suggested* workflows. No automatic execution.
// All model response fields are untrusted, even after the server validates them.
import {calculate,convert} from './agent-tools.mjs';
import {PHONE_APPS,scopeForPhoneCommand} from './phone-controls.mjs';
import {stripAirWake} from '../../health-mobile/src/air-language.mjs';

const unsafe=/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
const exact=(value,keys)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const literal=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&value.trim()===value&&!unsafe.test(value);
export const HEALTH_REVIEWS=Object.freeze(['',...['run','walk','cycle','hike'].flatMap(s=>['start','pause','resume','finish'].map(p=>s+'.'+p))]);
export const PLAN_LAUNCH_APPS=Object.freeze(Object.keys(PHONE_APPS));
// Explicit user phrasing is required. Ordinary questions, local workflows,
// arbitrary model replies and code requests never invoke the drafting endpoint.
export function modelPlanRequest(raw){
 if(typeof raw!=='string')return null;
 const text=stripAirWake(raw);
 const match=/^(?:(?:can|could|would) you (?:please )?|please )?(?:plan|draft|suggest) (?:a )?workflow(?:\s+(?:to|for)(?:\s+|$)|\s*$)([\s\S]*)$/i.exec(text);
 if(!match)return null;
 const goal=match[1].trim();
 return {goal:raw.length<=1200&&!unsafe.test(raw)&&literal(goal,1100)?goal:null};
}
const handoff=step=>['alarm','timer','launch','health'].includes(step.kind);
function checkedStep(s){
 if(exact(s,['kind'])&&['time','task-list'].includes(s.kind))return {kind:s.kind};
 if(exact(s,['kind','expression'])&&s.kind==='calculate'&&literal(s.expression,160)){
  calculate(s.expression);return {kind:'calculate',expression:s.expression};
 }
 if(exact(s,['kind','value','from','to'])&&s.kind==='convert'&&literal(s.from,32)&&literal(s.to,32)){
  convert(s.value,s.from,s.to);return {kind:'convert',value:s.value,from:s.from,to:s.to};
 }
 if(exact(s,['kind','title'])&&s.kind==='task-create'&&literal(s.title,180))return {kind:s.kind,title:s.title};
 if(exact(s,['kind','review'])&&s.kind==='health'&&HEALTH_REVIEWS.includes(s.review))return {kind:s.kind,review:s.review};
 if(exact(s,['kind','hour','minute'])&&s.kind==='alarm'&&scopeForPhoneCommand({type:'alarm',hour:s.hour,minute:s.minute}))return {kind:s.kind,hour:s.hour,minute:s.minute};
 if(exact(s,['kind','seconds'])&&s.kind==='timer'&&scopeForPhoneCommand({type:'timer',seconds:s.seconds}))return {kind:s.kind,seconds:s.seconds};
 if(exact(s,['kind','app'])&&s.kind==='launch'&&typeof s.app==='string'&&PLAN_LAUNCH_APPS.includes(s.app))return {kind:s.kind,app:s.app};
 if(exact(s,['kind','action'])&&s.kind==='media'&&scopeForPhoneCommand({type:'media',action:s.action}))return {kind:s.kind,action:s.action};
 throw Error('Unsupported workflow suggestion');
}
export function validateSuggestedDraft(value){
 if(exact(value,['kind','question'])&&value.kind==='clarify'&&literal(value.question,300))return {kind:'clarify',question:value.question};
 if(!exact(value,['kind','steps'])||value.kind!=='draft'||!Array.isArray(value.steps)||value.steps.length<1||value.steps.length>5)throw Error('Invalid workflow suggestion');
 const steps=Array.from(value.steps,checkedStep);
 if(steps.some((step,i)=>handoff(step)&&i!==steps.length-1))throw Error('A workflow handoff must be last');
 return {kind:'draft',steps};
}
