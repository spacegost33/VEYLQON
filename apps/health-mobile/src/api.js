export const origin=process.env.EXPO_PUBLIC_API_ORIGIN||'https://veylqon-api.spacegostchess7.workers.dev';
if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin))throw Error('HTTPS API origin required');
async function fetchJson(path,token,method='GET',data){if(!path.startsWith('/api/'))throw Error('Invalid API path');const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);try{const res=await fetch(origin+path,{method,credentials:'omit',headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data),signal:controller.signal});let json;try{json=await res.json()}catch{throw Error('Server returned an invalid response')};if(!res.ok){const e=Error(json.error||'Request failed');e.status=res.status;throw e}return json}finally{clearTimeout(timer)}}

const flights=new Map(), mutationListeners=new Set();
export function subscribeMutations(listener){mutationListeners.add(listener);return ()=>mutationListeners.delete(listener)}
function mutated(token){for(const l of mutationListeners)try{l(token)}catch{}}
export function request(path,token,method='GET',data){
 if(method!=='GET'){flights.clear();mutated(token);return fetchJson(path,token,method,data).finally(()=>{flights.clear();mutated(token)})}
 const key=JSON.stringify([token,path]);
 if(flights.has(key))return flights.get(key);
 const job=fetchJson(path,token).finally(()=>{if(flights.get(key)===job)flights.delete(key)});
 flights.set(key,job);return job
}
