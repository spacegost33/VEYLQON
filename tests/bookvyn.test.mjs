import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {bookvynSchema,createBookvyn,loyaltyRate,monthIST,earnedCoins,couponValue} from '../server/products/store/bookvyn.mjs';
function database(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON; CREATE TABLE nx2_users(id TEXT PRIMARY KEY,name TEXT)');for(const s of bookvynSchema)sqlite.exec(s);for(const id of ['admin','buyer','other'])sqlite.exec("INSERT INTO nx2_users VALUES('"+id+"','"+id+"')");sqlite.exec("INSERT INTO bv_admins VALUES('admin')");
 const query=async(sql,args=[])=>{const stmt=sqlite.prepare(sql);if(/^SELECT/i.test(sql))return{rows:stmt.all(...args)};const r=stmt.run(...args);return{rows:[],count:r.changes}};
 const db={query,transaction:async fn=>{sqlite.exec('BEGIN');try{const r=await fn({query});sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}}};return db;
}
const sample={sku:'POD1',supplier:'test fixture',title:'Original tee',description:'Original copyrighted-by-seller design',category:'Clothing',rights:'original',rightsEvidence:'Synthetic test only',images:[],variants:[{id:'L',label:'Large',price:30000,cost:20000,shipping:2000,tax:1000,feeEstimate:500,stock:4}]};
const fixture=(db,service)=>async(path,method='GET',body={},owner='buyer')=>{let result;await service.route({db,user:{id:owner},path:'/api/bookvyn/'+path,method,body:async()=>body,send:async(data,status=200)=>{result={data,status};return true}});return result};
test('profit-funded rewards are exact in paise; consecutive-month example and cap',()=>{
 assert.equal(loyaltyRate('2026-01',[]),40);assert.equal(loyaltyRate('2026-02',['2026-01']),45);assert.equal(loyaltyRate('2026-03',['2026-01','2026-02']),50);
 assert.equal(earnedCoins({paid:10000,cost:0,shipping:0,fee:0,tax:0},40)+earnedCoins({paid:10000,cost:0,shipping:0,fee:0,tax:0},45)+earnedCoins({paid:20000,cost:0,shipping:0,fee:0,tax:0},50),18500);
 assert.equal(loyaltyRate('2026-09',['2026-02','2026-03','2026-04','2026-05','2026-06','2026-07','2026-08']),65);assert.equal(loyaltyRate('2026-04',['2026-01','2026-02']),40);
 assert.equal(monthIST('2026-01-31T20:00:00Z'),'2026-02');assert.equal(earnedCoins({paid:22000,cost:25000,shipping:0,fee:0,tax:0},65),0);
});
test('coupon first-order, targeted, minimum, expiry and percent',()=>{
 const c={active:true,minimum:100,firstOrder:true,target:'buyer',type:'percent',value:20};
 assert.equal(couponValue(c,10000,{owner:'buyer',firstOrder:true}),2000);
 assert.throws(()=>couponValue(c,10000,{owner:'other',firstOrder:true}),/not available/);
 assert.throws(()=>couponValue(c,10000,{owner:'buyer',firstOrder:false}),/first order/);
 assert.throws(()=>couponValue({...c,expires:'2020-01-01'},10000,{owner:'buyer',firstOrder:true}),/unavailable/);
});
test('default production connector is disabled, scoped admin, reviewed drafts, no fake payments',async()=>{
 const db=database(),service=createBookvyn(),req=fixture(db,service);
 assert.equal((await req('capabilities')).data.checkoutAvailable,false);
 await assert.rejects(req('admin/products','POST',sample),/admin access/);
 await assert.rejects(req('admin/products','POST',{...sample,rights:'unknown'},'admin'),/licensed/);
 const {id}=(await req('admin/products','POST',sample,'admin')).data;
 assert.deepEqual((await req('products')).data,[]);
 await assert.rejects(req('admin/products/'+id,'PATCH',{publish:true},'admin'),/Review rights/);
 await req('admin/products/'+id,'PATCH',{publish:true,rightsReviewed:true,marginReviewed:true},'admin');
 const p=(await req('products')).data[0];assert.equal(p.title,sample.title);assert.equal(p.variants[0].cost,undefined);assert.equal(p.rightsEvidence,undefined);
 await assert.rejects(req('orders','POST',{items:[{id,variant:'L',qty:1}],pin:'560083',address:'test',idem:'test-1234'}),/not connected/);
 assert.equal((await req('orders')).data.length,0);
 await assert.rejects(req('waitlist','POST',{email:'test@example.test',phone:'9999999999'}),/consent/);
 await req('waitlist','POST',{email:'test@example.test',phone:'9999999999',consent:true});
 assert.equal((await req('admin/overview','GET',{},'admin')).data.waitlistCount,1);
 await req('waitlist','DELETE');
 const c=(await req('admin/campaigns','POST',{cycle:'2027-H1',budget:500000},'admin')).data;assert.equal(c.status,'disabled_pending_legal_review');
});
test('trusted adapter fixture only: serviceability, idempotency, verification, shipping, return window, coin ledger refund',async()=>{
 const db=database();let verified=false,dispatches=0;
 const adapters={payment:{ready:true,verify:async({id,amount})=>({verified,orderId:id,amount,currency:'INR',reference:'payment-fixture',fee:500}),refundStatus:async({id,amount})=>({verified:true,orderId:id,amount})},supplier:{ready:true,quote:async({pin})=>({serviceable:pin==='560083',stock:3,cost:20000,shipping:2000,tax:1000}),dispatch:async()=>{dispatches++;return {accepted:true,reference:'supplier-fixture'}},status:async()=>({verified:true,status:'delivered',eligibleAt:new Date(Date.now()+60000).toISOString(),cost:20000,shipping:2000,tax:1000,tracking:{carrier:'fixture',number:'shipment1'}})}};
 const svc=createBookvyn(adapters),req=fixture(db,svc);
 const {id}=(await req('admin/products','POST',sample,'admin')).data;
 await req('admin/products/'+id,'PATCH',{publish:true,rightsReviewed:true,marginReviewed:true},'admin');
 const b={items:[{id,variant:'L',qty:1}],pin:'560083',address:'synthetic address',idem:'test-order-01'};
 await assert.rejects(req('orders','POST',{...b,pin:'560001'}),/Not serviceable/);
 assert.equal((await req('orders','POST',b)).data.paid,30000);
 const order=(await req('orders')).data[0];assert.equal((await req('orders','POST',b)).data.id,order.id);
 assert.equal((await req('orders','GET',{},'other')).data.length,0);
 await assert.rejects(svc.verifyPayment(db,order.id),/not verified/);verified=true;
 assert.equal((await svc.verifyPayment(db,order.id)).status,'paid');assert.equal((await svc.fulfill(db,order.id)).status,'in_production');await svc.fulfill(db,order.id);assert.equal(dispatches,1);
 assert.equal((await svc.verifyDelivery(db,order.id)).status,'delivered');await assert.rejects(svc.creditEligible(db,order.id),/Return period/);
 const credit=await svc.creditEligible(db,order.id,new Date(Date.now()+120000).toISOString());assert.equal(credit.earned,2600);
 await svc.creditEligible(db,order.id,new Date(Date.now()+120000).toISOString());assert.equal((await req('wallet')).data.coins,2600);
 await svc.refundVerified(db,order.id);await svc.refundVerified(db,order.id);assert.equal((await req('wallet')).data.coins,0);
});

