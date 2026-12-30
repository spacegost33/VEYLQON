import {geographicScreen,mapProvider} from "./fitvyn-map-policy.mjs";
// Host-side validation. Origin checks are useful, but only this explicit method/path
// table defines the operations which the JavaScript screen content may request.
const id='[a-fA-F0-9-]{1,64}';
const segment='[A-Za-z0-9_-]{1,64}';
const rule=(methods,p)=>[methods,new RegExp('^'+p+'$')];
const rules=[
 rule('GET','/api/session'),rule('GET','/api/schemas'),
 rule('GET POST','/api/records'),rule('PATCH DELETE','/api/records/'+id),
 rule('PATCH','/api/account/profile'),rule('POST','/api/account/password'),
 rule('GET','/api/account/sessions'),rule('GET','/api/account/login-activity'),rule('GET','/api/account/discover'),rule('GET POST','/api/connect/block'),
 rule('POST','/api/account/session/revoke'),
 rule('GET','/api/health/fitvyn/(capabilities|activities|summary|suggested|export|training)'),
 rule('GET PATCH DELETE','/api/health/fitvyn/activities/'+id),
 rule('GET PUT','/api/health/fitvyn/preferences'),
 rule('GET POST','/api/health/fitvyn/(goals|gear)'),rule('PATCH','/api/health/fitvyn/(goals|gear)/'+id),
 rule('PUT','/api/health/fitvyn/training/[0-9]{4}-[0-9]{2}-[0-9]{2}'),rule('POST','/api/health/fitvyn/training/catalogue'),
 rule('GET','/api/health/membership(?:/(catalogue|receipts))?'),rule('POST','/api/health/membership/(quote|redeem)'),
 rule('GET POST','/api/health/global'),rule('GET POST DELETE','/api/health/global/'+id+'(?:/join)?'),
 rule('GET','/api/health/privacy/deletion'),rule('POST','/api/health/privacy/deletion(?:/(finish|cancel))?'),rule('GET PUT','/api/health/privacy'),
 rule('GET POST','/api/health/routes'),rule('GET','/api/health/routes/discover'),rule('POST','/api/health/routes/(build|plan)'),rule('GET DELETE','/api/health/routes/'+id),
 rule('GET POST','/api/health/imports'),rule('POST','/api/health/imports/preview'),rule('GET DELETE','/api/health/imports/'+id),
 rule('GET POST','/api/health/calendar'),rule('PATCH DELETE','/api/health/calendar/'+id),
 rule('GET','/api/health/athletes/(search|'+id+')'),rule('GET PUT','/api/health/athletes/me'),
 rule('GET','/api/health/social/(feed|people|bookmarks|follow-requests|stories)'),rule('PUT','/api/health/social/identity'),
 rule('GET','/api/health/social/profile/'+id),rule('POST DELETE PUT','/api/health/social/follow/'+id),rule('POST DELETE','/api/health/social/follow-requests/'+id),
 rule('POST','/api/health/social/(posts|stories)'),
 rule('GET PATCH DELETE','/api/health/social/posts/'+id),
 rule('GET POST PUT DELETE','/api/health/social/posts/'+id+'/(like|comments|photo|report|options|save|hide|erase)'),
 rule('POST PATCH DELETE','/api/health/social/comments/'+id+'(?:/(like|report))?'),
 rule('GET POST DELETE','/api/health/social/stories/'+id+'(?:/(photo|viewers|like|reply|report))?'),
 rule('GET POST','/api/health/clubs'),rule('GET','/api/health/clubs/community'),
 rule('GET PATCH DELETE','/api/health/clubs/'+id),
 rule('GET POST PUT PATCH DELETE','/api/health/clubs/'+id+'/(workspace|register|request|requests|members|leave|events)(?:/'+id+')?'),
 rule('GET','/api/health/inbox/(requests|conversations|notifications)'),
 rule('GET POST','/api/health/inbox/threads/'+id),rule('POST DELETE PATCH','/api/health/inbox/requests/'+id),
 rule('POST PATCH DELETE','/api/health/inbox/messages/'+id+'/(read|unsend|delete)'),rule('PATCH POST','/api/health/inbox/notifications/'+id),
 rule('POST','/api/health/inbox/notifications/read-all'),rule('PUT','/api/health/inbox/pins/'+id),
 rule('GET PUT DELETE','/api/health/coach/plan'),rule('GET','/api/health/coach/history'),
 rule('GET POST','/api/health/coach/conversations'),rule('GET DELETE POST PATCH','/api/health/coach/conversations/'+segment+'(?:/turns)?'),
 rule('GET','/api/health/safety'),rule('POST','/api/health/safety/(contacts|sessions)'),rule('PATCH DELETE','/api/health/safety/contacts/'+id),
 rule('POST','/api/health/safety/sessions/'+id+'/(stop|checkin|sos|position|extend)'),
 rule('POST','/api/health/(quest-checkin|schedule)'),
 // Hub actions have no corporate administration privileges; these exact
 // server-owned subresources are the only social-hub addresses accepted.
 rule('GET','/api/health/social/hub/(routes|network)'),rule('GET PUT POST','/api/health/social/hub/prefs'),rule('POST','/api/health/social/hub/read'),rule('GET POST','/api/health/social/hub/rooms(?:/'+id+')?')
];
export function apiDetails(path,method='GET'){
 if(typeof path!=='string'||path.length>8192||/[\x00-\x1f\x7f#\\]/.test(path))throw Error('Invalid Fitvyn API address.');
 if(typeof method!=='string')throw Error('Invalid Fitvyn request.');
 method=method.toUpperCase();
 const bare=path.split('?')[0];
 if(!/^[\/A-Za-z0-9_.-]+$/.test(bare)||bare.includes('//')||bare.split('/').some(k=>k==='.'||k==='..')||!rules.some(([m,p])=>m.split(' ').includes(method)&&p.test(bare)))throw Error('This API is unavailable in Fitvyn.');
 return {path,bare,method};
}
export function healthRecords(rows){
 return Array.isArray(rows)?rows.filter(r=>r&&typeof r.kind==='string'&&r.kind.startsWith('nh.')):[];
}
export function healthSchemas(schemas){
 return Object.fromEntries(Object.entries(schemas||{}).filter(([k])=>k.startsWith('nh.')));
}
export function validRecordScope(details,data,owned=[]){
 if(details.bare==='/api/records'&&details.method==='POST'){
  if(data?.kind!=='nh.activities'&&data?.kind!=='nh.workouts'&&data?.kind!=='nh.training'&&data?.kind!=='nh.targets')throw Error('Only Fitvyn records are available.');
  // Raw GPS is recorded by native SQLite, never submitted by an HTML screen.
  if(data.kind==='nh.activities'&&(data.data?.source==='GPS'||data.data?.route))throw Error('Use the native Fitvyn recorder for GPS activities.');
 }
 if(details.bare.startsWith('/api/records/')){
  const record=owned.find(r=>r.id===details.bare.split('/').at(-1));
  if(!record)throw Error('Fitvyn record not found.');
  if(data?.data&&record.kind==='nh.activities'&&record.source==='GPS'){
   // Recorded telemetry must stay unchanged during title/notes/etc editing.
   const protectedFields=['source','route','distance','minutes','steps','date','type'];
   for(const k of protectedFields)if(Object.hasOwn(data.data,k)&&data.data[k]!==record[k])throw Error('Recorded GPS telemetry cannot be edited.');
  }else if(data?.data&&record.kind==='nh.activities'&&(data.data.source==='GPS'||data.data.route))throw Error('Use the native Fitvyn recorder for GPS activities.');
 }
 return true;
}
export function safeUser(user){
 if(!user||typeof user.id!=='string')return null;
 const out={};
 for(const k of ['id','email','name','username','phone','dob','gender','timezone','emailVerified','emailRequired','novaId','avatar','country','state','city','language','visibility','created','usernameChanged']){
  const v=user[k];if(v===null||typeof v==='boolean'||typeof v==='string')out[k]=v;
 }
 return out;
}
export function initialScreen({user,onboarded,draft}){
 if(!user)return 2;
 if(user.emailRequired&&!user.emailVerified)return 5;
 if(!onboarded)return 8;
 return draft?.runningSince?40:draft?.id?54:11;
}
export function validScreen(screen,auth,{booting=false,resetFlow=false}={}){
 const id=Number(screen);if(!Number.isInteger(id)||id<1||id>118)return false;
 if(booting)return id===1;
 if(id===116)return true; // terms can be read before sign-in
 if(!auth.user)return id>=2&&id<=7&&(id!==5||resetFlow);
 if(auth.user.emailRequired&&!auth.user.emailVerified)return id===5;
 if(!auth.onboarded)return id>=8&&id<=10;
 return id>=11;
}
export function jsonScript(v){
 return JSON.stringify(v).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
}
const forbidden=/(password|secret|token|otp|credential|authorization|pinCode|mfa|privateKey|verificationCode|recoveryCode|^code$|email|phone|message|body|base64|coordinate|latitude|longitude|routePoints|^points$|^lat$|^lon$)/i;
const secretKey=/(password|secret|token|otp|credential|authorization|pinCode|mfa|privateKey|verificationCode|recoveryCode|^code$)/i;
const stateKey=/^[a-zA-Z][a-zA-Z0-9_.:-]{0,63}$/;
function validateState(v,n=0,forbid=forbidden,maxArray=80){
 if(n>6)return false;
 if(v===null||typeof v==='boolean')return true;
 if(typeof v==='string')return v.length<=800;
 if(typeof v==='number')return Number.isFinite(v);
 if(Array.isArray(v))return v.length<=maxArray&&v.every(x=>validateState(x,n+1,forbid,maxArray));
 return !!v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length<=80&&Object.keys(v).every(k=>stateKey.test(k)&&!forbid.test(k)&&!['__proto__','constructor','prototype'].includes(k)&&validateState(v[k],n+1,forbid,maxArray));
}
export function setSafeState(state,key,value,remove=false){
 if(typeof key!=='string'||!stateKey.test(key)||forbidden.test(key)||['constructor','prototype','__proto__'].includes(key))throw Error('This state key is not allowed.');
 if(!remove&&!validateState(value))throw Error('Invalid screen state value.');
 const out={...state};if(remove)delete out[key];else out[key]=value;
 if(JSON.stringify(out).length>50000)throw Error('Screen state limit reached.');
 return out;
}
export function safeParams(params){
 if(params==null)return {};
 if(!validateState(params,0,secretKey,12000)||Array.isArray(params)||typeof params!=='object'||JSON.stringify(params).length>1000000)throw Error('Invalid navigation parameters.');
 return params;
}
export function visibilityValue(input){
 if(typeof input!=='string')return 'Only Me';
 const text=input.trim().toLowerCase();
 return text==='followers'?'Followers':(['public','everyone'].includes(text)?'Public':'Only Me');
}
export function bridgeMessage(raw){
 if(typeof raw!=='string'||raw.length>2200000)throw Error('Invalid or oversized Fitvyn bridge message.');
 const m=JSON.parse(raw);if(!m||Array.isArray(m)||!['api','native','navigate','state'].includes(m.kind)||typeof m.id!=='string'&&typeof m.id!=='number'||String(m.id).length>128)throw Error('Invalid Fitvyn message.');
 return m;
}
export function boundText(value,max){
 if(typeof value!=='string'||value.length>max)throw Error('Invalid input.');
 return value;
}

export function htmlWithBootstrap(html,boot){
 if(typeof html!=='string'||!html.length)throw Error('The requested Stitch screen is missing from this build.');
 // All scripts are bundled and remote navigation remains forbidden.
 // Explicit map screens may fetch only the keyless OpenFreeMap vector tiles,
 // style, glyphs and sprite assets. No arbitrary external WebView requests.
 const geographic=geographicScreen(boot?.screen);
 const csp=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' data:; img-src data: blob:${geographic?' '+mapProvider:''}; font-src data:; connect-src ${geographic?mapProvider:"'none'"}; worker-src ${geographic?'blob:':"'none'"}; child-src ${geographic?'blob:':"'none'"}; media-src data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'">`;
 const inject=csp+'<script>window.__FV_BOOT='+jsonScript(boot)+';<\/script>';
 if(/<head\b[^>]*>/i.test(html))return html.replace(/<head\b[^>]*>/i,m=>m+inject);
 return inject+html;
}

export function allowedNavigation(url){return url==='about:blank'||url==='https://fitvyn.local/'}
