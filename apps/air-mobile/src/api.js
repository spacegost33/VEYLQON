import {refreshSession,validSession} from './auth-session.mjs';
export const origin=process.env.EXPO_PUBLIC_API_ORIGIN||'https://veylqon-api.spacegostchess7.workers.dev';
if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin))throw Error('HTTPS AIR origin required');
async function authRequest(path,{token,method='GET',body,fetcher=fetch}={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  let res;try{res=await fetcher(origin+path,{method,credentials:'omit',headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:controller.signal});}catch(cause){throw Object.assign(Error('Cannot connect to VEYLQON.'),{transportUnavailable:true,cause});}
  let value;try{value=await res.json()}catch{throw Object.assign(Error('Invalid response from VEYLQON. Try again.'),{transportUnavailable:res.status>=500&&res.status<=599})}
  if(!res.ok){const error=Error(value.error||'Request failed');error.status=res.status;error.transportUnavailable=res.status>=500&&res.status<=599;throw error}
  return value;
 }finally{clearTimeout(timer)}
}
export async function airSignIn(identifier,password,fetcher=fetch){
 const value=await authRequest('/api/mobile/login',{method:'POST',body:{identifier,password,remember:true},fetcher});
 const session={origin,token:value.token,user:value.user,expires:value.expires};
 if(!validSession(origin,session))throw Error('VEYLQON did not return a valid session.');
 return session;
}
export async function airRestoreSession(cached,fetcher=fetch){
 if(!validSession(origin,cached))return null;
 try{
  const value=await authRequest('/api/session',{token:cached.token,fetcher});
  return refreshSession(origin,cached,value.user);
 }catch(error){if(error.status===401||error.status===403)return null;throw error}
}
export const airSendVerification=token=>authRequest('/api/auth/send-verification-code',{token,method:'POST',body:{}});
export const airVerifyCode=(token,code)=>authRequest('/api/auth/verify-code',{token,method:'POST',body:{code}});
export async function airDisconnect(token){
 if(!token)return true;
 try{await authRequest('/api/logout',{token,method:'POST',body:{}});return true}catch(error){return error.status===401}
}
