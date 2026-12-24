export const origin=process.env.EXPO_PUBLIC_API_ORIGIN||'https://veylqon-api.spacegostchess7.workers.dev';
if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin))throw Error('HTTPS Shop origin required');
export function validSession(value,now=Date.now()){
 return !!value&&value.origin===origin&&typeof value.token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value.token)&&typeof value.user?.id==='string'&&value.user.id.length>0&&typeof value.expires==='string'&&Date.parse(value.expires)>now;
}
export const canShop=session=>validSession(session)&&(!session.user.emailRequired||session.user.emailVerified===true);
export async function request(path,{token,method='GET',body,fetcher=fetch}={}){
 if(typeof path!=='string'||!path.startsWith('/api/')||path.includes('://')||path.includes('\\'))throw Error('Invalid API path');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  const res=await fetcher(origin+path,{method,credentials:'omit',headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:controller.signal});
  let json;try{json=await res.json()}catch{throw Error('Invalid response from VEYLQON. Try again.')};
  if(!res.ok){const error=Error(json.error||'Request failed');error.status=res.status;throw error;}
  return json;
 }finally{clearTimeout(timer);}
}
export async function signIn(identifier,password,fetcher=fetch){
 const value=await request('/api/mobile/login',{method:'POST',body:{identifier,password,remember:true},fetcher});
 const session={origin,token:value.token,user:value.user,expires:value.expires};
 if(!validSession(session))throw Error('VEYLQON did not return a valid session.');
 return session;
}
export async function restoreSession(cached,fetcher=fetch){
 if(!validSession(cached))return null;
 try{const value=await request('/api/session',{token:cached.token,fetcher});if(value.user?.id!==cached.user.id)return null;return {...cached,user:value.user};}
 catch(error){if(error.status===401||error.status===403)return null;throw error;}
}
export function nearbyPath(pin='',locality=''){
 const p=pin.trim(),l=locality.trim();if(p&&!/^[1-9][0-9]{5}$/.test(p))throw Error('Enter a valid six-digit Indian PIN code');
 if(l.length>100)throw Error('Locality is too long');
 const params=new URLSearchParams();if(p)params.set('pin',p);if(l)params.set('locality',l);
 return '/api/store/listings'+(params.toString()?'?'+params:'');
}
export const marketVisible=x=>!!x&&x.active===1&&x.market_visible===1;
export const freeDigital=(x,owner)=>marketVisible(x)&&x.owner!==owner&&x.kind==='Digital'&&x.price===0;
export function fulfillmentLabel(x){
 if(x?.kind==='Digital')return 'Digital download';
 if(x?.fulfillment==='local_retailer')return 'Local retailer · seller-managed delivery';
 if(x?.fulfillment==='supplier_direct')return 'VEYLQON · supplier-direct';
 return 'Legacy listing · not published';
}
export const approvedLocal=info=>info?.profile?.status==='approved';
export function allowedKinds(info){return ['Digital',...(approvedLocal(info)?['Physical']:[]),...(info?.platformSeller===true?['Dropshipping']:[])];}
export function sellerPayload(form){
 const postalCode=form.postalCode.trim(),deliveryPins=form.deliveryPins.split(',').map(x=>x.trim()).filter(Boolean);
 if(!/^[1-9][0-9]{5}$/.test(postalCode)||deliveryPins.length<1||deliveryPins.length>20||deliveryPins.some(p=>!(/^[1-9][0-9]{5}$/).test(p)))throw Error('Enter a valid store PIN and 1–20 delivery PIN codes');
 return {shopName:form.shopName.trim(),locality:form.locality.trim(),postalCode,deliveryPins,publicAddress:form.publicAddress.trim(),publicAddressConfirmed:form.publicAddressConfirmed===true};
}
