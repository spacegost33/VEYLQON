import {validAirHistory} from './air-context.mjs';
// Portable bounded UTF-8 line reader. Also used by the server/gateway to avoid
// depending on an unbounded response body, including on broken connections.
export async function* readAirLines(body,{maxBytes=262144,maxLine=16384,signal}={}){
 if(!body?.getReader)throw Error('Streaming response unavailable');
 const reader=body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let pending='',bytes=0,done=false;
 const cancel=()=>reader.cancel().catch(()=>{});
 signal?.addEventListener('abort',cancel,{once:true});
 try {
  if(signal?.aborted)throw Error('Request cancelled');
  for(;;){
   const chunk=await reader.read();
   if(signal?.aborted)throw Error('Request cancelled');
   if(chunk.done){done=true;pending+=decoder.decode();break}
   bytes+=chunk.value?.byteLength||0;
   if(bytes>maxBytes)throw Error('Streaming response exceeds limit');
   pending+=decoder.decode(chunk.value,{stream:true});
   let i;
   while((i=pending.indexOf('\n'))>=0){
    if(i>maxLine)throw Error('Streaming line exceeds limit');
    let line=pending.slice(0,i);pending=pending.slice(i+1);
    if(line.endsWith('\r'))line=line.slice(0,-1);
    yield line;
   }
   if(pending.length>maxLine)throw Error('Streaming line exceeds limit');
  }
  if(pending.length){if(pending.length>maxLine)throw Error('Streaming line exceeds limit');yield pending;}
 }finally{
  signal?.removeEventListener('abort',cancel);
  if(!done)await reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
}
function nextSpeechSegment(pending){
 // Do not split numbers on bare periods. Speak a sentence early; if the model
 // writes a long run-on paragraph, split it on whitespace to bound TTS delay.
 const match=pending.match(/^(.+?[.!?।！？](?=\s)|[^\n]+\n)/s);
 if(match)return match[0].length;
 if(pending.length>240){const at=pending.lastIndexOf(' ',240);return at>75?at+1:240}
 return 0;
}
export async function streamAirAnswer({fetcher=fetch,origin,token,text,language='auto',history=[],scope='general',signal,onStart,onDelta,onSentence}={}){
 if(typeof text!=='string'||!text.trim()||text.length>1200||!['en','kn','hi','auto'].includes(language))throw Error('Invalid AIR request');
 if(typeof token!=='string'||!token.trim()||/\s/.test(token))throw Error('Sign in to AIR first');
 if(!validAirHistory(history)||!['general','health'].includes(scope))throw Error('Invalid AIR conversation context');
 const base=new URL(origin);
 if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw Error('Invalid AIR service origin');
 const ctl=new AbortController(),abort=()=>ctl.abort(),timeout=setTimeout(abort,26000);
 signal?.addEventListener('abort',abort,{once:true});
 let reply='',pending='',started=false,done=false,lang=language;
 try{
  if(signal?.aborted)throw Error('AIR request cancelled');
  const response=await fetcher(base.origin+'/api/ai/air-answer-stream',{method:'POST',
   headers:{'Content-Type':'application/json','Accept':'application/x-ndjson','Authorization':'Bearer '+token},
   body:JSON.stringify({consent:true,provider:'veylqon',text:text.trim(),language,...(scope==='health'?{scope}:{}),...(history.length?{history,historyConsent:true}:{})}),credentials:'omit',redirect:'error',signal:ctl.signal});
  if(!response.ok)throw Error(response.status===503?'AIR model service is unavailable.':response.status===429?'AIR model is busy. Try again shortly.':'AIR could not connect. Try again.');
  if(!/^application\/x-ndjson(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw Error('AIR streaming protocol unavailable');
  for await(const line of readAirLines(response.body,{maxBytes:65536,maxLine:4096,signal:ctl.signal})){
   if(!line)continue;
   const event=JSON.parse(line);
   if(done)throw Error('Unexpected AIR stream data');
   if(event?.type==='start'&&!started&&['en','kn','hi'].includes(event.language)){
    started=true;lang=event.language;onStart?.(lang);
   }else if(started&&event?.type==='delta'&&typeof event.text==='string'&&event.text.length>0){
    if(reply.length+event.text.length>1800)throw Error('AIR answer too long');
    reply+=event.text;pending+=event.text;onDelta?.(event.text,reply);
    for(let n;(n=nextSpeechSegment(pending));){const sentence=pending.slice(0,n).trim();pending=pending.slice(n);if(sentence)onSentence?.(sentence,lang);}
   }else if(started&&event?.type==='done'&&reply.trim()){
    done=true;if(pending.trim())onSentence?.(pending.trim(),lang);pending='';
   }else if(event?.type==='error')throw Error('AIR could not complete this reply. Please try again.');
   else throw Error('Invalid AIR stream');
  }
  if(!done)throw Error('AIR response interrupted');
  return {reply:reply.trim(),language:lang};
 }finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);ctl.abort();}
}
