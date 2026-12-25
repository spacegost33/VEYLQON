import {randomUUID} from 'node:crypto';
const fail=(message,status=400)=>{const e=new Error(message);e.status=status;e.statusCode=status;throw e};
const check=(condition,message,status)=>{if(!condition)fail(message,status)};
const int=(n,min=0,max=100000000)=>{check(Number.isSafeInteger(n)&&n>=min&&n<=max,'Invalid integer amount or quantity');return n};
const str=(s,n=160)=>{check(typeof s==='string'&&s.trim().length>0&&s.trim().length<=n,'Required text is invalid');return s.trim()};
const pin=p=>{check(typeof p==='string'&&/^[1-9][0-9]{5}$/.test(p),'Enter a valid Indian PIN code');return p};
const json=JSON.stringify, parse=JSON.parse;
const ts=()=>new Date().toISOString();
const one=async(q,sql,args=[]) => (await q.query(sql,args)).rows[0];
const all=async(q,sql,args=[]) => (await q.query(sql,args)).rows;
export const bookvynSchema=[
'CREATE TABLE IF NOT EXISTS bv_admins(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE)',
'CREATE TABLE IF NOT EXISTS bv_products(id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, data TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL)',
'CREATE TABLE IF NOT EXISTS bv_coupons(code TEXT PRIMARY KEY, data TEXT NOT NULL)',
'CREATE TABLE IF NOT EXISTS bv_orders(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES nx2_users(id), idem TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, created TEXT NOT NULL, UNIQUE(owner,idem))',
'CREATE TABLE IF NOT EXISTS bv_coins(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES nx2_users(id), order_id TEXT NOT NULL REFERENCES bv_orders(id), delta INTEGER NOT NULL, reason TEXT NOT NULL, created TEXT NOT NULL, UNIQUE(order_id,reason))',
'CREATE TABLE IF NOT EXISTS bv_saved(owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE, kind TEXT NOT NULL, product TEXT NOT NULL REFERENCES bv_products(id) ON DELETE CASCADE, variant TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY(owner,kind,product,variant))',
'CREATE TABLE IF NOT EXISTS bv_waitlist(owner TEXT PRIMARY KEY REFERENCES nx2_users(id), data TEXT NOT NULL, created TEXT NOT NULL)',
'CREATE TABLE IF NOT EXISTS bv_campaigns(cycle TEXT PRIMARY KEY, data TEXT NOT NULL)',
'CREATE INDEX IF NOT EXISTS bv_orders_owner ON bv_orders(owner,created)',
'CREATE INDEX IF NOT EXISTS bv_coins_owner ON bv_coins(owner)'
];
const product=(input)=>{
 const v=input||{},sku=str(v.sku,80),supplier=str(v.supplier,80),title=str(v.title),description=str(v.description,2000),category=str(v.category,80);
 check(['original','licensed'].includes(v.rights),'Original or licensed design required');
 const evidence=str(v.rightsEvidence,500);
 check(Array.isArray(v.images)&&v.images.length<=8&&v.images.every(x=>typeof x==='string'&&x.length<=1000&&/^https:\/\//.test(x)),'HTTPS product images required');
 check(Array.isArray(v.variants)&&v.variants.length>0&&v.variants.length<=40,'Add product variants');
 const ids=new Set();
 const variants=v.variants.map(k=>{const id=str(k.id,80);check(!ids.has(id),'Duplicate variant');ids.add(id);return {id,label:str(k.label,80),price:int(k.price,1),cost:int(k.cost),shipping:int(k.shipping),tax:int(k.tax),feeEstimate:int(k.feeEstimate),stock:int(k.stock,0,100000)};});
 return {sku,supplier,title,description,category,rights:v.rights,rightsEvidence:evidence,images:v.images,variants};
};
const publicProduct=(r)=>{const p=parse(r.data);return {id:r.id,title:p.title,description:p.description,category:p.category,images:p.images,variants:p.variants.map(({id,label,price,stock})=>({id,label,price,stock}))};};
export const createDisabledAdapters=()=>({
 payment:{ready:false, name:'Paytm PG (not configured)'},
 supplier:{ready:false,name:'Qikink (not configured)'}
});
export function monthIST(value){const d=new Date(new Date(value).getTime()+19800000);return d.toISOString().slice(0,7)}
const previousMonth=m=>{const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-1);return d.toISOString().slice(0,7)};
export function loyaltyRate(month,completed,{base=40,step=5,cap=65}={}){
 int(base,0,100);int(step,0,100);int(cap,base,100);
 const set=new Set(completed);let count=0,m=previousMonth(month);
 while(set.has(m)){count++;m=previousMonth(m)}
 return Math.min(cap,base+step*count)
}
export function netProfit({paid,refund=0,cost,shipping,fee,tax}){return Math.max(0,int(paid)-int(refund)-int(cost)-int(shipping)-int(fee)-int(tax))}
export function earnedCoins(finance,rate){return Math.floor(netProfit(finance)*int(rate,0,100)/100)}
export function couponValue(c,subtotal,{owner,firstOrder,now=new Date().toISOString()}){
 if(!c)return 0;
 check(c.active===true&&(!c.expires||c.expires>now)&&subtotal>=c.minimum,'Coupon unavailable',409);
 check(!c.firstOrder||firstOrder,'Coupon is for the first order only',409);
 check(!c.target||c.target===owner,'Coupon is not available on this account',409);
 return Math.min(subtotal-1,c.type==='percent'?Math.floor(subtotal*c.value/100):c.value)
}
const coupon=input=>{
 const c=input||{},code=str(c.code,32).toUpperCase();check(/^[A-Z0-9_-]{3,32}$/.test(code),'Invalid coupon code');
 check(['fixed','percent'].includes(c.type),'Invalid coupon type');
 const expires=c.expires||null;check(!expires||!isNaN(Date.parse(expires)),'Invalid expiry');
 return {code,type:c.type,value:int(c.value,1,c.type==='percent'?95:100000000),minimum:int(c.minimum??0),firstOrder:c.firstOrder===true,target:c.target?str(c.target,100):null,active:c.active===true,expires:expires?new Date(expires).toISOString():null};
}
const wallet=async(q,owner)=>Number((await one(q,'SELECT COALESCE(SUM(delta),0) AS balance FROM bv_coins WHERE owner=?',[owner]))?.balance||0);
const lock=async(q,owner)=>q.query('UPDATE nx2_users SET name=name WHERE id=?',[owner]);
const orderView=r=>{const d=parse(r.data);return {id:r.id,status:r.status,created:r.created,items:d.items?.map(({title,label,qty,price})=>({title,label,qty,price})),total:d.total,discount:d.discount,coins:d.coins,paid:d.paid,tracking:d.tracking||null,eligibleAt:d.eligibleAt||null,earned:d.earned||0,refund:d.refund||0,cancellationRequested:!!d.cancellationRequested};};
const orderData=async(q,id,owner=null)=>{const r=await one(q,'SELECT * FROM bv_orders WHERE id=?'+(owner?' AND owner=?':''),owner?[id,owner]:[id]);check(r,'Order not found',404);return [r,parse(r.data)]};
const saveOrder=(q,id,status,d)=>q.query('UPDATE bv_orders SET status=?,data=? WHERE id=?',[status,json(d),id]);
const ledger=(q,owner,id,delta,reason)=>q.query('INSERT INTO bv_coins(id,owner,order_id,delta,reason,created) VALUES(?,?,?,?,?,?) ON CONFLICT(order_id,reason) DO NOTHING',[randomUUID(),owner,id,delta,reason,ts()]);
// No external connection exists without explicit, tested provider implementation. The app never submits payment evidence.
export function createBookvyn(adapters=createDisabledAdapters(),policy={base:40,step:5,cap:65}){
 const available=()=>adapters.payment.ready===true&&adapters.supplier.ready===true;
 async function quote(q,owner,b){
  check(Array.isArray(b.items)&&b.items.length>=1&&b.items.length<=20,'Cart is empty or too large');
  const postcode=pin(b.pin),items=[],seen=new Set();let total=0;
  for(const x of b.items){const id=str(x.id,100),variant=str(x.variant,80),qty=int(x.qty,1,10),key=id+'#'+variant;check(!seen.has(key),'Duplicate cart item');seen.add(key);
   const row=await one(q,'SELECT * FROM bv_products WHERE id=? AND published=1',[id]);check(row,'Product unavailable',404);const p=parse(row.data),v=p.variants.find(v=>v.id===variant);check(v&&v.stock>=qty,'Variant is out of stock',409);
   check(adapters.supplier.ready===true,'Supplier availability is not connected',503);
   const verified=await adapters.supplier.quote({sku:p.sku,variant,qty,pin:postcode});
   check(verified?.serviceable===true&&Number.isSafeInteger(verified.stock)&&verified.stock>=qty,'Not serviceable or out of stock',409);
   check(verified.cost===v.cost&&verified.shipping===v.shipping&&verified.tax===v.tax,'Supplier price changed; refresh the catalog',409);
   items.push({id,variant,qty,title:p.title,label:v.label,price:v.price,sku:p.sku,cost:v.cost,shipping:v.shipping,tax:v.tax,feeEstimate:v.feeEstimate});total+=v.price*qty;
  }
  let discount=0,code=null;
  if(b.coupon){code=str(b.coupon,32).toUpperCase();const row=await one(q,'SELECT data FROM bv_coupons WHERE code=?',[code]);check(row,'Coupon unavailable',409);
   // A pending checkout reserves first-order eligibility until it is cancelled or completed.
   const prior=await one(q,"SELECT id FROM bv_orders WHERE owner=? AND status NOT IN ('cancelled','refunded') LIMIT 1",[owner]);
   discount=couponValue(parse(row.data),total,{owner,firstOrder:!prior});
  }
  const coins=int(b.coins??0,0,Math.max(0,total-discount-1));check(coins<=Math.max(0,await wallet(q,owner)),'Not enough coins',409);
  return {items,total,discount,coins,paid:total-discount-coins,postcode,coupon:code};
 }
 async function createOrder(db,owner,b){
  check(available(),'Prepaid checkout is not connected. No money was charged.',503);
  const idem=str(b.idem,100);check(/^[\w-]{8,100}$/.test(idem),'Invalid checkout identifier');
  const address=str(b.address,500);
  return db.transaction(async q=>{
   await lock(q,owner);
   const prior=await one(q,'SELECT * FROM bv_orders WHERE owner=? AND idem=?',[owner,idem]);if(prior)return orderView(prior);
   const d=await quote(q,owner,b);d.address=address;
   const id=randomUUID(),created=ts();await q.query('INSERT INTO bv_orders(id,owner,idem,status,data,created) VALUES(?,?,?,?,?,?)',[id,owner,idem,'awaiting_payment',json(d),created]);
   if(d.coins)await ledger(q,owner,id,-d.coins,'redeem');
   return {id,status:'awaiting_payment',total:d.total,discount:d.discount,coins:d.coins,paid:d.paid};
  });
 }
 // Internal functions, not reachable from customer or admin APIs. A future signed/provider-verified
 // callback calls these only after matching merchant, amount, currency and provider order reference.
 async function verifyPayment(db,id){
  check(available(),'Payment verification disabled',503);
  return db.transaction(async q=>{
   const [initial]=await orderData(q,id);await lock(q,initial.owner);const [r,d]=await orderData(q,id);
   if(r.status!=='awaiting_payment')return orderView(r);
   const evidence=await adapters.payment.verify({id,amount:d.paid,currency:'INR'});check(evidence?.verified===true&&evidence.orderId===id&&evidence.amount===d.paid&&evidence.currency==='INR','Payment was not verified',409);d.paymentRef=str(evidence.reference,120);d.paymentFee=int(evidence.fee);
   await saveOrder(q,id,'paid',d);return {...orderView(r),status:'paid'};
  });
 }
 async function fulfill(db,id){
  check(available(),'Supplier integration disabled',503);
  return db.transaction(async q=>{
   const [initial]=await orderData(q,id);await lock(q,initial.owner);const [r,d]=await orderData(q,id);
   if(r.status!=='paid'||d.cancellationRequested)return orderView(r);
   // Adapter must implement idempotency with the supplied reference; no blind retry or fabricated tracking.
   const result=await adapters.supplier.dispatch({id,items:d.items,address:d.address,pin:d.postcode});
   check(result?.accepted===true,'Supplier did not confirm fulfillment',409);d.supplierRef=str(result.reference,120);await saveOrder(q,id,'in_production',d);return {...orderView(r),status:'in_production'};
  });
 }
 async function verifyDelivery(db,id){
  check(available(),'Supplier integration disabled',503);
  return db.transaction(async q=>{
   const [initial]=await orderData(q,id);await lock(q,initial.owner);const [r,d]=await orderData(q,id);
   if(!['in_production','shipped'].includes(r.status))return orderView(r);
   const v=await adapters.supplier.status({reference:d.supplierRef});check(v?.verified===true,'Supplier status is not verified',409);check(['shipped','delivered'].includes(v.status),'Supplier status unavailable',409);
   if(v.tracking)d.tracking={carrier:str(v.tracking.carrier,80),number:str(v.tracking.number,120)};
   if(v.status==='delivered'){check(Number.isFinite(Date.parse(v.eligibleAt))&&Date.parse(v.eligibleAt)>=Date.now(),'Invalid return eligibility date');d.eligibleAt=new Date(v.eligibleAt).toISOString();d.finance={paid:d.paid,refund:0,cost:int(v.cost),shipping:int(v.shipping),tax:int(v.tax),fee:int(d.paymentFee)}}
   await saveOrder(q,id,v.status,d);return {...orderView(r),status:v.status};
  });
 }
 async function creditEligible(db,id,at=ts()){
  return db.transaction(async q=>{
   const [initial]=await orderData(q,id);await lock(q,initial.owner);const [r,d]=await orderData(q,id);
   if(r.status!=='delivered')return orderView(r);
   check(d.eligibleAt&&d.eligibleAt<=at&&d.finance,'Return period has not ended',409);
   const completed=await all(q,"SELECT created FROM bv_orders WHERE owner=? AND status='completed'",[r.owner]);const rate=loyaltyRate(monthIST(r.created),completed.map(o=>monthIST(o.created)),policy);
   d.earned=earnedCoins(d.finance,rate);d.rewardRate=rate;if(d.earned)await ledger(q,r.owner,id,d.earned,'earn');
   await saveOrder(q,id,'completed',d);return {...orderView(r),status:'completed',earned:d.earned};
  });
 }
 async function refundVerified(db,id){
  check(available(),'Refund integration disabled',503);
  return db.transaction(async q=>{
   const [initial]=await orderData(q,id);await lock(q,initial.owner);const [r,d]=await orderData(q,id);
   if(r.status==='refunded'||r.status==='cancelled')return orderView(r);
   const v=await adapters.payment.refundStatus({id,reference:d.paymentRef,amount:d.paid});check(v?.verified===true&&v.amount===d.paid&&v.orderId===id,'Full refund not verified; partial refunds require manual review',409);
   if(d.earned)await ledger(q,r.owner,id,-d.earned,'earn_reversal');if(d.coins)await ledger(q,r.owner,id,d.coins,'redeem_restore');
   d.refund=v.amount;await saveOrder(q,id,'refunded',d);return {...orderView(r),status:'refunded'};
  });
 }
 async function saved(q,owner){
  const rows=await all(q,'SELECT s.kind,s.product,s.variant,s.qty,p.data,p.published FROM bv_saved s JOIN bv_products p ON p.id=s.product WHERE s.owner=? ORDER BY s.product,s.variant',[owner]);
  const cart=[],wishlist=[];
  for(const r of rows){const p=parse(r.data);if(r.kind==='wishlist'){wishlist.push(r.product);continue;}
   const v=p.variants.find(x=>x.id===r.variant);cart.push({id:r.product,variant:r.variant,qty:r.qty,title:p.title,label:v?.label||'Unavailable variant',price:v?.price||0,available:r.published===1&&!!v&&v.stock>=r.qty});
  }return {cart,wishlist};
 }
 async function changeSaved(db,owner,b){
  const id=str(b.id,100);check(['cart','wishlist'].includes(b.kind),'Invalid saved collection');
  const variant=b.kind==='wishlist'?'':str(b.variant,80);
  check(b.kind==='cart'?['add','decrement','remove'].includes(b.action):['save','remove'].includes(b.action),'Invalid saved action');
  return db.transaction(async q=>{
   await lock(q,owner);
   const prior=await one(q,'SELECT qty FROM bv_saved WHERE owner=? AND kind=? AND product=? AND variant=?',[owner,b.kind,id,variant]);
   if(b.action==='remove'||b.action==='decrement'&&(!prior||prior.qty<=1)){
    await q.query('DELETE FROM bv_saved WHERE owner=? AND kind=? AND product=? AND variant=?',[owner,b.kind,id,variant]);
   }else if(b.action==='decrement'){
    await q.query('UPDATE bv_saved SET qty=qty-1 WHERE owner=? AND kind=? AND product=? AND variant=?',[owner,b.kind,id,variant]);
   }else{
    const r=await one(q,'SELECT * FROM bv_products WHERE id=? AND published=1',[id]);check(r,'Product unavailable',404);
    const count=Number((await one(q,'SELECT COUNT(*) AS n FROM bv_saved WHERE owner=? AND kind=?',[owner,b.kind])).n);check(prior||count<(b.kind==='cart'?20:200),'Saved collection is full',409);
    let qty=1;
    if(b.kind==='cart'){const v=parse(r.data).variants.find(x=>x.id===variant);qty=(prior?.qty||0)+1;check(v&&qty<=Math.min(v.stock,10),'Variant quantity is unavailable',409);}
    await q.query('INSERT INTO bv_saved(owner,kind,product,variant,qty) VALUES(?,?,?,?,?) ON CONFLICT(owner,kind,product,variant) DO UPDATE SET qty=excluded.qty',[owner,b.kind,id,variant,qty]);
   }
   return saved(q,owner);
  });
 }
 async function route(ctx){
  const {db,user,path,method,body,send,url}=ctx;
  if(!path.startsWith('/api/bookvyn/'))return false;
  const admin=path.startsWith('/api/bookvyn/admin/');if(admin)check(await one(db,'SELECT owner FROM bv_admins WHERE owner=?',[user.id]),'Bookvyn admin access required',403);
  if(path==='/api/bookvyn/capabilities'&&method==='GET')return send({checkoutAvailable:available(),payment:adapters.payment.name,supplier:adapters.supplier.name,adRewards:false,adsEnabled:false,campaignsEnabled:false,loyalty:policy});
  if(path==='/api/bookvyn/products'&&method==='GET')return send((await all(db,'SELECT * FROM bv_products WHERE published=1 ORDER BY updated DESC LIMIT 500')).map(publicProduct));
  if(path==='/api/bookvyn/saved'&&method==='GET')return send(await saved(db,user.id));
  if(path==='/api/bookvyn/saved'&&method==='POST')return send(await changeSaved(db,user.id,await body()));
  if(path==='/api/bookvyn/wallet'&&method==='GET'){const balance=await wallet(db,user.id),completed=await all(db,"SELECT created FROM bv_orders WHERE owner=? AND status='completed'",[user.id]);return send({coins:balance,available:Math.max(0,balance),ledger:await all(db,'SELECT order_id,delta,reason,created FROM bv_coins WHERE owner=? ORDER BY created DESC LIMIT 100',[user.id]),rate:loyaltyRate(monthIST(ts()),completed.map(o=>monthIST(o.created)),policy),policy});}
  if(path==='/api/bookvyn/orders'&&method==='GET')return send((await all(db,'SELECT * FROM bv_orders WHERE owner=? ORDER BY created DESC LIMIT 100',[user.id])).map(orderView));
  const cancellation=path.match(/^\/api\/bookvyn\/orders\/([\w-]+)\/cancel$/);
  if(cancellation&&method==='POST')return send(await db.transaction(async q=>{await lock(q,user.id);const [r,d]=await orderData(q,cancellation[1],user.id);check(['awaiting_payment','paid'].includes(r.status),'Production has started; contact support for applicable rights and remedies',409);d.cancellationRequested=true;await saveOrder(q,r.id,r.status,d);return {requested:true,note:'Pre-production cancellation requested without a fee. Provider verification is required before cancellation/refund is final.'};}));
  if(path==='/api/bookvyn/quote'&&method==='POST')return send(await quote(db,user.id,await body()));
  if(path==='/api/bookvyn/orders'&&method==='POST')return send(await createOrder(db,user.id,await body()),201);
  if(path==='/api/bookvyn/waitlist'&&method==='POST'){const b=await body();check(b.consent===true,'Explicit contact consent required');const d={email:str(b.email,160),phone:str(b.phone,30),interest:'nearby seller'};check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)&&/^\+?[0-9]{10,15}$/.test(d.phone),'Invalid contact details');await db.query('INSERT INTO bv_waitlist(owner,data,created) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET data=excluded.data',[user.id,json(d),ts()]);return send({ok:true});}
  if(path==='/api/bookvyn/waitlist'&&method==='DELETE'){await db.query('DELETE FROM bv_waitlist WHERE owner=?',[user.id]);return send({ok:true});}
  if(path==='/api/bookvyn/admin/products'&&method==='GET')return send((await all(db,'SELECT * FROM bv_products ORDER BY updated DESC LIMIT 500')).map(r=>({id:r.id,published:!!r.published,...parse(r.data)})));
  if(path==='/api/bookvyn/admin/products'&&method==='POST'){const p=product(await body());const id=randomUUID();await db.query('INSERT INTO bv_products(id,sku,data,published,updated) VALUES(?,?,?,?,?)',[id,p.sku,json(p),0,ts()]);return send({id},201);}
  const pub=path.match(/^\/api\/bookvyn\/admin\/products\/([\w-]+)$/);
  if(pub&&method==='PATCH'){const b=await body();check(typeof b.publish==='boolean','Select publish state');const r=await one(db,'SELECT * FROM bv_products WHERE id=?',[pub[1]]);check(r,'Product not found',404);
   if(b.publish){check(b.rightsReviewed===true&&b.marginReviewed===true,'Review rights and margin first');const p=product(parse(r.data));check(p.variants.every(v=>v.price>v.cost+v.shipping+v.tax+v.feeEstimate),'Every variant needs positive estimated margin');}
   await db.query('UPDATE bv_products SET published=?,updated=? WHERE id=?',[Number(b.publish),ts(),pub[1]]);return send({ok:true});}
  if(path==='/api/bookvyn/admin/coupons'&&method==='GET')return send((await all(db,'SELECT * FROM bv_coupons ORDER BY code')).map(r=>parse(r.data)));
  if(path==='/api/bookvyn/admin/coupons'&&method==='POST'){const c=coupon(await body());await db.query('INSERT INTO bv_coupons(code,data) VALUES(?,?) ON CONFLICT(code) DO UPDATE SET data=excluded.data',[c.code,json(c)]);return send(c);}
  if(path==='/api/bookvyn/admin/overview'&&method==='GET'){const orders=await all(db,'SELECT * FROM bv_orders ORDER BY created DESC LIMIT 500');return send({orders:orders.map(orderView),verifiedPayments:orders.filter(o=>['paid','in_production','shipped','delivered','completed'].includes(o.status)).reduce((s,o)=>s+parse(o.data).paid,0),completedNetProfit:orders.filter(o=>o.status==='completed').reduce((s,o)=>s+netProfit(parse(o.data).finance),0),waitlistCount:Number((await one(db,'SELECT COUNT(*) AS n FROM bv_waitlist')).n),note:'Recent 500 orders only; not a settlement statement.'});}
  if(path==='/api/bookvyn/admin/waitlist'&&method==='GET')return send((await all(db,'SELECT data,created FROM bv_waitlist ORDER BY created DESC LIMIT 500')).map(r=>({...parse(r.data),created:r.created})));
  if(path==='/api/bookvyn/admin/campaigns'&&method==='GET')return send((await all(db,'SELECT * FROM bv_campaigns ORDER BY cycle DESC')).map(r=>({cycle:r.cycle,...parse(r.data)})));
  if(path==='/api/bookvyn/admin/campaigns'&&method==='POST'){const b=await body();check(/^\d{4}-(H1|H2)$/.test(b.cycle||''),'Select a six-month cycle');const budget=int(b.budget),d={budget,status:'disabled_pending_legal_review'};await db.query('INSERT INTO bv_campaigns(cycle,data) VALUES(?,?) ON CONFLICT(cycle) DO UPDATE SET data=excluded.data',[b.cycle,json(d)]);return send(d);}
  return false;
 }
 return {route,createOrder,verifyPayment,fulfill,verifyDelivery,creditEligible,refundVerified,quote};
}
export default createBookvyn().route;
