import bookvyn from './bookvyn.mjs';
import { assert, text, number, uuid, now, parseRow } from '../../core/util.js';
import { isAdmin } from '../../core/auth.js';
import { categories,productKinds } from '../../../web/core/store-model.js';
import { localSellerRoutes,listingVisible,sellerJoin,findVisibleListing,sellerProfile,postal,localityKey } from './sellers.js';

function price(v){const n=number(v,0,10000000),p=Math.round(n*100);assert(Math.abs(n*100-p)<0.000001,'Use at most two decimal places');return p;}
function category(v){v=v??'Other';assert(categories.includes(v),'Invalid category');return v;}
function stock(v,kind){if(kind==='Digital'||v===null||v===undefined)return null;number(v,0,1000000);assert(Number.isInteger(v),'Stock must be a whole number');return v;}
function fields(body,allowed){assert(Object.keys(body).every(k=>allowed.includes(k)),'Unsupported listing field');}
async function publishingMode(db,user,kind,qty){
 if(kind==='Digital')return 'digital';
 if(kind==='Dropshipping'){
  assert(await isAdmin(db,user),'Supplier-direct listings are restricted to VEYLQON operators',403);
  return 'supplier_direct';
 }
 assert((await sellerProfile(db,user.id))?.status==='approved','An approved local retailer application is required',403);
 assert(qty!==null,'Local retailer listings require an available stock quantity');
 return 'local_retailer';
}
const publicLocal="l.fulfillment='local_retailer' AND l.kind='Physical' AND s.status='approved'";
const catalog=`SELECT l.id,l.owner,l.title,l.description,l.kind,l.price,l.active,l.created,l.category,l.stock,l.updated,l.fulfillment,
 CASE WHEN ${publicLocal} THEN s.shop_name WHEN l.fulfillment='supplier_direct' THEN 'VEYLQON Shop' ELSE u.name END AS seller,
 CASE WHEN ${listingVisible} THEN 1 ELSE 0 END AS market_visible,
 CASE WHEN ${publicLocal} THEN s.locality END AS locality,
 CASE WHEN ${publicLocal} THEN s.postal_code END AS postal_code,
 CASE WHEN ${publicLocal} THEN s.delivery_pins END AS delivery_pins,
 CASE WHEN ${publicLocal} THEN s.public_address END AS public_address,
 (SELECT AVG(r.rating) FROM nx2_store_reviews r WHERE r.listing=l.id) AS rating,
 (SELECT COUNT(*) FROM nx2_store_reviews r WHERE r.listing=l.id) AS review_count
 FROM nx2_listings l JOIN nx2_users u ON u.id=l.owner${sellerJoin}`;
const publicItem=r=>{
 const {delivery_pins,...item}=r;
 return {...item,deliveryPins:delivery_pins?JSON.parse(delivery_pins):[]};
};

