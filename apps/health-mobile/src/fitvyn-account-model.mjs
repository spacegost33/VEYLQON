/* Account-startup and public-link helpers. No arbitrary URLs or secrets persisted. */
const aliases={Run:'Run',Running:'Run',Runner:'Run',Walk:'Walk',Walking:'Walk',Cycle:'Cycle',Cycling:'Cycle',Cyclist:'Cycle',Hike:'Hike',Hiking:'Hike',Hiker:'Hike',Swim:'Swim',Swimming:'Swim',Indoor:'Workout','Indoor Workout':'Workout',Workout:'Workout',Mobility:'Workout','General Fitness':'Workout'};
export function fitvynPublicLink(kind){
 const links={privacy:'https://veylqon.pages.dev/privacy.html',terms:'https://veylqon.pages.dev/terms.html',support:'mailto:veylqon.notification@gmail.com?subject=Fitvyn%20support'};
 if(!Object.hasOwn(links,kind))throw Error('This Fitvyn link is not available.');
 return links[kind];
}
const visibility=v=>['Public','Followers','Only Me'].includes(v)?v:'Only Me';
export function buildOnboarding(payload={},user={}){
 const raw=Array.isArray(payload.sports)?payload.sports:[payload.sport].filter(Boolean);
 const sports=[...new Set(raw.map(x=>aliases[x]).filter(Boolean))].slice(0,8);
 const goal=typeof payload.goal==='string'&&payload.goal.trim()?payload.goal.trim().slice(0,100):null;
 const target=Number.isInteger(payload.weeklyTarget)&&payload.weeklyTarget>=5&&payload.weeklyTarget<=500?payload.weeklyTarget:null;
 const settings={onboarded:true,sports,timezone:user.timezone||'UTC',...(goal?{goal}:{}),...(typeof payload.reminderConsent==='boolean'?{notifications:payload.reminderConsent}:{}),...(['metric','imperial'].includes(payload.units)?{units:payload.units}:{})};
 const privacy={activity_visibility:visibility(payload.privacy),gps_visibility:'Only Me',futureOnly:true};
 const info={sports,goal,weeklyTarget:target,privacy:privacy.activity_visibility,level:typeof payload.level==='string'?payload.level.slice(0,40):'Starting',locationConsent:payload.locationConsent===true,reminderConsent:payload.reminderConsent===true,maskStartEnd:payload.maskStartEnd!==false};
 return {settings,privacy,info,target};
}
export async function completeFitvynOnboarding({payload,user,token,request,checkAccount,saveLocal}){
 if(!user?.id||!token||user.emailRequired&&!user.emailVerified)throw Error('Sign in and verify your account first.');
 const {settings,privacy,info,target}=buildOnboarding(payload,user);
 const check=()=>{if(!checkAccount())throw Error('Account changed. Finish onboarding again.')};
 // The authenticated native action alone can enter this flow before the
 // WebView's normal API gate opens. No general pre-onboarding API bypass.
 const send=async(path,method='GET',body)=>{check();const r=await request(path,token,method,body);check();return r;};
 const before=await send('/api/health/fitvyn/preferences');
 if(!Number.isSafeInteger(before?.revision))throw Error('Fitvyn preference service did not confirm a revision.');
 // Initialize existing Fitvyn records conservatively, then save the explicit
 // activity audience. GPS remains private; older shared posts are unchanged.
 const prefs=await send('/api/health/fitvyn/preferences','PUT',{settings,revision:before.revision});
 if(prefs?.settings?.onboarded!==true)throw Error('Fitvyn preference service did not confirm onboarding.');
 const applied=await send('/api/health/privacy','PUT',privacy);
 if(applied?.settings?.activity_visibility!==privacy.activity_visibility||applied?.settings?.gps_visibility!=='Only Me')throw Error('Fitvyn privacy service did not confirm settings.');
 // A selected weekly target is a real goal, not a decorative slider. An
 // existing active goal is preserved, including if a previous request was
 // committed before its response was interrupted.
 if(target!==null){
  const result=await send('/api/health/fitvyn/goals');
  if(!Array.isArray(result?.items))throw Error('Fitvyn goals service did not respond.');
  if(!result.items.some(g=>g.active!==false)){
   const created=await send('/api/health/fitvyn/goals','POST',{title:'Weekly distance',sport:'All',metric:'distance',period:'week',target,active:true});
   if(typeof created?.item?.id!=='string')throw Error('Fitvyn goal was not confirmed.');
  }
 }
 check();await saveLocal(info);check();return info;
}
