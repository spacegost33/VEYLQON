// A deliberately narrow, read-only encyclopedia lookup. No account context,
// model, arbitrary URL input or automatic tool execution is involved.
import {assert} from '../../core/util.js';
import {detectAirLanguage} from '../../../apps/health-mobile/src/air-language.mjs';
import {readAirLines} from '../../../apps/health-mobile/src/air-stream.mjs';
const langs=new Set(['en','kn','hi','auto']);
// Defence-in-depth mirrors the mobile lookup's obvious private-input block.
// Not a complete personal-data detector; the exact-query review is essential.
const privateQuery=/\b(?:my (?:account|password|messages?|tasks?|records?|contacts?|inbox|address|location|phone|email|otp|token)|(?:api|access|secret) key|password|otp|verification code|bearer token)\b|https?:\/\/|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\s()-]*){10,}/iu;
const clean=(text,max)=>{
 if(typeof text!=='string')return '';
 let value=text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,max);
 if(/[\ud800-\udbff]$/u.test(value))value=value.slice(0,-1);
 return value;
};
export async function airResearch({body,user},{enabled=process.env.VEYLQON_AIR_RESEARCH_ENABLED==='true',fetcher=fetch}={}){
 assert(user?.id,'Sign in required',401);
 const b=await body();
 assert(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===3&&Object.hasOwn(b,'query')&&Object.hasOwn(b,'language')&&b.consent===true,'Confirm sending only this query to Wikipedia');
 assert(typeof b.query==='string'&&b.query.trim().length>0&&b.query.length<=200&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(b.query)&&!privateQuery.test(b.query)&&langs.has(b.language),'Enter a public query of 1–200 characters and choose a supported language');
 assert(enabled,'Public reference lookup is not configured',503);
 const lang=detectAirLanguage(b.query,b.language);
 const host=(['en','kn','hi'].includes(lang)?lang:'en')+'.wikipedia.org';
 const url=new URL('https://'+host+'/w/api.php');
 for(const [k,v] of Object.entries({action:'query',generator:'search',gsrsearch:b.query.trim(),gsrnamespace:'0',gsrlimit:'3',prop:'extracts',exintro:'1',explaintext:'1',exchars:'700',exlimit:'3',format:'json',formatversion:'2'}))url.searchParams.set(k,v);
 let data;
 try{
  const response=await fetcher(url.href,{method:'GET',headers:{Accept:'application/json','User-Agent':'VEYLQON-AIR/1.34 (https://veylqon.pages.dev/)'},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw Error('Lookup unavailable');
  let raw='';for await(const line of readAirLines(response.body,{maxBytes:65536,maxLine:65536,signal:AbortSignal.timeout(3000)}))raw+=line;
  data=JSON.parse(raw);
  if(!data||data.error||data.errors)throw Error('Lookup unavailable');
 }catch{assert(false,'Wikipedia lookup unavailable. No automatic retry was made.',502)}
 const pages=Array.isArray(data.query?.pages)?data.query.pages:[];
 const results=[];
 for(const page of pages.slice(0,3).sort((a,b)=>(a?.index??99)-(b?.index??99))){
  const title=clean(page?.title,180),summary=clean(page?.extract,700);
  if(page?.ns!==0||!Number.isInteger(page.pageid)||page.pageid<=0||!title||!summary)continue;
  try{results.push({title,summary,url:'https://'+host+'/wiki/'+encodeURIComponent(title.replace(/ /g,'_'))})}catch{/* malformed provider title */}
 }
 return {source:'Wikipedia',results,limited:true};
}
