import {isKind,validSession} from './model.mjs';
export const origin=process.env.EXPO_PUBLIC_API_ORIGIN||'https://veylqon-api.spacegostchess7.workers.dev';
if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin))throw Error('HTTPS API origin required');
export const website='https://veylqon.pages.dev';
export async function request(path,token,method='GET',data,fetcher=fetch){if(!path.startsWith('/api/'))throw Error('Invalid API path');const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),45000);try{let res;try{res=await fetcher(origin+path,{method,credentials:'omit',headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data),signal:ctl.signal})}catch(err){const e=Error('Connection interrupted. Retry when online.');e.network=true;throw e}let json;try{json=await res.json()}catch{throw Error('Server returned an invalid response')};if(!res.ok){const e=Error(json.error||'Request failed');e.status=res.status;throw e}return json}finally{clearTimeout(timer)}}
export async function signIn(identifier,password,fetcher=fetch){const r=await request('/api/mobile/login',null,'POST',{identifier,password,remember:true},fetcher),s={origin,user:r.user,token:r.token,expires:r.expires};if(!validSession(origin,s))throw Error('Invalid mobile session');return s}
export async function restore(s,fetcher=fetch){if(!validSession(origin,s))return null;const r=await request('/api/session',s.token,'GET',undefined,fetcher);return r.user?.id===s.user.id?{...s,user:r.user}:null;}
export const verify=(token,code)=>request('/api/auth/verify-code',token,'POST',{code});
export const resend=token=>request('/api/auth/send-verification-code',token,'POST',{});
export const logout=token=>request('/api/logout',token,'POST',{});
export const snapshot=token=>request('/api/learn/records',token);
export function create(token,kind,data){if(!isKind(kind)||kind==='nl.results')throw Error('Invalid Learn collection');return request('/api/learn/records',token,'POST',{kind,data})}
export function update(token,r,data){if(!isKind(r.kind)||! /^[a-f0-9-]+$/.test(r.id))throw Error('Invalid Learn record');return request('/api/learn/records/'+r.id,token,'PATCH',{revision:r.revision,data})}
export function trash(token,r){if(!isKind(r.kind)||! /^[a-f0-9-]+$/.test(r.id))throw Error('Invalid Learn record');return request('/api/learn/records/'+r.id,token,'PATCH',{revision:r.revision,deleted:true})}
export const savePractice=(token,sessionId,data)=>request('/api/learn/practice-session',token,'POST',{sessionId,data});
