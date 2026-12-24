import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {start} from '../server/index.js';
import {catalogFilter,fulfillmentLabel} from '../web/core/store-model.js';

process.env.SQLITE_PATH=':memory:';delete process.env.DATABASE_URL;process.env.NODE_ENV='test';process.env.REGISTRATION_ENABLED='true';
let app,base,buyer,retailer,admin,other,localId,digitalId,operatorId;
async function req(path,method='GET',body,session){
 const r=await fetch(base+path,{method,headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(session?{Authorization:'Bearer '+session.token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 const data=(r.headers.get('content-type')||'').includes('application/json')?await r.json():await r.text();return {status:r.status,body:data};
}
async function register(name,i){
 const payload={name,email:name+'@example.test',username:name,phone:'+9198765432'+String(i).padStart(2,'0'),dob:'2000-01-01',gender:'Prefer not to say',timezone:'Asia/Kolkata',password:'test-long-password-123',confirmPassword:'test-long-password-123'};
 const created=await req('/api/register','POST',payload);assert.equal(created.status,200,JSON.stringify(created.body));
 const r=await req('/api/mobile/login','POST',{identifier:payload.email,password:payload.password,remember:true});assert.equal(r.status,200,JSON.stringify(r.body));return r.body;
}
const profile={shopName:'Neighborhood Books',locality:'Bannerghatta',postalCode:'560083',deliveryPins:['560083','560076'],publicAddress:'Market Block, Shop 4',publicAddressConfirmed:true};
const physical={title:'Notebook',description:'Seller-managed delivery',kind:'Physical',price:40,category:'Other',stock:12};
const catalog=(s,path='/api/store/listings')=>req(path,'GET',undefined,s);
const listings=async(s,path)=>{const res=await catalog(s,path);assert.equal(res.status,200,JSON.stringify(res.body));return res.body};
before(async()=>{
 app=await start(0);base='http://127.0.0.1:'+app.port;
 buyer=await register('shopbuy',1);retailer=await register('shopseller',2);admin=await register('shopadmin',3);other=await register('shopother',4);
 operatorId=admin.user.id;await app.db.query('INSERT INTO nx2_admins(owner) VALUES(?)',[operatorId]);
 await app.db.query('UPDATE nx2_users SET address=? WHERE id=?',['SECRET home address',retailer.user.id]);
});
after(async()=>app?.close());
test('authenticated local retailer profile is explicitly entered; approval and publishing are server enforced',async()=>{
 assert.equal((await req('/api/store/seller-profile')).status,401);
 assert.equal((await req('/api/store/listings','POST',physical,retailer)).status,403);
 assert.equal((await req('/api/store/seller-profile','POST',{...profile,status:'approved'},retailer)).status,400);
 assert.equal((await req('/api/store/seller-profile','POST',{...profile,publicAddressConfirmed:false},retailer)).status,400);
 assert.equal((await req('/api/store/seller-profile','POST',{...profile,deliveryPins:['560083','not-pin']},retailer)).status,400);
 assert.equal((await req('/api/store/seller-profile','POST',{...profile,deliveryPins:[]},retailer)).status,400);
 const created=await req('/api/store/seller-profile','POST',profile,retailer);assert.equal(created.status,201);assert.equal(created.body.profile.status,'pending');
 assert.equal((await req('/api/store/seller-profile','GET',undefined,buyer)).body.profile,null);
 assert.equal((await req('/api/store/admin/sellers','GET',undefined,buyer)).status,403);
 assert.equal((await req('/api/store/admin/sellers/'+retailer.user.id,'PATCH',{status:'approved',revision:1,verificationConfirmed:true},buyer)).status,403);
 assert.equal((await req('/api/store/admin/sellers/'+retailer.user.id,'PATCH',{status:'approved',revision:1},admin)).status,400);
 assert.equal((await req('/api/store/listings','POST',physical,retailer)).status,403);
 const review=(await req('/api/store/admin/sellers','GET',undefined,admin)).body;
 assert.equal(review.length,1);assert.equal(review[0].owner,retailer.user.id);assert.equal(review[0].publicAddress,profile.publicAddress);assert.ok(!JSON.stringify(review).includes('SECRET home address'));
 assert.equal((await req('/api/store/admin/sellers/'+retailer.user.id,'PATCH',{status:'approved',revision:1,verificationConfirmed:true},admin)).status,200);
 assert.equal((await req('/api/store/listings','POST',{...physical,stock:null},retailer)).status,400);
 assert.equal((await req('/api/store/listings','POST',{...physical,fulfillment:'supplier_direct'},retailer)).status,400);
 const createdListing=await req('/api/store/listings','POST',physical,retailer);assert.equal(createdListing.status,201);localId=createdListing.body.id;
});
test('nearby results match exact declared PIN or locality; public storefront metadata excludes private account data',async()=>{
 const all=await listings(buyer);const l=all.find(x=>x.id===localId);
 assert.ok(l);assert.equal(l.fulfillment,'local_retailer');assert.equal(l.seller,profile.shopName);assert.equal(l.public_address,profile.publicAddress);assert.deepEqual(l.deliveryPins,profile.deliveryPins);
 assert.ok(!JSON.stringify(all).includes('SECRET home address'));assert.ok(!Object.hasOwn(l,'review_note'));assert.ok(!Object.hasOwn(l,'reviewed_by'));
 assert.deepEqual((await listings(buyer,'/api/store/listings?pin=560083')).map(x=>x.id),[localId]);
 assert.deepEqual((await listings(buyer,'/api/store/listings?pin=560076')).map(x=>x.id),[localId]);
 assert.deepEqual((await listings(buyer,'/api/store/listings?locality=bannerghatta')).map(x=>x.id),[localId]);
 assert.equal((await listings(buyer,'/api/store/listings?pin=560001')).length,0);
 assert.equal((await listings(buyer,'/api/store/listings?locality=another')).length,0);
 assert.equal((await catalog(buyer,'/api/store/listings?pin=56')).status,400);
 assert.equal((await req('/api/store/listings/'+localId,'PATCH',{stock:3},other)).status,404);
 assert.equal((await req('/api/store/listings/'+localId,'PATCH',{stock:3},retailer)).status,200);
 assert.equal((await listings(buyer)).find(x=>x.id===localId).stock,3);
 assert.equal((await req('/api/store/orders','POST',{listing:localId,address:'never collect'},buyer)).status,400);
 assert.equal((await req('/api/store/orders','POST',{listing:localId},buyer)).status,409);
 assert.deepEqual((await req('/api/store/orders','GET',undefined,buyer)).body,[]);
 assert.equal(catalogFilter(all,{query:'Bannerghatta'}).length,1);assert.match(fulfillmentLabel(l),/seller-managed/);
});
test('provider-direct catalog is operator-only, still cannot order physical goods or claim shipments',async()=>{
 const drop={...physical,kind:'Dropshipping',title:'Supplier item',stock:null};
 assert.equal((await req('/api/store/listings','POST',drop,retailer)).status,403);
 const result=await req('/api/store/listings','POST',drop,admin);assert.equal(result.status,201);
 const l=(await listings(buyer)).find(x=>x.id===result.body.id);
 assert.equal(l.fulfillment,'supplier_direct');assert.equal(l.seller,'VEYLQON Shop');assert.equal(l.public_address,null);assert.equal(l.stock,null);
 assert.equal((await listings(buyer,'/api/store/listings?pin=560083')).some(x=>x.id===l.id),false);
 assert.equal((await req('/api/store/orders','POST',{listing:l.id},buyer)).status,409);
});
test('editing approved details invalidates approval, blocks bypass and preserves unpublished listings; stale reviews rejected',async()=>{
 const profileBefore=(await req('/api/store/seller-profile','GET',undefined,retailer)).body.profile;
 assert.equal(profileBefore.status,'approved');
 const newProfile=(await req('/api/store/seller-profile','POST',{...profile,publicAddress:'Another public shop',publicAddressConfirmed:true},retailer)).body.profile;
 assert.equal(newProfile.status,'pending');
 assert.equal((await listings(buyer)).some(x=>x.id===localId),false);
 const own=(await listings(retailer)).find(x=>x.id===localId);assert.equal(own.market_visible,0);assert.equal(own.public_address,null);
 assert.equal((await req('/api/records','POST',{kind:'ns.cart',data:{title:'Hidden listing',listing:localId}},buyer)).status,404);
 assert.equal((await req('/api/store/listings/'+localId+'/reviews','GET',undefined,buyer)).status,404);
 assert.equal((await req('/api/store/admin/sellers/'+retailer.user.id,'PATCH',{status:'approved',revision:profileBefore.revision,verificationConfirmed:true},admin)).status,409);
 assert.equal((await req('/api/store/listings/'+localId,'PATCH',{active:true},retailer)).status,403);
 assert.equal((await req('/api/store/admin/sellers/'+retailer.user.id,'PATCH',{status:'approved',revision:newProfile.revision,verificationConfirmed:true},admin)).status,200);
 assert.equal((await listings(buyer)).find(x=>x.id===localId).public_address,'Another public shop');
 assert.equal((await req('/api/store/admin/sellers/'+retailer.user.id,'PATCH',{status:'suspended',revision:newProfile.revision+1,note:'Manual review needed'},admin)).status,200);
 assert.equal((await req('/api/store/seller-profile','POST',profile,retailer)).status,403);
 assert.equal((await listings(buyer)).some(x=>x.id===localId),false);
 assert.ok((await req('/api/account/export','GET',undefined,retailer)).body.shopListings.some(x=>x.id===localId));
 assert.equal((await req('/api/account/export','GET',undefined,buyer)).body.shopSeller,null);
});
test('legacy digital checkout retained; legacy physical rows are not new public claims or deleted',async()=>{
 const f=await req('/api/files','POST',{name:'manual.txt',mime:'text/plain',data:Buffer.from('guide').toString('base64')},other);assert.equal(f.status,201);
 const result=await req('/api/store/listings','POST',{title:'Existing digital guide',description:'Free guide',kind:'Digital',price:0,file:f.body.id},other);assert.equal(result.status,201);digitalId=result.body.id;
 await app.db.query("UPDATE nx2_listings SET fulfillment='legacy' WHERE id=?",[digitalId]);
 await app.db.query("INSERT INTO nx2_listings(id,owner,title,description,kind,price,active,created,stock) VALUES(?,?,?,?,?,?,1,?,?)",['legacy-physical',other.user.id,'Old product','Historical record','Physical',1000,new Date().toISOString(),1]);
 assert.equal((await listings(buyer)).some(x=>x.id==='legacy-physical'),false);assert.equal((await listings(other)).find(x=>x.id==='legacy-physical').market_visible,0);
 assert.equal((await req('/api/store/listings/legacy-physical','PATCH',{active:false},other)).status,200);
 assert.equal((await app.db.query('SELECT id FROM nx2_listings WHERE id=?',['legacy-physical'])).rows.length,1);
 assert.equal((await req('/api/files/'+f.body.id,'GET',undefined,buyer)).status,404);
 const done=await req('/api/store/orders','POST',{listing:digitalId},buyer);assert.equal(done.status,201);
 assert.equal((await req('/api/store/orders','POST',{listing:digitalId},buyer)).body.id,done.body.id);
 assert.equal((await req('/api/files/'+f.body.id,'GET',undefined,buyer)).body,'guide');
 assert.equal((await req('/api/store/orders','GET',undefined,retailer)).body.length,0);
 const saved=await req('/api/records','POST',{kind:'ns.wishlist',data:{title:'Saved guide',listing:digitalId}},buyer);assert.equal(saved.status,201);
 const unrelated=await req('/api/records','POST',{kind:'lo.tasks',data:{title:'Personal task'}},buyer);assert.equal(unrelated.status,201);
 const scoped=(await req('/api/store/saved','GET',undefined,buyer)).body;assert.equal(scoped.length,1);assert.equal(scoped[0].id,saved.body.id);
 assert.equal((await req('/api/store/saved','GET',undefined,other)).body.length,0);
 assert.equal((await req('/api/store/digital-files','GET',undefined,buyer)).body.length,0);
 assert.deepEqual((await req('/api/store/digital-files','GET',undefined,other)).body.map(x=>x.id),[f.body.id]);
});
