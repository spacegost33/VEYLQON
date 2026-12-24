// Operator-only local inference adapters. No request field can change these
// destinations, authentication, model options or tool permissions.
import {readAirLines} from '../../apps/health-mobile/src/air-stream.mjs';

const destinations=Object.freeze({
 ollama:'http://127.0.0.1:11434/api/chat',
 llamacpp:'http://127.0.0.1:8081/v1/chat/completions'
});
export function localBackendValid(backend){return Object.hasOwn(destinations,backend)}
const reasoningMarkers=['<think','</think','<analysis','</analysis','<reasoning','</reasoning'];
function assertNoRawReasoning(text){
 if(reasoningMarkers.some(tag=>text.toLowerCase().includes(tag)))throw Error('Unparsed model reasoning');
}
// Empty tool_calls arrays are tolerated for OpenAI-compatible servers, but
// no tool/function call is valid in this text-only upstream contract.
function unexpectedCalls(message){
 return message?.function_call!=null||message?.tool_calls!=null&&(!Array.isArray(message.tool_calls)||message.tool_calls.length>0);
}

export async function requestLocalInference({backend,model,messages,stream,structured,budget,llamaKey,fetcher=fetch,signal}){
 if(!localBackendValid(backend))throw Error('Unsupported local model backend');
 // Individual message fields are deliberately projected; extra fields such
 // as tool_calls, image paths or provider metadata never reach either runner.
 const cleanMessages=messages.map(m=>({role:m.role,content:m.content}));
 const headers={'Content-Type':'application/json'};
 const limit=structured?Math.max(64,budget):budget;
 const body=backend==='ollama'
  ? {model,messages:cleanMessages,stream,think:false,keep_alive:'5m',...(structured?{format:'json'}:{}),options:{temperature:structured?0:0.2,num_predict:limit,num_ctx:stream?4096:8192}}
  : {model,messages:cleanMessages,stream,max_tokens:limit,temperature:structured?0:0.2,chat_template_kwargs:{enable_thinking:false},reasoning_effort:'none',reasoning_format:'deepseek',cache_prompt:false,...(structured?{response_format:{type:'json_object'}}:{})};
 if(backend==='llamacpp')headers.Authorization='Bearer '+llamaKey;
 return fetcher(destinations[backend],{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal});
}

export async function localReplyText(response,{backend,signal,structured=false}){
 // Even a malfunctioning local upstream must not produce an unbounded JSON body.
 let raw='';
 for await(const line of readAirLines(response.body,{maxBytes:262144,maxLine:262144,signal}))raw+=line+'\n';
 const data=JSON.parse(raw);
 if(data.error)throw Error('Local model error');
 let content;
 if(backend==='ollama'){
  if(data.done_reason==='length')throw Error('Local model reply truncated');
  content=data.message?.content;
 }else{
  const choices=data.choices;
  if(!Array.isArray(choices)||choices.length!==1||choices[0]?.finish_reason!=='stop'||choices[0]?.message?.role!=='assistant'||unexpectedCalls(choices[0]?.message))throw Error('Invalid local model completion');
  content=choices[0].message?.content;
 }
 if(typeof content!=='string'||!content.trim()||content.length>8000)throw Error('Invalid local model reply');
 assertNoRawReasoning(content);
 if(structured){const parsed=JSON.parse(content);if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw Error('Invalid local JSON reply')}
 return content;
}

// Hold only a possible prefix of a known reasoning tag between token chunks.
// This prevents leaking raw <think> markup even if split across SSE frames;
// parsed reasoning_content/thinking fields are never included at all.
function visibleChunkGuard(){
 let pending='',total=0;
 return {
  push(content){
   if(content===undefined||content===null||content==='')return '';
   if(typeof content!=='string'||content.length>2048||(total+=content.length)>1800)throw Error('Invalid stream text');
   pending+=content;
   assertNoRawReasoning(pending);
   const lower=pending.toLowerCase();
   let suffix=0;
   for(const tag of reasoningMarkers)for(let n=1;n<tag.length&&n<=lower.length;n++)
    if(lower.endsWith(tag.slice(0,n)))suffix=Math.max(suffix,n);
   const visible=suffix?pending.slice(0,-suffix):pending;
   pending=suffix?pending.slice(-suffix):'';
   return visible;
  },
  finish(){
   // A truncated marker is not useful user-facing text.
   if(pending||!total)throw Error('Incomplete model reply');
  }
 };
}

export async function* streamLocalText(response,{backend,signal}){
 if(backend==='llamacpp'&&!/^text\/event-stream(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw Error('Local model SSE unavailable');
 const guard=visibleChunkGuard();
 let finished=false,stop=false;
 for await(const line of readAirLines(response.body,{signal})){
  if(!line)continue;
  let part;
  if(backend==='ollama'){
   part=JSON.parse(line);
   if(part.error||part.done_reason==='length')throw Error('Local model stream error');
   const visible=guard.push(part.message?.content);
   if(visible)yield visible;
   if(part.done===true){finished=true;break}
  }else{
   if(line.startsWith(':'))continue;
   if(!line.startsWith('data:'))throw Error('Invalid local model SSE');
   const payload=line.slice(5).trim();
   if(payload==='[DONE]'){finished=stop;break}
   part=JSON.parse(payload);
   if(part.error||!Array.isArray(part.choices))throw Error('Local model stream error');
   if(part.choices.length===0)continue; // Optional usage-only event.
   const choice=part.choices[0];
   if(part.choices.length!==1||!choice||unexpectedCalls(choice.delta)||stop)throw Error('Invalid local model stream');
   const visible=guard.push(choice.delta?.content);
   if(visible)yield visible;
   if(choice.finish_reason!=null){
    if(choice.finish_reason!=='stop')throw Error('Local model reply truncated');
    stop=true;
   }
  }
 }
 if(!finished)throw Error('Incomplete model reply');
 guard.finish();
}
