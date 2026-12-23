// A separate, explicit human command path for the VEYLQON Health inbox.
// Never call it with model output. Neither recipient nor body is persisted.
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usernamePattern=/^[a-z][a-z0-9_.]{2,29}$/i;
const unsafe=/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
const prefix=/^(?:please\s+)?send\s+(?:a\s+)?(?:veylqon|vayl[ -]kon)\s+(?:health\s+)?message\b/i;
function stripWake(raw){
 return typeof raw==='string'?raw.trim().replace(/^(?:(?:hello|hey|hi)\s+air|wake\s+up\s+air)\b[,\s:]+/i,''):'';
}
const normalizeName=s=>s.trim().normalize('NFC').toLowerCase();
function validRecipient(value){return typeof value==='string'&&value.length>=2&&value.length<=60&&!unsafe.test(value)&&(value.startsWith('@')?usernamePattern.test(value.slice(1)):/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]{1,59}$/u.test(value))}
function validBody(value){return typeof value==='string'&&value.trim()===value&&value.length>0&&value.length<=1000&&!unsafe.test(value)}
export function isVeylqonMessageIntent(raw){return prefix.test(stripWake(raw))}
export function parseVeylqonMessage(raw){
 const text=stripWake(raw);
 if(!text||text.length>1200||!prefix.test(text)||unsafe.test(text))return null;
 // Preserve the exact capitalization, punctuation and interior whitespace in the body.
 const result=text.match(/^(?:please\s+)?send\s+(?:a\s+)?(?:veylqon|vayl[ -]kon)\s+(?:health\s+)?message\s+to\s+(.{2,60}?)\s+saying\s+(.+)$/i);
 if(!result)return null;
 const recipient=result[1].trim(),body=result[2].trim();
 return validRecipient(recipient)&&validBody(body)?{type:'veylqon-message',recipient,body}:null;
}
function validSession(session,origin){
 return session?.origin===origin&&typeof session.token==='string'&&session.token.length>0&&!unsafe.test(session.token)&&
  idPattern.test(session.user?.id||'')&&(!session.user.emailRequired||session.user.emailVerified===true);
}
function person(value,owner){
 if(!value||typeof value!=='object'||!idPattern.test(value.id||'')||value.id===owner||
  typeof value.name!=='string'||!value.name.trim()||value.name.length>80||unsafe.test(value.name)||
  typeof value.username!=='string'||!usernamePattern.test(value.username))return null;
 return {id:value.id,name:value.name.trim(),username:value.username};
}
function unavailable(status){
 if(status===401)return 'Connect or sign in to your VEYLQON account again.';
 if(status===403)return 'This direct message is not permitted. VEYLQON requires mutual following or an accepted message request, and respects blocks. Open Health to review.';
 if(status===404)return 'That recipient or conversation is unavailable. Open Health to review.';
 if(status===429)return 'VEYLQON is limiting requests. No automatic retry will be attempted.';
 return 'VEYLQON declined the request. Open Health to review.';
}
export class DeliveryUncertainError extends Error{
 constructor(){super('Delivery could not be confirmed, sir. Check your VEYLQON Health message inbox before trying again. AIR will not retry.');this.name='DeliveryUncertainError';this.deliveryUncertain=true}
}
export function createVeylqonMessenger({origin,fetcher=globalThis.fetch,timeoutMs=12000}={}){
 if(typeof origin!=='string'||!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)||typeof fetcher!=='function')throw Error('Valid HTTPS VEYLQON origin required.');
 const issued=new WeakMap(); // ephemeral, one-shot review tickets; never serialized
 function check(session,allowed){
  if(!validSession(session,origin))throw Error('Connect your verified VEYLQON account first.');
  if(allowed!==true)throw Error('Enable the separate VEYLQON inbox messaging permission first.');
 }
 async function request(path,session,{method='GET',body,signal}={}){
  if(signal?.aborted)throw Error('Cancelled before request.');
  const controller=new AbortController();
  let rejectDeadline;
  const deadline=new Promise((_resolve,reject)=>{rejectDeadline=reject;});
  const cancel=()=>{controller.abort();rejectDeadline(Error('Request deadline reached or cancelled.'));};
  signal?.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(cancel,timeoutMs);
  try{
   if(signal?.aborted){cancel();return await deadline;}
   const operation=(async()=>{
    const response=await fetcher(origin+path,{method,credentials:'omit',redirect:'error',headers:{Accept:'application/json',Authorization:'Bearer '+session.token,...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:controller.signal});
    // Bound JSON body consumption as well as fetching response headers.
    const value=response.ok?await response.json():null;
    return {ok:response.ok,status:response.status,value};
   })();
   return await Promise.race([operation,deadline]);
  }finally{
   clearTimeout(timer);signal?.removeEventListener('abort',cancel);
  }
 }
 async function prepare({command,session,allowed=false,signal}={}){
  check(session,allowed);
  if(command?.type!=='veylqon-message'||!validRecipient(command.recipient)||!validBody(command.body))throw Error('Use “send VEYLQON message to @username saying…” with a short message.');
  const query=command.recipient;
  const result=await request('/api/health/social/people?q='+encodeURIComponent(query),session,{signal});
  if(!result.ok)throw Error(unavailable(result.status));
  const value=result.value;
  if(!Array.isArray(value?.items)||value.items.length>20)throw Error('VEYLQON returned an unexpected recipient search response.');
  const byId=new Map();
  for(const item of value.items){const p=person(item,session.user.id);if(p)byId.set(p.id,p)}
  const candidates=[...byId.values()];
  const handle=query.startsWith('@');
  const exact=candidates.filter(p=>handle?normalizeName(p.username)===normalizeName(query.slice(1)):normalizeName(p.name)===normalizeName(query));
  // The current people endpoint returns at most 20 visible items. An exact
  // handle is globally unique, but a capped display-name search is ambiguous.
  // Never pick the first fuzzy result or guess a person.
  if(exact.length!==1||(!handle&&value.items.length===20)){
   const options=(exact.length?exact:candidates).slice(0,5).map(p=>({name:p.name,username:p.username}));
   return {status:'recipient-needed',options};
  }
  const selected=exact[0];
  const draft=Object.freeze({recipient:Object.freeze({...selected}),body:command.body});
  issued.set(draft,{owner:session.user.id,token:session.token});
  return {status:'ready',draft};
 }
 async function send({draft,session,allowed=false,confirmed=false,signal}={}){
  check(session,allowed);
  const ticket=issued.get(draft);
  if(confirmed!==true||!ticket||ticket.owner!==session.user.id||ticket.token!==session.token||
    !idPattern.test(draft?.recipient?.id||'')||draft.recipient.id===session.user.id||!validBody(draft?.body))throw Error('Review the exact recipient and message, then explicitly confirm.');
  if(signal?.aborted)throw Error('Cancelled before sending.');
  issued.delete(draft); // consume before network I/O, even if POST times out
  let result;
  try {result=await request('/api/health/inbox/threads/'+draft.recipient.id,session,{method:'POST',body:{body:draft.body},signal});}
  catch {throw new DeliveryUncertainError();}
  if(!result.ok){
   if(result.status>=500||result.status===408)throw new DeliveryUncertainError();
   throw Error(unavailable(result.status));
  }
  const value=result.value;
  if(result.status!==201||!idPattern.test(value?.id||''))throw new DeliveryUncertainError();
  return {id:value.id,recipient:draft.recipient.username};
 }
 return {prepare,send};
}