test('cart and wishlist persist per account, bounded stock and safe unavailable removals',async()=>{
 const db=database(),service=createBookvyn(),req=fixture(db,service);
 const {id}=(await req('admin/products','POST',sample,'admin')).data;
 await req('admin/products/'+id,'PATCH',{publish:true,rightsReviewed:true,marginReviewed:true},'admin');
 const action={kind:'cart',id,variant:'L',action:'add'};
 await req('saved','POST',action);await req('saved','POST',action);
 const get=(await req('saved')).data;assert.equal(get.cart[0].qty,2);assert.equal(get.cart[0].price,30000);assert.equal(get.cart[0].available,true);
 await req('saved','POST',{kind:'wishlist',id,action:'save'});await req('saved','POST',{kind:'wishlist',id,action:'save'});
 assert.deepEqual((await req('saved')).data.wishlist,[id]);
 assert.deepEqual((await req('saved','GET',{},'other')).data,{cart:[],wishlist:[]});
 const fresh=fixture(db,createBookvyn());assert.equal((await fresh('saved')).data.cart[0].qty,2);
 await fresh('saved','POST',action);await fresh('saved','POST',action);
 await assert.rejects(fresh('saved','POST',action),/quantity/);
 await req('admin/products/'+id,'PATCH',{publish:false},'admin');
 assert.equal((await fresh('saved')).data.cart[0].available,false);
 await fresh('saved','POST',{...action,action:'decrement'});
 assert.equal((await fresh('saved')).data.cart[0].qty,3);
 await fresh('saved','POST',{...action,action:'remove'});
 await fresh('saved','POST',{kind:'wishlist',id,action:'remove'});
 assert.deepEqual((await fresh('saved')).data,{cart:[],wishlist:[]});
});
