import {isAdmin} from '../../core/auth.js';
import {assert,text,now,number} from '../../core/util.js';

export const sellerTable = `CREATE TABLE IF NOT EXISTS nx2_shop_sellers(
 owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,
 shop_name TEXT NOT NULL,
 locality TEXT NOT NULL,
 locality_key TEXT NOT NULL,
 postal_code TEXT NOT NULL,
 delivery_pins TEXT NOT NULL,
 public_address TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','suspended')),
 revision INTEGER NOT NULL DEFAULT 1,
 created TEXT NOT NULL,
 updated TEXT NOT NULL,
 reviewed_at TEXT,
 reviewed_by TEXT REFERENCES nx2_users(id) ON DELETE SET NULL,
 review_note TEXT NOT NULL DEFAULT ''
)`;
export const sellerIndexes = [
 'CREATE INDEX IF NOT EXISTS nx2_shop_sellers_status ON nx2_shop_sellers(status,postal_code,locality_key)'
];
export const listingVisible = "l.active=1 AND (l.kind='Digital' OR (l.fulfillment='local_retailer' AND l.kind='Physical' AND s.status='approved') OR (l.fulfillment='supplier_direct' AND l.kind='Dropshipping'))";
export const sellerJoin = ' LEFT JOIN nx2_shop_sellers s ON s.owner=l.owner';
export async function findVisibleListing(db,id,owner){
 return (await db.query(`SELECT l.*,CASE WHEN ${listingVisible} THEN 1 ELSE 0 END AS market_visible FROM nx2_listings l${sellerJoin} WHERE l.id=? AND ((${listingVisible}) OR l.owner=?)`,[id,owner])).rows[0];
}
export function postal(value){
 const pin=text(value,6);
 assert(/^[1-9][0-9]{5}$/.test(pin),'Enter a valid six-digit Indian PIN code');
 return pin;
}
export function localityKey(value){
 return text(value,100).normalize('NFKC').toLocaleLowerCase('en-IN').replace(/\s+/g,' ');
}
function profileInput(body){
 const allowed=['shopName','locality','postalCode','deliveryPins','publicAddress','publicAddressConfirmed'];
 assert(Object.keys(body).every(k=>allowed.includes(k)),'Unsupported shop profile field');
 const shopName=text(body.shopName,100),locality=text(body.locality,100),pin=postal(body.postalCode);
 assert(Array.isArray(body.deliveryPins)&&body.deliveryPins.length>=1&&body.deliveryPins.length<=20,'Choose 1–20 retailer delivery PIN codes');
 const pins=[...new Set(body.deliveryPins.map(postal))];
 const address=text(body.publicAddress??'',200,false);
 assert(!address||body.publicAddressConfirmed===true,'Confirm this is a publicly advertised commercial store address, not a residence or private address');
 assert(!address||!/@|[\u0000-\u001f]/u.test(address),'Use a single public business address, without contact details');
 // We only store public commercial addresses offered voluntarily, never import account addresses.
 return {shopName,locality,key:localityKey(locality),pin,pins:JSON.stringify(pins),address};
}
function selfProfile(s){
 return s?{shopName:s.shop_name,locality:s.locality,postalCode:s.postal_code,deliveryPins:JSON.parse(s.delivery_pins),publicAddress:s.public_address,status:s.status,revision:s.revision,reviewNote:s.review_note,updated:s.updated,reviewedAt:s.reviewed_at}:null;
}
export async function sellerProfile(db,owner){
 return (await db.query('SELECT * FROM nx2_shop_sellers WHERE owner=?',[owner])).rows[0];
}
export async function localSellerRoutes(ctx){
 const {db,user,path,method,body,send}=ctx;
 if(path==='/api/store/seller-profile'&&method==='GET'){
  return send({profile:selfProfile(await sellerProfile(db,user.id)),platformSeller:await isAdmin(db,user)});
 }
 if(path==='/api/store/seller-profile'&&method==='POST'){
  const b=profileInput(await body());
  const profile=await db.transaction(async q=>{
   // Consistent lock across profile changes and new seller listings.
   await q.query('UPDATE nx2_users SET name=name WHERE id=?',[user.id]);
   const prior=await sellerProfile(q,user.id);
   assert(prior?.status!=='suspended','Seller account is suspended; contact an administrator',403);
   const time=now();
   if(!prior)await q.query(`INSERT INTO nx2_shop_sellers(owner,shop_name,locality,locality_key,postal_code,delivery_pins,public_address,status,revision,created,updated) VALUES(?,?,?,?,?,?,?,'pending',1,?,?)`,[user.id,b.shopName,b.locality,b.key,b.pin,b.pins,b.address,time,time]);
   else await q.query(`UPDATE nx2_shop_sellers SET shop_name=?,locality=?,locality_key=?,postal_code=?,delivery_pins=?,public_address=?,status='pending',revision=revision+1,updated=?,reviewed_at=NULL,reviewed_by=NULL,review_note='' WHERE owner=?`,[b.shopName,b.locality,b.key,b.pin,b.pins,b.address,time,user.id]);
   return selfProfile(await sellerProfile(q,user.id));
  });
  return send({profile},201);
 }
 if(path==='/api/store/admin/sellers'&&method==='GET'){
  assert(await isAdmin(db,user),'Administrator only',403);
  const rows=(await db.query("SELECT * FROM nx2_shop_sellers ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END,updated DESC LIMIT 500")).rows;
  return send(rows.map(r=>({owner:r.owner,...selfProfile(r)})));
 }
 const review=path.match(/^\/api\/store\/admin\/sellers\/([\w-]+)$/);
 if(review&&method==='PATCH'){
  assert(await isAdmin(db,user),'Administrator only',403);
  const b=await body();
  assert(Object.keys(b).every(k=>['status','revision','note','verificationConfirmed'].includes(k)),'Unsupported review field');
  assert(['approved','rejected','suspended'].includes(b.status),'Invalid review decision');
  number(b.revision,1,1e9);assert(Number.isInteger(b.revision),'Invalid seller revision');
  const note=text(b.note??'',500,b.status!=='approved');
  if(b.status==='approved')assert(b.verificationConfirmed===true,'Manually verify store identity, declared delivery coverage and any public commercial address before approval');
  return send(await db.transaction(async q=>{
   await q.query('UPDATE nx2_users SET name=name WHERE id=?',[review[1]]);
   const prior=await sellerProfile(q,review[1]);assert(prior,'Seller application not found',404);
   assert(prior.revision===b.revision,'Application changed; refresh and review again',409);
   assert(prior.status!==b.status,'This decision is already recorded',409);
   const time=now();
   const result=await q.query('UPDATE nx2_shop_sellers SET status=?,revision=revision+1,reviewed_at=?,reviewed_by=?,review_note=?,updated=? WHERE owner=? AND revision=?',[b.status,time,user.id,note,time,review[1],b.revision]);
   assert(result.count===1,'Application changed; refresh and review again',409);
   return {profile:selfProfile(await sellerProfile(q,review[1]))};
  }));
 }
}
