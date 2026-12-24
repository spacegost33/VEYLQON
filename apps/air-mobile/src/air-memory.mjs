// Explicit, small, account-specific personal notes. This store is local-only;
// speech, cloud requests, downloaded models and tool output cannot populate it.
import {stripAirWake} from '../../health-mobile/src/air-language.mjs';
const LIMIT=8, safe=/^[\p{L}\p{N}][\p{L}\p{N} _'-]{0,34}$/u;
const bad=/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
const secret=/\b(?:password|passcode|pin code|otp|one.time password|verification code|private key|api key|access token|secret token|credit card|cvv)\b/i;
const labelOf=s=>typeof s==='string'&&safe.test(s.trim())?s.trim().toLowerCase():null;
const permitted=v=>typeof v==='string'&&v.trim()===v&&v.length>=1&&v.length<=140&&!bad.test(v)&&!secret.test(v);
export function memoryCommand(raw){
 if(typeof raw!=='string'||raw.length>1200||bad.test(raw))return null;
 const s=stripAirWake(raw).trim().replace(/^(?:(?:can|could|would) you (?:please )?|please )/i,'');
 if(/^(?:show|list|read) (?:my |the )?(?:saved |air )?notes[.?!]?$/i.test(s))return {kind:'list'};
 if(/^(?:give me (?:a |my )?(?:daily |morning )?briefing|what is my briefing|brief me)[.?!]?$/i.test(s))return {kind:'briefing'};
 const save=/^(?:remember|save (?:a |the )?note) (.{1,35}?)(?:\s*:\s*|\s+as\s+)([\s\S]+)$/i.exec(s);
 if(save){const label=labelOf(save[1]),value=save[2].trim();return label&&permitted(value)&&!secret.test(label)?{kind:'save',label,value}:{kind:'invalid'};}
 const recall=/^(?:recall|read (?:my )?note|what do you remember about) (.{1,35}?)[.?!]?$/i.exec(s);
 if(recall){const label=labelOf(recall[1]);return label?{kind:'recall',label}:{kind:'invalid'};}
 const forget=/^(?:forget|delete (?:my )?note) (.{1,35}?)[.?!]?$/i.exec(s);
 if(forget){const label=labelOf(forget[1]);return label?{kind:'delete',label}:{kind:'invalid'};}
 if(/^(?:remember\b|save (?:a |the )?note\b|forget\b|recall\b|what do you remember\b)/i.test(s))return {kind:'invalid'};
 return null;
}
export function validateNotes(value){
 if(!Array.isArray(value)||value.length>LIMIT)return [];
 const seen=new Set();
 for(const n of value){if(!n||typeof n!=='object'||Object.keys(n).length!==2||labelOf(n.label)!==n.label||seen.has(n.label)||!permitted(n.value)||secret.test(n.label))return [];seen.add(n.label);}
 return value.map(({label,value})=>({label,value}));
}
export function changeNotes(notes,action,{confirmed=false}={}){
 const old=validateNotes(notes);
 if(confirmed!==true||!action||labelOf(action.label)!==action.label||secret.test(action.label))throw Error('Review and confirm a valid note first.');
 if(action.kind==='delete')return old.filter(n=>n.label!==action.label);
 if(action.kind!=='save'||!permitted(action.value))throw Error('Unsupported note.');
 const updated=old.filter(n=>n.label!==action.label);
 if(updated.length>=LIMIT)throw Error('Your private notes are full. Delete one before saving another.');
 return [...updated,{label:action.label,value:action.value}];
}
export function noteStorageKey(preferenceKey){
 if(typeof preferenceKey!=='string'||!/^[-a-zA-Z0-9_.]{1,800}$/.test(preferenceKey))throw Error('Invalid local account.');
 return preferenceKey+'.notes.v1';
}
