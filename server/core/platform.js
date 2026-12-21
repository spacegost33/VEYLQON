import {createHash} from 'node:crypto';
import {HttpError,assert} from './util.js';
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function sharedLimiter(url,local){
 if(!url)return {check:local,close:async()=>{}};
 const {createClient}=await import('redis');
 const client=createClient({url,disableOfflineQueue:true,socket:{connectTimeout:3000,reconnectStrategy:retries=>Math.min(5000,250*2**Math.min(retries,5))}});
 client.on('error',()=>console.warn('Shared rate limiter unavailable'));
 client.connect().catch(()=>{});
 const script="local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end; return n";
 return {
  async check(key,max,windowMs){
   if(!client.isReady)throw new HttpError(503,'Service recovering, retry shortly');
   let n, timer;
   try{n=await Promise.race([client.eval(script,{keys:['nova:v1:'+hash(key)],arguments:[String(windowMs)]}),new Promise((_,reject)=>{timer=setTimeout(reject,2000)})])}
   catch{throw new HttpError(503,'Service recovering, retry shortly')}
   finally{clearTimeout(timer)}
   assert(n<=max,'Too many requests, try later',429);
  },
  ready:()=>client.isReady,
  close:async()=>{if(client.isOpen)client.destroy()}
 };
}
export async function objectStore(env=process.env){
 if(!env.NOVA_FILES_BUCKET)return null;
 const {S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand}=await import('@aws-sdk/client-s3');
 const client=new S3Client({region:env.AWS_REGION,maxAttempts:2});
 const Bucket=env.NOVA_FILES_BUCKET;
 const call=cmd=>client.send(cmd,{abortSignal:AbortSignal.timeout(12000)});
 const input=id=>({Bucket,Key:'nova-cloud/v1/'+id});
 return {
  put:(id,Body)=>call(new PutObjectCommand({...input(id),Body,ServerSideEncryption:'AES256',ContentType:'application/octet-stream',ChecksumSHA256:createHash('sha256').update(Body).digest('base64')})),
  get:async id=>{const result=await call(new GetObjectCommand(input(id)));if(!(result.ContentLength<=1048576)){result.Body.destroy();throw Error('Invalid file length')}return Buffer.from(await result.Body.transformToByteArray())},
  remove:id=>call(new DeleteObjectCommand(input(id))),
  close:()=>client.destroy()
 };
}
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
