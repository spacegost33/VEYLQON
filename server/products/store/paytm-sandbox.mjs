// Paytm's documented staging endpoints as reviewed 2026-12-25.
// This adapter is intentionally NOT wired into production checkout.
// Merchant credentials must be injected from a server-only secret binding;
// provide Paytm's official paytmchecksum implementation, never a homemade substitute.
const INIT='https://securestage.paytmpayments.com/theia/api/v1/initiateTransaction';
const STATUS='https://securegw-stage.paytmpayments.in/v3/order/status';
function requireValue(ok,message){if(!ok)throw Error(message);}
function isObject(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function text(v,max=120){return typeof v==='string'&&v.length>0&&v.length<=max;}
function orderId(v){requireValue(text(v,50)&&/^[A-Za-z0-9_-]+$/.test(v),'Invalid Paytm order identifier');return v;}
function paise(v){requireValue(Number.isSafeInteger(v)&&v>0&&v<=100000000,'Invalid INR amount');return v}
function decimalAmount(v){return (paise(v)/100).toFixed(2)}
function parseAmount(v){if(!text(v,12)||!/^\d{1,9}\.\d{2}$/.test(v))return null;const [whole,fraction]=v.split('.');const n=Number(whole)*100+Number(fraction);return Number.isSafeInteger(n)?n:null}
function readSettings(env){
 if(env.BOOKVYN_PAYTM_MODE!=='sandbox')return null;
 const mid=env.BOOKVYN_PAYTM_TEST_MID,key=env.BOOKVYN_PAYTM_TEST_KEY,callback=env.BOOKVYN_PAYTM_TEST_CALLBACK;
 if(!text(mid,80)||!/^\w+$/.test(mid)||!text(key,128)||!text(callback,1000))return null;
 try{const u=new URL(callback);if(u.protocol!=='https:'||u.username||u.password||u.hash)return null;return {mid,key,callback:u.href}}catch{return null}
}
export function createPaytmSandbox({env={},checksum,fetcher=globalThis.fetch}={}){
 const settings=readSettings(env),sandboxReady=!!settings&&typeof checksum?.generateSignature==='function'&&typeof checksum?.verifySignature==='function'&&typeof fetcher==='function';
 function ensure(){requireValue(sandboxReady,'Paytm sandbox not configured');}
 async function request(url,body){
  ensure();
  const signature=await checksum.generateSignature(JSON.stringify(body),settings.key);
  requireValue(text(signature,2048),'Unable to generate Paytm signature');
  let result;
  try{
   const res=await fetcher(url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({body,head:{signature}}),signal:AbortSignal.timeout(12000)});
   requireValue(res.ok,'Paytm staging request failed');
   result=await res.json();
  }catch{throw Error('Paytm staging request failed; reconcile before retrying')}
  requireValue(isObject(result)&&isObject(result.body)&&text(result.head?.signature,2048),'Unsigned or malformed Paytm response');
  requireValue(await checksum.verifySignature(JSON.stringify(result.body),settings.key,result.head.signature)===true,'Paytm response checksum rejected');
  return result.body;
 }
 async function initiate({id,amount,customerId}){
  ensure();orderId(id);paise(amount);requireValue(text(customerId,64)&&/^[A-Za-z0-9_-]+$/.test(customerId),'Invalid customer identifier');
  const url=new URL(INIT);url.searchParams.set('mid',settings.mid);url.searchParams.set('orderId',id);
  const b=await request(url.href,{requestType:'Payment',mid:settings.mid,websiteName:'WEBSTAGING',orderId:id,txnAmount:{value:decimalAmount(amount),currency:'INR'},userInfo:{custId:customerId},callbackUrl:settings.callback,enablePaymentMode:[{mode:'UPI'}]});
  requireValue(b.resultInfo?.resultStatus==='S'&&text(b.txnToken,1000),'Paytm did not issue a valid transaction token');
  return {sandbox:true,orderId:id,amount,txnToken:b.txnToken};
 }
 async function verify({id,amount,currency='INR'}){
  ensure();orderId(id);paise(amount);requireValue(currency==='INR','Only INR is supported');
  const b=await request(STATUS,{mid:settings.mid,orderId:id});
  const status=b.resultInfo?.resultStatus;
  if(status!=='TXN_SUCCESS')return {sandbox:true,verified:false,orderId:id,status:['PENDING','TXN_FAILURE','NO_RECORD_FOUND'].includes(status)?status:'UNKNOWN'};
  requireValue(b.resultInfo.resultCode==='01'&&b.mid===settings.mid&&b.orderId===id&&parseAmount(b.txnAmount)===amount&&b.paymentMode==='UPI'&&text(b.txnId,120),'Paytm transaction details mismatch');
  requireValue(!b.baseCurrency||b.baseCurrency==='INR','Unexpected Paytm base currency');
  const refunded=b.refundAmt===undefined?null:parseAmount(b.refundAmt);
  requireValue(refunded===null&&b.refundAmt===undefined||refunded===0,'Payment was refunded or refund information is invalid');
  // Status API does not document actual merchant fees. Do not claim net profit;
  // reconciliation of the settlement report must provide actual fee evidence.
  return {sandbox:true,verified:true,orderId:id,amount,currency:'INR',reference:b.txnId,fee:null,status:'TXN_SUCCESS'};
 }
 async function verifyFormCallback(raw,{id,amount}){
  ensure();orderId(id);paise(amount);requireValue(text(raw,32768),'Invalid Paytm form callback');
  const params=new URLSearchParams(raw),data=Object.create(null);let count=0;
  for(const [k,v] of params){requireValue(++count<=50&&/^[A-Za-z0-9_]{1,64}$/.test(k)&&!Object.hasOwn(data,k)&&v.length<=2048&&!['__proto__','constructor','prototype'].includes(k),'Malformed Paytm callback');data[k]=v;}
  const signature=data.CHECKSUMHASH;delete data.CHECKSUMHASH;
  requireValue(text(signature,2048)&&await checksum.verifySignature({...data},settings.key,signature)===true,'Paytm callback checksum rejected');
  requireValue(data.ORDERID===id&&data.MID===settings.mid&&parseAmount(data.TXNAMOUNT)===amount&&data.CURRENCY==='INR'&&data.PAYMENTMODE==='UPI','Paytm callback details mismatch');
  // A callback is a hint to re-query the signed status endpoint, never fulfillment proof.
  const verified=await verify({id,amount});if(verified.verified)requireValue(data.TXNID===verified.reference,'Paytm callback transaction mismatch');return verified;
 }
 return Object.freeze({name:'Paytm PG sandbox',ready:false,sandboxReady,initiate,verify,verifyFormCallback});
}