export default async function store(ctx) {
 const {db,user,path,method,body,send,url}=ctx;
 if(await bookvyn(ctx))return true;
 if(await localSellerRoutes(ctx))return true;
 if(path==='/api/store/saved'&&method==='GET'){
  const rows=(await db.query("SELECT * FROM nx2_records WHERE owner=? AND kind IN ('ns.cart','ns.wishlist') AND deleted=0 ORDER BY updated DESC LIMIT 500",[user.id])).rows;
  return send(rows.map(parseRow));
 }
 if(path==='/api/store/digital-files'&&method==='GET'){
  return send((await db.query('SELECT id,name,mime,size FROM nx2_files WHERE owner=? ORDER BY created DESC LIMIT 200',[user.id])).rows);
 }
 if(path==='/api/store/listings'&&method==='GET'){
  const pin=url.searchParams.get('pin'),location=url.searchParams.get('locality');
  const filters=[],args=[];
  if(pin!==null){const code=postal(pin);filters.push("(s.postal_code=? OR s.delivery_pins LIKE ?) AND "+publicLocal);args.push(code,'%"'+code+'"%');}
  if(location!==null){filters.push('s.locality_key=? AND '+publicLocal);args.push(localityKey(location));}
  // Search returns only published retailer results, never private seller drafts.
  const where=filters.length?`(${listingVisible}) AND ${filters.join(' AND ')}`:`(${listingVisible}) OR l.owner=?`;
  if(!filters.length)args.push(user.id);
  return send((await db.query(catalog+' WHERE '+where+' ORDER BY l.created DESC LIMIT 500',args)).rows.map(publicItem));
 }
 if(path==='/api/store/listings'&&method==='POST'){
  const b=await body();fields(b,['title','description','kind','price','category','stock','file']);
  assert(productKinds.includes(b.kind),'Invalid product type');
  const p=price(b.price),cat=category(b.category),qty=stock(b.stock,b.kind),title=text(b.title,160),desc=text(b.description,3000),id=uuid();
  await db.transaction(async q=>{
   await q.query('UPDATE nx2_users SET name=name WHERE id=?',[user.id]);
   const fulfillment=await publishingMode(q,user,b.kind,qty);
   let file=null;
   if(b.kind==='Digital'){
    assert(typeof b.file==='string','Select a digital file');file=(await q.query('SELECT id FROM nx2_files WHERE id=? AND owner=?',[b.file,user.id])).rows[0]?.id;
    assert(file,'Upload a file in VEYLQON Cloud first');
   } else assert(!b.file,'Physical products cannot have a digital download file');
   const time=now();
   await q.query('INSERT INTO nx2_listings(id,owner,title,description,kind,price,file_id,active,created,category,stock,updated,fulfillment) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[id,user.id,title,desc,b.kind,p,file,1,time,cat,qty,time,fulfillment]);
  });
  return send({id},201);
 }
 const reviews=path.match(/^\/api\/store\/listings\/([\w-]+)\/reviews$/);
 if(reviews){
  const id=reviews[1],l=await findVisibleListing(db,id,user.id);assert(l,'Listing unavailable',404);
  if(method==='GET')return send((await db.query('SELECT rating,body,updated,CASE WHEN buyer=? THEN 1 ELSE 0 END AS mine FROM nx2_store_reviews WHERE listing=? ORDER BY updated DESC LIMIT 100',[user.id,id])).rows);
  if(method==='POST'){
   const b=await body();number(b.rating,1,5);assert(Number.isInteger(b.rating),'Rating must be a whole number');const comment=text(b.body??'',1000,false);
   const order=(await db.query('SELECT id FROM nx2_orders WHERE listing=? AND buyer=? AND status=?',[id,user.id,'Free download'])).rows[0];
   assert(order,'Only buyers with a recorded free download can review',403);
   await db.query('INSERT INTO nx2_store_reviews(listing,buyer,rating,body,updated) VALUES(?,?,?,?,?) ON CONFLICT(listing,buyer) DO UPDATE SET rating=excluded.rating,body=excluded.body,updated=excluded.updated',[id,user.id,b.rating,comment,now()]);
   return send({ok:true});
  }
  if(method==='DELETE'){await db.query('DELETE FROM nx2_store_reviews WHERE listing=? AND buyer=?',[id,user.id]);return send({ok:true});}
 }
 const listing=path.match(/^\/api\/store\/listings\/([\w-]+)$/);
 if(listing&&method==='PATCH'){
  const b=await body();fields(b,['title','description','price','category','stock','active']);
  await db.transaction(async q=>{
   await q.query('UPDATE nx2_users SET name=name WHERE id=?',[user.id]);
   const l=(await q.query('SELECT * FROM nx2_listings WHERE id=? AND owner=?',[listing[1],user.id])).rows[0];
   assert(l,'Listing not found',404);
   if(b.active!==undefined)assert(typeof b.active==='boolean','Invalid listing status');
   const qty=b.stock===undefined?l.stock:stock(b.stock,l.kind);
   const active=b.active===undefined?l.active:Number(b.active);
   // Republishing (or migrating a legacy listing) requires current authorization.
   // Existing private records can always be edited or unpublished, with no new publication.
   const mode=b.active===true?await publishingMode(q,user,l.kind,qty):l.fulfillment;
   if(mode==='local_retailer')assert(qty!==null,'Local retailer listings require an available stock quantity');
   await q.query('UPDATE nx2_listings SET title=?,description=?,price=?,category=?,stock=?,active=?,updated=?,fulfillment=? WHERE id=? AND owner=?',[b.title===undefined?l.title:text(b.title,160),b.description===undefined?l.description:text(b.description,3000),b.price===undefined?l.price:price(b.price),b.category===undefined?l.category:category(b.category),qty,active,now(),mode,l.id,user.id]);
  });
  return send({ok:true});
 }
 if(path==='/api/store/orders'&&method==='GET')return send((await db.query('SELECT o.id,o.buyer,o.seller,o.listing,o.title,o.price,o.status,o.tracking,o.created,CASE WHEN o.buyer=? THEN l.file_id ELSE NULL END AS download_file FROM nx2_orders o LEFT JOIN nx2_listings l ON l.id=o.listing WHERE o.buyer=? OR o.seller=? ORDER BY o.created DESC LIMIT 500',[user.id,user.id,user.id])).rows);
 if(path==='/api/store/orders'&&method==='POST'){
  const b=await body();fields(b,['listing']);
  const result=await db.transaction(async q=>{
   await q.query('UPDATE nx2_users SET name=name WHERE id=?',[user.id]);
   const l=await findVisibleListing(q,text(b.listing,100),user.id);
   assert(l&&l.market_visible===1,'Listing unavailable',404);assert(l.owner!==user.id,'Cannot order your own listing');
   const prior=(await q.query('SELECT id FROM nx2_orders WHERE listing=? AND buyer=?',[l.id,user.id])).rows[0];if(prior)return {id:prior.id,existing:true};
   assert(l.kind==='Digital'&&l.price===0&&l.file_id,'Only free digital checkout is active. Paid checkout and supplier or retailer fulfillment are not connected.',409);
   const id=uuid();await q.query('INSERT INTO nx2_orders(id,buyer,seller,listing,title,price,status,tracking,created) VALUES(?,?,?,?,?,?,?,?,?)',[id,user.id,l.owner,l.id,l.title,l.price,'Free download','',now()]);
   await q.query('INSERT INTO nx2_shares(file_id,recipient) VALUES(?,?) ON CONFLICT DO NOTHING',[l.file_id,user.id]);return {id,existing:false};
  });
  return send({id:result.id},result.existing?200:201);
 }
}
