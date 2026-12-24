// An explicit, separately approved public Wikipedia lookup. This is not
// general web search. The returned article text is inert, not a prompt/tool.
import {readAirLines} from '../../health-mobile/src/air-stream.mjs';
import {stripAirWake} from '../../health-mobile/src/air-language.mjs';

const LANGS=['en','kn','hi','auto'];
const unsafe=/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
const validText=(x,max)=>typeof x==='string'&&!!x.trim()&&x.length<=max&&!unsafe.test(x);
const privateQuery=/\b(?:my (?:account|password|messages?|tasks?|records?|contacts?|inbox|address|location|phone|email|otp|token)|(?:api|access|secret) key|password|otp|verification code|bearer token)\b|https?:\/\/|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\s()-]*){10,}/iu;
export function researchRequest(raw){
 if(typeof raw!=='string')return null;
 const text=stripAirWake(raw).trim();
 const m=/^(?:(?:can|could|would) you (?:please )?|please )?(?:research|look up|search wikipedia for|search wikipedia|find on wikipedia|ವಿಕಿಪೀಡಿಯದಲ್ಲಿ ಹುಡುಕು|विकिपीडिया पर खोजो)(?:\s+|$)([\s\S]*)$/iu.exec(text);
 if(!m)return null;
 const query=m[1].trim().replace(/\s+please$/i,'').trim();
 if(!validText(query,200)||privateQuery.test(query))return {query:null};
 return {query};
}
export function validateResearchResponse(value){
 const keys=Object.keys(value||{});
 if(!value||keys.length!==3||value.source!=='Wikipedia'||value.limited!==true||!Array.isArray(value.results)||value.results.length>3)throw Error('The public reference service returned an invalid result.');
 return {source:'Wikipedia',limited:true,results:value.results.map(row=>{
  if(!row||Object.keys(row).length!==3||!validText(row.title,200)||!validText(row.summary,700)||typeof row.url!=='string'||row.url.length>1800)throw Error('Invalid public reference excerpt.');
  let url;
  try{url=new URL(row.url)}catch{throw Error('Invalid public reference URL.')}
  const expectedTitle=row.title.replace(/ /g,'_');
  let decoded;
  try{decoded=decodeURIComponent(url.pathname.slice('/wiki/'.length))}catch{throw Error('Invalid public reference URL.')}
  if(url.protocol!=='https:'||!['en.wikipedia.org','kn.wikipedia.org','hi.wikipedia.org'].includes(url.hostname)||url.username||url.password||url.port||url.search||url.hash||!url.pathname.startsWith('/wiki/')||decoded!==expectedTitle)throw Error('Invalid public reference URL.');
  return {title:row.title,summary:row.summary,url:url.href};
 })};
}
export async function lookupPublicReference({origin,token,query,language='auto',confirmed,signal,fetcher=fetch}){
 if(confirmed!==true||!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)||typeof token!=='string'||!token.trim()||/\s/.test(token)||!validText(query,200)||privateQuery.test(query)||!LANGS.includes(language))throw Error('Review a valid public topic and sign in before searching.');
 const ctl=new AbortController(),abort=()=>ctl.abort(),timer=setTimeout(abort,12000);
 signal?.addEventListener('abort',abort,{once:true});
 try{
  if(signal?.aborted)throw Error('Search cancelled before sending.');
  const response=await fetcher(origin+'/api/ai/air-research',{method:'POST',credentials:'omit',redirect:'error',signal:ctl.signal,
   headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:'Bearer '+token},
   body:JSON.stringify({query:query.trim(),language,consent:true})});
  if(!response.ok)throw Error(response.status===503?'Public reference search is not enabled on this server.':response.status===429?'Public reference search is busy. Try again later.':'Public reference search is unavailable.');
  if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw Error('Public reference response is not JSON.');
  let raw='';for await(const line of readAirLines(response.body,{maxBytes:16000,maxLine:16000,signal:ctl.signal}))raw+=line;
  return validateResearchResponse(JSON.parse(raw));
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);ctl.abort()}
}
