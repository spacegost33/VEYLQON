import {ownerProfileKey} from './standalone-model.mjs';

export function validSession(origin,session,now=Date.now()){
 return !!session && session.origin===origin && !!ownerProfileKey(origin,session.user?.id)
  && typeof session.token==='string' && /^[A-Za-z0-9_-]{43}$/.test(session.token)
  && typeof session.expires==='string' && Number.isFinite(Date.parse(session.expires))
  && Date.parse(session.expires)>now;
}
export function activeAccount(origin,session,now=Date.now()){
 return validSession(origin,session,now)&&(!session.user.emailRequired||session.user.emailVerified===true)
  ?ownerProfileKey(origin,session.user.id):'';
}
export function refreshSession(origin,cached,user,now=Date.now()){
 if(!validSession(origin,cached,now)||!user||user.id!==cached.user.id)return null;
 const refreshed={...cached,user};
 return validSession(origin,refreshed,now)?refreshed:null;
}
