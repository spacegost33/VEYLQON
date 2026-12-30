// Account-isolated read-through cache for non-authoritative Fitvyn display data.
// No authentication material, other athletes' private content, GPS tracks,
// financial or security endpoints are persisted. Write requests always hit the
// authoritative API. The cache never authorizes a mutation.
const own='/api/health/fitvyn/';
const DAY=86400000;
const MIN=60000;
const expire=(fresh,stale,disk=false)=>({fresh,stale,disk});
export function readPolicy(path,owner){
 if(typeof path!=='string'||!owner)return null;
 const bare=path.split('?')[0];
 if([own+'summary',own+'goals',own+'gear'].includes(bare))return expire(20_000,DAY,true);
 // The activities list excludes route points on the server. Do not persist
 // individual activity details, privacy-sensitive location or photo endpoints.
 if(bare===own+'activities')return expire(20_000,DAY,true);
 if(bare===own+'training')return expire(20_000,DAY,true);
 // Preferences carry a revision: after the fresh window require a server read.
 if(bare===own+'preferences')return expire(10_000,10_000,true);
 if(bare==='/api/health/athletes/me'||bare==='/api/health/social/profile/'+owner)return expire(15_000,5*MIN);
 // Social and notification data can be revoked by other users. Keep only a
 // very short in-process snapshot; never return it after the fresh window.
 if(['/api/health/social/feed','/api/health/social/people','/api/health/social/bookmarks','/api/health/inbox/notifications'].includes(bare))return expire(10_000,10_000);
 // The membership UI may reuse a very recent display response, but server
 // entitlement checks must still be authoritative for any paid action.
 if(bare==='/api/health/membership')return expire(10_000,10_000);
 return null;
}
const sensitive=/(token|password|secret|authorization|credential|otp|mfa|latitude|longitude|(?:^|_)lat(?:_|$)|(?:^|_)lon(?:_|$)|points?|route|email|phone|address|body|message|avatar)/i;
// Persist only shallow own summary, goal/gear and preferences objects which do
// not contain disallowed fields; if the API expands the response, fail closed.
export function safeToPersist(data){
 let n=0;
 const walk=(value,depth=0)=>{
  if(++n>20000||depth>9)return false;
  if(value===null||typeof value==='boolean')return true;
  if(typeof value==='number')return Number.isFinite(value);
  if(typeof value==='string')return value.length<=1024;
  if(Array.isArray(value))return value.length<=1000&&value.every(v=>walk(v,depth+1));
  return !!value&&Object.getPrototypeOf(value)===Object.prototype&&Object.keys(value).length<=120&&Object.entries(value).every(([k,v])=>!sensitive.test(k)&&!['__proto__','prototype','constructor'].includes(k)&&walk(v,depth+1));
 };
 return walk(data);
}
export function createReadCache({store,clock=Date.now,maxEntries=100,fetcher,onChange=()=>{},onFailure=()=>{}}){
 const rows=new Map(),flights=new Map();let owner=null,origin='',token='',generation=0;
 const trim=()=>{let total=Array.from(rows.values()).reduce((n,r)=>n+(r.bytes||0),0);while(rows.size>maxEntries||total>8_000_000){const key=rows.keys().next().value;total-=rows.get(key)?.bytes||0;rows.delete(key);}};
 const canUse=(g,o,t)=>generation===g&&owner===o&&token===t;
 function activate(nextOwner,nextToken,nextOrigin){
  if(owner===nextOwner&&token===nextToken&&origin===nextOrigin)return;
  generation++;rows.clear();flights.clear();owner=nextOwner||null;token=nextToken||'';origin=nextOrigin||'';
 }
 function invalidate({purge=true}={}){
  generation++;rows.clear();flights.clear();
  if(purge&&owner)try{store?.clear(origin,owner)}catch{}
 }
 function logout(){invalidate();activate(null,'','');}
 function entry(path,policy){
  let row=rows.get(path);
  if(!row&&policy.disk)try{const saved=store?.get(origin,owner,path);if(saved&&safeToPersist(saved.data)){row={...saved,bytes:JSON.stringify(saved.data).length*2};rows.set(path,row);trim()}}catch{}
  if(row&&(clock()-row.stamp<0||clock()-row.stamp>policy.stale)){rows.delete(path);return null;}
  if(row){rows.delete(path);rows.set(path,row)}return row||null;
 }
 function write(path,data,policy){
  try{
   const v=JSON.stringify(data);if(v===undefined||v.length>600000)return;
   const row={data:JSON.parse(v),stamp:clock(),bytes:v.length*2};rows.delete(path);rows.set(path,row);trim();
   if(policy.disk&&v.length<=250000&&safeToPersist(row.data))try{store?.put(origin,owner,path,row)}catch{}
  }catch{}
 }
 function load(path,policy,prior,background){
  if(flights.has(path))return flights.get(path);
  const g=generation,o=owner,t=token;
  const job=Promise.resolve().then(()=>fetcher(path,t)).then(data=>{
   if(!canUse(g,o,t))throw Error('Cached read superseded by an account or data change. Please retry.');
   if(canUse(g,o,t)){
    write(path,data,policy);
    if(background)try{onChange({path,data,changed:JSON.stringify(prior?.data)!==JSON.stringify(data),owner:o,token:t})}catch{}
   }return data;
  }).catch(error=>{
   if(canUse(g,o,t)){
    if(error?.status===401||error?.status===403||error?.status===404){
     // A denied/revoked record isn't an offline failure. Drop the cache.
     invalidate();
    }
    if(background)try{onFailure({path,error,owner:o,token:t})}catch{}
   }
   throw error;
  }).finally(()=>{if(flights.get(path)===job)flights.delete(path)});
  flights.set(path,job);return job;
 }
 async function read(path,{force=false}={}){
  const p=readPolicy(path,owner);
  if(!p||!token)return {data:await fetcher(path,token),cache:null};
  const cancellableOwner=owner,cancellableToken=token,cancellableGeneration=generation;
  const previous=entry(path,p);
  if(!force&&previous){
   let age=clock()-previous.stamp;
   if(age>p.fresh){load(path,p,previous,true).catch(()=>{});return {data:previous.data,cache:{state:'refreshing',age,path}}}
   return {data:previous.data,cache:{state:'fresh',age,path}};
  }
  try{return {data:await load(path,p,previous,false),cache:null};}catch(error){
   if(force&&previous&&clock()-previous.stamp<=p.stale&&(!error?.status||error.status>=500)&&cancellableOwner===owner&&cancellableToken===token&&cancellableGeneration===generation)return {data:previous.data,cache:{state:'offline',age:clock()-previous.stamp,path}};
   throw error;
  }
 }
 return {activate,invalidate,logout,read,peek:path=>{const p=readPolicy(path,owner);return p?entry(path,p)?.data??null:null}};
}
