import {test} from 'node:test';
import assert from 'node:assert/strict';
import {origin,validSession,canShop,request,signIn,restoreSession,nearbyPath,marketVisible,freeDigital,fulfillmentLabel,allowedKinds,sellerPayload} from '../src/shop-api.mjs';
const token='x'.repeat(43),expires=new Date(Date.now()+60000).toISOString(),user={id:'buyer',emailRequired:true,emailVerified:true},session={origin,token,expires,user};
const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
test('live session is same origin, expiring and email gated',async()=>{
 assert.ok(validSession(session));assert.ok(canShop(session));
 assert.equal(canShop({...session,user:{...user,emailVerified:false}}),false);
 assert.equal(validSession({...session,origin:'https://other.example'}),false);
 assert.equal(validSession({...session,expires:'2000-01-01'}),false);
 const fresh=await restoreSession(session,async(url,opts)=>{assert.equal(url,origin+'/api/session');assert.equal(opts.headers.Authorization,'Bearer '+token);return response({user:{...user,name:'Buyer'}});});
 assert.equal(fresh.user.name,'Buyer');
 assert.equal(await restoreSession(session,async()=>response({user:{...user,id:'other'}})),null);
 assert.equal(await restoreSession(session,async()=>response({error:'Sign in required'},401)),null);
});
test('sign-in and request use HTTPS configured origin, credentialled bearer, no arbitrary destinations',async()=>{
 const got=await signIn('buyer','password',async(url,opts)=>{assert.equal(url,origin+'/api/mobile/login');assert.equal(opts.credentials,'omit');assert.deepEqual(JSON.parse(opts.body),{identifier:'buyer',password:'password',remember:true});return response({user,token,expires});});
 assert.deepEqual(got,session);
 await assert.rejects(request('https://evil.example',{token,fetcher:()=>{throw Error('must not fetch');}}),/Invalid API path/);
 let requested;await request('/api/store/listings?pin=560083',{token,fetcher:async(url,opts)=>{requested=url;assert.equal(opts.headers.Authorization,'Bearer '+token);return response([]);}});assert.equal(requested,origin+'/api/store/listings?pin=560083');
});
test('local browse explicitly encodes only PIN and locality, no GPS/customer address',()=>{
 assert.equal(nearbyPath('560083','Banner gh atta'),'/api/store/listings?pin=560083&locality=Banner+gh+atta');
 assert.equal(nearbyPath(),'/api/store/listings');assert.throws(()=>nearbyPath('5600',''),/six-digit/);
 const profile=sellerPayload({shopName:' Shop ',locality:' Area ',postalCode:'560083',deliveryPins:'560083, 560076',publicAddress:'',publicAddressConfirmed:false,privateAddress:'not included'});
 assert.deepEqual(profile,{shopName:'Shop',locality:'Area',postalCode:'560083',deliveryPins:['560083','560076'],publicAddress:'',publicAddressConfirmed:false});
});
test('only server approved/public goods displayed and free digital eligibility enforced',()=>{
 const l={kind:'Physical',active:1,market_visible:1,fulfillment:'local_retailer',owner:'seller',price:0};
 assert.ok(marketVisible(l));assert.equal(marketVisible({...l,market_visible:0}),false);
 assert.equal(freeDigital(l,'buyer'),false);assert.equal(freeDigital({...l,kind:'Digital'},'buyer'),true);assert.equal(freeDigital({...l,kind:'Digital'},'seller'),false);
 assert.match(fulfillmentLabel(l),/seller-managed/);assert.deepEqual(allowedKinds({}),['Digital']);assert.deepEqual(allowedKinds({profile:{status:'approved'},platformSeller:true}),['Digital','Physical','Dropshipping']);
});
