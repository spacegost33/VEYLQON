// AIR memories are explicit owner-created records in the existing database.
// Model outputs, screens, notification contents and other accounts cannot write here.
import {assert,now} from '../../core/util.js';
import {createRecord} from '../../core/records.js';
const KIND='ai.memories';
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/i.test(id);
function fact(value){
 assert(typeof value==='string'&&value.trim().length>0&&value.length<=300&&!/[\u0000-\u001f\u007f]/u.test(value),'Enter a single remembered fact of 1–300 characters');
 // Do not store obvious credentials as assistant memory.
 assert(!/\b(?:password|passcode|otp|verification code|api key|access token|private key|secret key|pin code)\s*[:=]/i.test(value),'Do not store credentials in AIR memory');
 return value.trim();
}
async function list(db,owner){
 const rows=(await db.query('SELECT id,data,revision FROM nx2_records WHERE owner=? AND kind=? AND deleted=0 ORDER BY updated DESC LIMIT 30',[owner,KIND])).rows;
 return rows.map(r=>({id:r.id,fact:JSON.parse(r.data).fact,revision:r.revision}));
}
export async function airMemory({db,user,method,body}){
 assert(user?.id,'Sign in required',401);
 const owner=user.id;
 if(method==='GET')return {memories:await list(db,owner)};
 assert(method==='POST','Method not allowed',405);
 const b=await body();
 assert(b&&typeof b==='object'&&!Array.isArray(b)&&b.confirmed===true,'Confirm the precise memory change');
 const allowed={remember:['action','confirmed','fact'],edit:['action','confirmed','id','revision','fact'],forget:['action','confirmed','id','revision'],clear:['action','confirmed']};
 assert(Object.hasOwn(allowed,b.action)&&Object.keys(b).every(k=>allowed[b.action].includes(k)),'Invalid memory action');
 return db.transaction(async tx=>{
  if(db.dialect==='postgres')await tx.query('SELECT id FROM nx2_users WHERE id=? FOR UPDATE',[owner]);
  if(b.action==='remember'){
   const value=fact(b.fact), existing=await list(tx,owner);
   assert(existing.length<30,'Memory full; remove a fact first',409);
   if(existing.some(m=>m.fact===value))return {ok:true,already:true};
   await createRecord(tx,owner,KIND,{title:'AIR memory',fact:value});
  } else if(b.action==='clear'){
   await tx.query('DELETE FROM nx2_records WHERE owner=? AND kind=?',[owner,KIND]);
  } else {
   assert(validId(b.id)&&Number.isInteger(b.revision)&&b.revision>=0,'Invalid memory reference');
   const row=(await tx.query('SELECT id,revision FROM nx2_records WHERE id=? AND owner=? AND kind=? AND deleted=0',[b.id,owner,KIND])).rows[0];
   assert(row,'Memory not found',404);assert(row.revision===b.revision,'Memory changed; refresh',409);
   if(b.action==='forget'){
    const changed=await tx.query('DELETE FROM nx2_records WHERE id=? AND owner=? AND kind=? AND revision=?',[b.id,owner,KIND,b.revision]);assert(changed.count===1,'Memory changed; refresh',409);
   }else{
    const changed=await tx.query('UPDATE nx2_records SET data=?,updated=?,revision=revision+1 WHERE id=? AND owner=? AND kind=? AND revision=?',[JSON.stringify({title:'AIR memory',fact:fact(b.fact)}),now(),b.id,owner,KIND,b.revision]);assert(changed.count===1,'Memory changed; refresh',409);
   }
  }
  return {ok:true};
 });
}
