import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {createPaytmSandbox} from '../server/products/store/paytm-sandbox.mjs';
// HMAC is a synthetic test double only. Production must use Paytm's official checksum library.
const fixtureSign=(value,key)=>createHmac('sha256',key).update(typeof value==='string'?value:JSON.stringify(Object.fromEntries(Object.entries(value).sort()))).digest('base64');
const checksum={generateSignature:async(v,k)=>fixtureSign(v,k),verifySignature:async(v,k,s)=>fixtureSign(v,k)===s};
const env={BOOKVYN_PAYTM_MODE:'sandbox',BOOKVYN_PAYTM_TEST_MID:'TESTMID',BOOKVYN_PAYTM_TEST_KEY:'synthetic-only',BOOKVYN_PAYTM_TEST_CALLBACK:'https://example.invalid/paytm'};
const good={mid:'TESTMID',orderId:'order-123',txnAmount:'300.00',paymentMode:'UPI',txnId:'test-txn',refundAmt:'0.00',resultInfo:{resultCode:'01',resultStatus:'TXN_SUCCESS'}};
function respond(body,signature=fixtureSign(JSON.stringify(body),env.BOOKVYN_PAYTM_TEST_KEY)){return {ok:true,json:async()=>({head:{signature},body})}}
function makeFixture(status=good){
 const calls=[];const adapter=createPaytmSandbox({env,checksum,fetcher:async(url,options)=>{
  const data=JSON.parse(options.body);assert.equal(options.redirect,'error');assert.equal(data.head.signature,fixtureSign(JSON.stringify(data.body),env.BOOKVYN_PAYTM_TEST_KEY));calls.push({url,body:data.body});
  return url.includes('initiateTransaction')?respond({resultInfo:{resultStatus:'S'},txnToken:'synthetic-token'}):respond(status);
 }});return {adapter,calls}
}
test('fails closed without test config or checksum and cannot enable production',async()=>{
 let calls=0;const fetcher=async()=>{calls++;throw Error('never')};for(const e of [{},{...env,BOOKVYN_PAYTM_MODE:'production'},env]){const adapter=createPaytmSandbox({env:e,fetcher});assert.equal(adapter.ready,false);assert.equal(adapter.sandboxReady,false);await assert.rejects(adapter.initiate({id:'order-123',amount:30000,customerId:'cust-1'}),/not configured/)}assert.equal(calls,0);
});
test('official staging initiate/verify request shape, UPI only, exact paise and signed response',async()=>{
 const {adapter,calls}=makeFixture();assert.equal(adapter.ready,false);assert.equal(adapter.sandboxReady,true);
 const r=await adapter.initiate({id:'order-123',amount:30000,customerId:'customer-1'});assert.equal(r.txnToken,'synthetic-token');assert.equal(r.sandbox,true);
 assert.equal(calls[0].url,'https://securestage.paytmpayments.com/theia/api/v1/initiateTransaction?mid=TESTMID&orderId=order-123');
 assert.deepEqual(calls[0].body.txnAmount,{value:'300.00',currency:'INR'});assert.deepEqual(calls[0].body.enablePaymentMode,[{mode:'UPI'}]);assert.equal(calls[0].body.websiteName,'WEBSTAGING');
 const s=await adapter.verify({id:'order-123',amount:30000});assert.equal(s.verified,true);assert.equal(s.fee,null);assert.equal(s.reference,'test-txn');assert.equal(calls[1].url,'https://securegw-stage.paytmpayments.in/v3/order/status');assert.deepEqual(calls[1].body,{mid:'TESTMID',orderId:'order-123'});
});
test('reject signed amount, order, merchant, payment mode mismatch and nonzero refunds; pending is not verified',async()=>{
 for(const bad of [{txnAmount:'299.99'},{orderId:'wrong'},{mid:'wrong'},{paymentMode:'CC'},{refundAmt:'1.00'},{baseCurrency:'USD'}]){const {adapter}=makeFixture({...good,...bad});await assert.rejects(adapter.verify({id:'order-123',amount:30000}),/mismatch|currency|refunded/)}
 const {adapter}=makeFixture({resultInfo:{resultStatus:'PENDING'}});assert.equal((await adapter.verify({id:'order-123',amount:30000})).verified,false);
 const bad=createPaytmSandbox({env,checksum,fetcher:async()=>respond(good,'tampered')});await assert.rejects(bad.verify({id:'order-123',amount:30000}),/checksum rejected/);
});
test('signed callback requires exact fields and separate signed order-status confirmation; duplicates rejected',async()=>{
 const {adapter,calls}=makeFixture();const body={ORDERID:'order-123',MID:'TESTMID',TXNID:'test-txn',TXNAMOUNT:'300.00',CURRENCY:'INR',PAYMENTMODE:'UPI',STATUS:'TXN_SUCCESS'};
 const raw=new URLSearchParams({...body,CHECKSUMHASH:fixtureSign(body,env.BOOKVYN_PAYTM_TEST_KEY)}).toString();
 assert.equal((await adapter.verifyFormCallback(raw,{id:'order-123',amount:30000})).verified,true);assert.equal(calls.length,1);
 await assert.rejects(adapter.verifyFormCallback(raw+'&MID=OTHER',{id:'order-123',amount:30000}),/Malformed/);
 await assert.rejects(adapter.verifyFormCallback(raw.replace('TXNAMOUNT=300.00','TXNAMOUNT=999.00'),{id:'order-123',amount:30000}),/checksum rejected/);
 const pending=makeFixture({resultInfo:{resultStatus:'PENDING'}}).adapter;assert.equal((await pending.verifyFormCallback(raw,{id:'order-123',amount:30000})).verified,false);
});
