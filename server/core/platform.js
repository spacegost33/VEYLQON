import {deploymentSetting} from '../../cloudflare/origins.js';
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
 const Bucket=deploymentSetting(env,'FILES_BUCKET');
 if(!Bucket)return null;
 const {S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand}=await import('@aws-sdk/client-s3');
 const client=new S3Client({region:env.AWS_REGION,maxAttempts:2});
 const call=cmd=>client.send(cmd,{abortSignal:AbortSignal.timeout(12000)});
 const input=id=>({Bucket,Key:'nova-cloud/v1/'+id});
 return {
  put:(id,Body)=>call(new PutObjectCommand({...input(id),Body,ServerSideEncryption:'AES256',ContentType:'application/octet-stream',ChecksumSHA256:createHash('sha256').update(Body).digest('base64')})),
  get:async id=>{const result=await call(new GetObjectCommand(input(id)));if(!(result.ContentLength<=1048576)){result.Body.destroy();throw Error('Invalid file length')}return Buffer.from(await result.Body.transformToByteArray())},
  remove:id=>call(new DeleteObjectCommand(input(id))),
  close:()=>client.destroy()
 };
}
export {cloudBytes,reconcileFiles} from './mirrors.js';
