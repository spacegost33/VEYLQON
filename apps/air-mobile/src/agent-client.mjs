import {readAirLines} from '../../health-mobile/src/air-stream.mjs';
import {validAirHistory} from '../../health-mobile/src/air-context.mjs';
import {validArtifact} from './agent-tools.mjs';
import {validWorkspaceContext,validWorkspaceResult,workspaceRequest} from './air-code-workspace.mjs';
const LANGS=['en','kn','hi','auto'];
const verify=({origin,token})=>{
 if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)||typeof token!=='string'||!token.trim()||/\s/.test(token))throw Error('Sign in to AIR first');
 return origin;
};
export async function streamAirAgent({origin,token,text,language='auto',history=[],artifactContext=null,refineConsent=false,workspaceContext=null,workspaceConsent=false,signal,fetcher=fetch,onTool,onStart}){
 verify({origin,token});
 if(typeof text!=='string'||!text.trim()||text.length>1200||!LANGS.includes(language)||!validAirHistory(history))throw Error('Invalid AIR Agent request');
 if(artifactContext!==null){if(refineConsent!==true)throw Error('Confirm sending the current code draft first.');artifactContext=validArtifact(artifactContext)}
 if(workspaceContext!==null){if(workspaceConsent!==true||artifactContext||history.length||!workspaceRequest(text)||!(workspaceContext=validWorkspaceContext(workspaceContext)))throw Error('Confirm valid exact source and request first.');}
 const ctl=new AbortController(),abort=()=>ctl.abort(),timer=setTimeout(abort,40000);
 signal?.addEventListener('abort',abort,{once:true});
 let started=false,done=null,tools=[],lang=language;
 try{
  if(signal?.aborted)throw Error('Request cancelled');
  const response=await fetcher(origin+'/api/ai/air-agent',{method:'POST',credentials:'omit',redirect:'error',signal:ctl.signal,
   headers:{'Content-Type':'application/json',Accept:'application/x-ndjson',Authorization:'Bearer '+token},
   body:JSON.stringify({consent:true,agentConsent:true,provider:'veylqon',text:text.trim(),language,...(history.length?{history,historyConsent:true}:{}),...(artifactContext?{artifactContext,refineConsent:true}:{}),...(workspaceContext?{workspaceContext,workspaceConsent:true}:{})})});
  if(!response.ok)throw Error(response.status===503?'AIR Agent model is not configured.':response.status===429?'AIR Agent is busy. Try again shortly.':'AIR Agent could not connect.');
  if(!/^application\/x-ndjson(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw Error('AIR Agent protocol unavailable.');
  for await(const line of readAirLines(response.body,{maxBytes:65536,maxLine:32768,signal:ctl.signal})){
   if(!line)continue;
   const event=JSON.parse(line);
   if(done)throw Error('Unexpected AIR Agent stream data');
   if(event.type==='start'&&!started&&LANGS.slice(0,3).includes(event.language)){started=true;lang=event.language;onStart?.(lang)}
   else if(!workspaceContext&&started&&event.type==='tool'&&['calculate','convert'].includes(event.name)&&tools.length<2){tools.push(event.name);onTool?.(event.name)}
   else if(started&&event.type==='done'&&typeof event.reply==='string'&&event.reply.trim()&&event.reply.length<=900&&JSON.stringify(event.tools)===JSON.stringify(tools)){
    const artifact=validArtifact(event.artifact);
    done={reply:event.reply.trim(),artifact:workspaceContext?validWorkspaceResult(workspaceContext,artifact):artifact,language:lang,tools:[...tools]};
   }else if(event.type==='error')throw Error('AIR Agent could not finish. No external action was taken.');
   else throw Error('Invalid AIR Agent stream');
  }
  if(!done)throw Error('AIR Agent reply interrupted');
  return done;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);ctl.abort()}
}
export async function agentAvailability({origin,token,fetcher=fetch,signal}){
 verify({origin,token});
 const ctl=new AbortController(),abort=()=>ctl.abort(),timer=setTimeout(abort,5000);
 signal?.addEventListener('abort',abort,{once:true});
 try{
  if(signal?.aborted)throw Error('Cancelled');
  const res=await fetcher(origin+'/api/ai/air-agent/status',{method:'GET',credentials:'omit',redirect:'error',headers:{Accept:'application/json',Authorization:'Bearer '+token},signal:ctl.signal});
  if(!res.ok)throw Error('Could not check AIR Agent configuration.');
  const value=await res.json();if(typeof value?.configured!=='boolean')throw Error('Invalid AIR Agent status');
  return value.configured;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);ctl.abort()}
}
async function recordRequest({origin,token,fetcher=fetch,signal,path,body}){
 verify({origin,token});
 const ctl=new AbortController(),abort=()=>ctl.abort(),timer=setTimeout(abort,12000);
 signal?.addEventListener('abort',abort,{once:true});
 try{
  if(signal?.aborted)throw Object.assign(Error('Cancelled before sending.'),{notSent:true});
  const res=await fetcher(origin+path,{method:body?'POST':'GET',credentials:'omit',redirect:'error',signal:ctl.signal,
   headers:{Accept:'application/json',Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(!res.ok)throw Object.assign(Error('Life OS request rejected.'),{notSent:res.status>=400&&res.status<500});
  return await res.json();
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);ctl.abort()}
}
export async function readPendingLifeTasks(opts){
 const x=await recordRequest({...opts,path:'/api/ai/air-agent/tasks'});
 if(!x||!Array.isArray(x.tasks)||x.tasks.length>12||typeof x.more!=='boolean'||!x.tasks.every(r=>r&&typeof r.title==='string'&&r.title.length<=180&&typeof r.due==='string'&&r.due.length<=10&&['Backlog','Planned','In progress'].includes(r.status)))throw Error('Invalid Life OS task list');
 return x;
}
export async function createReviewedLifeTask({title,confirmed,...opts}){
 if(confirmed!==true||typeof title!=='string'||!title.trim()||title.length>180||/[\u0000-\u001f\u007f]/u.test(title))throw Object.assign(Error('Confirm the exact task title first.'),{notSent:true});
 const x=await recordRequest({...opts,path:'/api/records',body:{kind:'lo.tasks',data:{title:title.trim(),status:'Planned',priority:'Medium'}}});
 if(!x||typeof x.id!=='string'||!x.id||x.kind!=='lo.tasks'||x.title!==title.trim())throw Error('Life OS did not confirm the new task.');
 return x;
}

// Explicit, single execution request from a reviewed code card. This is never
// invoked by model/tool output. Do not automatically retry after network loss.
export async function executeReviewedPythonDraft({origin,token,artifact,confirmed=false,signal,fetcher=fetch}){
 verify({origin,token});
 if(confirmed!==true)throw Error('Confirm this exact Python draft first.');
 const draft=validArtifact(artifact);
 if(draft?.language!=='python')throw Error('Only Python code drafts can be executed.');
 const ctl=new AbortController(),abort=()=>ctl.abort(),timer=setTimeout(abort,14000);
 signal?.addEventListener('abort',abort,{once:true});
 try{
  if(signal?.aborted)throw Error('Execution cancelled before sending.');
  const response=await fetcher(origin+'/api/ai/air-agent/execute',{method:'POST',credentials:'omit',redirect:'error',
   headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:'Bearer '+token},body:JSON.stringify({consent:true,confirmed:true,artifact:draft}),signal:ctl.signal});
  if(!response.ok)throw Error(response.status===503?'Python execution is not configured.':'Execution service unavailable. No automatic retry.');
  let raw='';for await(const line of readAirLines(response.body,{maxBytes:100000,maxLine:100000,signal:ctl.signal}))raw+=line;
  const x=JSON.parse(raw);
  if(!x||!['completed','failed','timeout','output-limit','rejected','unavailable','cancelled','busy'].includes(x.status)||typeof x.stdout!=='string'||typeof x.stderr!=='string'||x.stdout.length+x.stderr.length>16384||!(x.exitCode===null||Number.isInteger(x.exitCode)))throw Error('Execution result unavailable.');
  return {status:x.status,stdout:x.stdout,stderr:x.stderr,exitCode:x.exitCode};
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);ctl.abort()}
}
