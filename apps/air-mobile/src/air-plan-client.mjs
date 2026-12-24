import {modelPlanRequest,validateSuggestedDraft} from './air-plan-schema.mjs';
import {readAirLines} from '../../health-mobile/src/air-stream.mjs';

// No conversation context, task records, account ID or permission state sent.
export async function requestWorkflowDraft({origin,token,text,language='auto',confirmed=false,signal,fetcher=fetch}){
 if(confirmed!==true)throw Error('Confirm the online workflow-drafting request first.');
 if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)||typeof token!=='string'||!token.trim()||/\s/.test(token)||!modelPlanRequest(text)?.goal||!['en','kn','hi','auto'].includes(language))throw Error('Invalid workflow-drafting request.');
 const ctl=new AbortController(),abort=()=>ctl.abort(),timer=setTimeout(abort,37000);
 signal?.addEventListener('abort',abort,{once:true});
 try{
  if(signal?.aborted)throw Error('Workflow draft cancelled.');
  const response=await fetcher(origin+'/api/ai/air-agent/plan',{method:'POST',credentials:'omit',redirect:'error',signal:ctl.signal,
   headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:'Bearer '+token},
   body:JSON.stringify({provider:'veylqon',consent:true,agentConsent:true,planConsent:true,text,language})});
  if(!response.ok)throw Error(response.status===503?'AIR workflow model is not configured.':'AIR could not produce a safe supported workflow draft. No action was taken.');
  if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw Error('Invalid workflow draft response.');
  let raw='';for await(const line of readAirLines(response.body,{signal:ctl.signal,maxBytes:16384,maxLine:16384}))raw+=line;
  if(ctl.signal.aborted)throw Error('Workflow draft cancelled.');
  return validateSuggestedDraft(JSON.parse(raw));
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);ctl.abort()}
}
