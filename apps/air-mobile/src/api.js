export const origin=process.env.EXPO_PUBLIC_API_ORIGIN||'https://veylqon-api.spacegostchess7.workers.dev';
if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin))throw Error('HTTPS AIR origin required');
export async function airSignIn(identifier,password){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  const res=await fetch(origin+'/api/mobile/login',{method:'POST',credentials:'omit',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({identifier,password,remember:true}),signal:controller.signal});
  const value=await res.json();
  if(!res.ok||!value.token||!value.user)throw Error(value.error||'Sign in failed');
  return {origin,token:value.token,user:value.user};
 }finally{clearTimeout(timer)}
}

export async function airDisconnect(token){
 if(!token)return true;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
 try{
  const r=await fetch(origin+'/api/logout',{method:'POST',credentials:'omit',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}',signal:controller.signal});
  return r.ok||r.status===401;
 }catch{return false}finally{clearTimeout(timer)}
}
