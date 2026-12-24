// A bounded, user-selected source can be explained or revised by AIR. It is
// distinct from the company's source tree and has no file-system API.
import {validArtifact} from './agent-tools.mjs';

export const CODE_REQUEST_LIMIT=1200;
export const CODE_SOURCE_LIMIT=4800;
const extensionLanguage=Object.freeze({py:'python',js:'javascript',ts:'typescript',html:'html',css:'css',java:'java',kt:'kotlin',c:'c',cpp:'cpp',rs:'rust',sql:'sql',json:'json',md:'markdown',txt:'text',go:'go',sh:'shell'});
const dangerousText=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u;
const secretText=/(?:-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[A-Za-z0-9_-]{30,}|sk-(?:proj-)?[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16})\b|\b(?:api[_-]?key|secret[_-]?key|password|access[_-]?token|private[_-]?key|client[_-]?secret|database[_-]?url)\s*[:=]\s*["'][^"'\n]{4,}["'])/i;
const privateNames=/(?:^|[_-])(?:credentials?|secrets?|passwords?|private[_-]?key|tokens?|env)(?:[_-]|\.|$)/i;
const strict=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const bounded=text=>typeof text==='string'&&text.trim()&&text.length<=CODE_SOURCE_LIMIT&&!dangerousText.test(text);
export function sourceForWorkspace(filename,content){
 if(typeof filename!=='string'||privateNames.test(filename)||!bounded(content)||secretText.test(content))return null;
 const ext=filename.split('.').at(-1);
 if(!Object.hasOwn(extensionLanguage,ext))return null;
 try{return Object.freeze(validArtifact({filename,language:extensionLanguage[ext],content}))}catch{return null}
}
export function workspaceRequest(text){
 if(typeof text!=='string'||!text.trim()||text.length>CODE_REQUEST_LIMIT||dangerousText.test(text)||secretText.test(text))return null;
 return text.trim();
}
export function validWorkspaceContext(value){
 if(!strict(value,['operation','source'])||!['explain','revise'].includes(value.operation)||!strict(value.source,['filename','language','content']))return null;
 const source=sourceForWorkspace(value.source.filename,value.source.content);
 return source&&source.language===value.source.language?Object.freeze({operation:value.operation,source}):null;
}
export function validWorkspaceResult(context,artifact){
 if(!context)throw Error('Missing source review.');
 if(context.operation==='explain'){
  if(artifact!==null)throw Error('Unexpected replacement for an explanation.');
  return null;
 }
 if(!artifact||artifact.filename!==context.source.filename||artifact.language!==context.source.language||artifact.content===context.source.content||!bounded(artifact.content))throw Error('Expected a changed replacement of the reviewed source.');
 return Object.freeze(validArtifact(artifact));
}
// Full before/after text is always shown separately. The middle-range diff
// is deliberately simple and deterministic (not a model-provided patch).
// Retain unchanged prefix/suffix lines to keep reviews quick on low-end phones.
export function reviewMiddleDiff(before,after){
 const a=before.split('\n'),b=after.split('\n');let start=0,end=0;
 while(start<a.length&&start<b.length&&a[start]===b[start])start++;
 while(end<a.length-start&&end<b.length-start&&a[a.length-1-end]===b[b.length-1-end])end++;
 return {unchangedPrefix:start,unchangedSuffix:end,removed:a.slice(start,a.length-end).map(x=>'- '+x),added:b.slice(start,b.length-end).map(x=>'+ '+x)};
}
