import {ownerProfileKey} from './standalone-model.mjs';

const LOCAL_MAX_AGE=12*60*60*1000;
export function validSession(origin,session,now=Date.now()){
 return !!session && session.deviceOnly!==true && session.origin===origin && !!ownerProfileKey(origin,session.user?.id)
  && typeof session.token==='string' && /^[A-Za-z0-9_-]{43}$/.test(session.token)
  && typeof session.expires==='string' && Number.isFinite(Date.parse(session.expires))
  && Date.parse(session.expires)>now;
}
export function activeAccount(origin,session,now=Date.now()){
 if(session?.deviceOnly===true){
  const expiry=Date.parse(session.expires);
  return session.origin===origin&&!session.token&&Number.isFinite(session.verifiedAt)&&session.verifiedAt<=now&&
   expiry>now&&expiry<=session.verifiedAt+LOCAL_MAX_AGE&&(!session.user?.emailRequired||session.user.emailVerified===true)
   ?ownerProfileKey(origin,session.user?.id):'';
 }
 return validSession(origin,session,now)&&(!session.user.emailRequired||session.user.emailVerified===true)
  ?ownerProfileKey(origin,session.user.id):'';
}
export function refreshSession(origin,cached,user,now=Date.now()){
 if(!validSession(origin,cached,now)||!user||user.id!==cached.user.id)return null;
 const refreshed={...cached,user};
 return validSession(origin,refreshed,now)?refreshed:null;
}

// Only construct from a previously verified encrypted cache. No bearer token is
// exposed to the device-only app state; never renew this lease without the server.
export function deviceOnlySession(origin,cached,now=Date.now()){
 if(!validSession(origin,cached,now)||!activeAccount(origin,cached,now)||
  !Number.isFinite(cached.verifiedAt)||cached.verifiedAt>now||cached.verifiedAt+LOCAL_MAX_AGE<=now)return null;
 const expires=Math.min(Date.parse(cached.expires),cached.verifiedAt+LOCAL_MAX_AGE);
 return {origin,user:{id:cached.user.id,emailRequired:!!cached.user.emailRequired,emailVerified:cached.user.emailVerified===true},expires:new Date(expires).toISOString(),verifiedAt:cached.verifiedAt,deviceOnly:true};
}
