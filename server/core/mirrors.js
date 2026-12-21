import {createHash} from 'node:crypto';
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
// Cloud file bytes are immutable. Keep the original copy during the migration window.
// Journal before each PUT so even an interrupted write can be reconciled later.
export async function reconcileFiles(db,store,limit=10){
 if(!store)return 0;
 const gone=await db.query('SELECT m.id FROM nx2_object_mirrors m LEFT JOIN nx2_files f ON f.id=m.id WHERE f.id IS NULL LIMIT ?',[limit]);
 for(const {id} of gone.rows){await store.remove(id);await db.query('DELETE FROM nx2_object_mirrors WHERE id=?',[id])}
 const pending=await db.query("SELECT f.id,f.data FROM nx2_files f LEFT JOIN nx2_object_mirrors m ON m.id=f.id WHERE m.digest IS NULL ORDER BY f.id LIMIT ?",[limit]);
 for(const {id,data} of pending.rows){
  const bytes=Buffer.from(data,'base64'),digest=hash(bytes);
  await db.query('INSERT INTO nx2_object_mirrors(id) VALUES(?) ON CONFLICT(id) DO NOTHING',[id]);
  await store.put(id,bytes);
  if(hash(await store.get(id))!==digest)throw Error('Object verification failed');
  await db.query('UPDATE nx2_object_mirrors SET digest=? WHERE id=?',[digest,id]);
 }
 return pending.rows.length;
}
export async function cloudBytes(db,store,f){
 const original=Buffer.from(f.data,'base64');
 if(store){
  const m=(await db.query('SELECT digest FROM nx2_object_mirrors WHERE id=?',[f.id])).rows[0];
  if(m?.digest)try{
   const bytes=await store.get(f.id);
   if(hash(bytes)===m.digest&&m.digest===hash(original))return bytes;
   await db.query('UPDATE nx2_object_mirrors SET digest=NULL WHERE id=?',[f.id]);
  }catch(e){
    if(e.name==='NoSuchKey'||e.$metadata?.httpStatusCode===404)
     await db.query('UPDATE nx2_object_mirrors SET digest=NULL WHERE id=?',[f.id]);
    console.warn('Object read failed, serving database source');
   }
 }
 return original;
}
