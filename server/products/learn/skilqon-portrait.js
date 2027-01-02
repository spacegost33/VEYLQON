import {createHash,randomUUID} from 'node:crypto';
import {assert,now} from '../../core/util.js';
const read=async(db,q,a=[])=>(await db.query(q,a)).rows[0],all=async(db,q,a=[])=>(await db.query(q,a)).rows;
const lock=db=>db.dialect==='postgres'?' FOR UPDATE':'',validId=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const MAX=512*1024,signature=Buffer.from('89504e470d0a1a0a','hex');
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0});
function crc32(data){let c=0xffffffff;for(const v of data)c=(c>>>8)^crcTable[(c^v)&255];return (c^0xffffffff)>>>0}
export async function normalizePublicPortrait(value){
 assert(typeof value==='string'&&value.length<=Math.ceil(MAX/3)*4&&/^[A-Za-z0-9+/]+={0,2}$/.test(value),'Choose a normalized PNG portrait up to 512 KiB');const raw=Buffer.from(value,'base64');assert(raw.length<=MAX&&raw.toString('base64')===value&&raw.subarray(0,8).equals(signature),'Invalid PNG portrait');
 let p=8,width=0,height=0,channels=0,seenIdat=false,closedIdat=false,end=false;const safe=[signature],idat=[];
 while(p<raw.length){assert(p+12<=raw.length,'Truncated PNG');const n=raw.readUInt32BE(p),stop=p+12+n;assert(n<=MAX&&stop<=raw.length,'Invalid PNG chunk');const type=raw.toString('ascii',p+4,p+8),data=raw.subarray(p+8,p+8+n);
  assert(/^[A-Za-z]{4}$/.test(type)&&crc32(raw.subarray(p+4,p+8+n))===raw.readUInt32BE(p+8+n),'Invalid PNG checksum');
  if(p===8){assert(type==='IHDR'&&n===13,'PNG header required');width=data.readUInt32BE(0);height=data.readUInt32BE(4);channels=data[9]===2?3:data[9]===6?4:0;assert(width>0&&height>0&&width<=512&&height<=512&&data[8]===8&&channels&&data[10]===0&&data[11]===0&&data[12]===0,'Portrait must be an 8-bit RGB/RGBA PNG up to 512 × 512');safe.push(raw.subarray(p,stop))}
  else if(type==='IDAT'){assert(!closedIdat&&n>0,'Invalid PNG pixel stream');seenIdat=true;idat.push(data);safe.push(raw.subarray(p,stop))}
  else if(type==='IEND'){assert(seenIdat&&n===0&&stop===raw.length,'PNG must end after image pixels');safe.push(raw.subarray(p,stop));end=true;break}
  else {assert((type.charCodeAt(0)&32)!==0,'Unsupported critical PNG chunk');if(seenIdat)closedIdat=true;/* Strip metadata, profiles, comments, EXIF, animation. */}
  p=stop
 }
 assert(end,'PNG ending required');
 const row=width*channels+1,expected=row*height;let count=0,reader;
 try{reader=new Blob([Buffer.concat(idat)]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();while(true){const v=await reader.read();if(v.done)break;assert(count+v.value.length<=expected,'PNG expands beyond allowed pixel size');for(let i=0;i<v.value.length;i++)if((count+i)%row===0)assert(v.value[i]<=4,'Invalid PNG pixel filter');count+=v.value.length}assert(count===expected,'PNG pixel stream incomplete')}
 catch(e){try{await reader?.cancel()}catch{}assert(false,'Malformed or oversized PNG portrait')}
 const clean=Buffer.concat(safe);return {data:clean.toString('base64'),hash:createHash('sha256').update(clean).digest('hex'),size:clean.length,width,height}
}
const meta=r=>r?{id:r.id,status:r.stage,size:Number(r.size_bytes),created:r.created,reason:r.reason||null}:null;
const image=r=>r?{...meta(r),mime:'image/png',data:r.data}:null;
async function own(db,owner){return {approved:image(await read(db,"SELECT * FROM sq_trainer_portraits WHERE owner=? AND stage='approved'",[owner])),pending:image(await read(db,"SELECT * FROM sq_trainer_portraits WHERE owner=? AND stage='pending'",[owner])),rejected:meta(await read(db,"SELECT * FROM sq_trainer_portraits WHERE owner=? AND stage='rejected'",[owner]))}}
export async function portraitRoutes(ctx,{adminSession,audit,hasAdultDOB}){
 const {db,user,path,method,body,send,req,rate}=ctx,r=path.slice('/api/skilqon/'.length),uid=user.id;
 if(r==='trainer/portrait'&&method==='GET')return send(await own(db,uid));
 if(r==='trainer/portrait'&&method==='POST'){assert(hasAdultDOB(user)&&user.emailVerified,'Verified adult trainer required',403);await rate('sq-portrait:'+uid,8,3600000);const b=await body();assert(b.publicConsent===true&&b.rightsConfirmed===true,'Explicit public display consent and image rights are required');const file=await normalizePublicPortrait(b.data),id=randomUUID(),at=now();return send(await db.transaction(async tx=>{const t=await read(tx,'SELECT status FROM sq_trainers WHERE owner=?'+lock(tx),[uid]);assert(t&&['draft','changes','rejected','submitted','approved'].includes(t.status),'Create or restore your trainer profile first',409);const pending=await read(tx,"SELECT id FROM sq_trainer_portraits WHERE owner=? AND stage='pending'",[uid]);assert((pending?.id??null)===(b.replaceId??null),'Portrait request changed; refresh',409);await tx.query("DELETE FROM sq_trainer_portraits WHERE owner=? AND stage IN ('pending','rejected')",[uid]);await tx.query("INSERT INTO sq_trainer_portraits(owner,stage,id,size_bytes,sha256,data,created,reason) VALUES(?,'pending',?,?,?,?,?,NULL)",[uid,id,file.size,file.hash,file.data,at]);return own(tx,uid)}),201)}
 if(r==='trainer/portrait'&&method==='DELETE'){const b=await body();assert(['pending','approved','rejected'].includes(b.stage)&&validId(b.id),'Invalid portrait selection');return send(await db.transaction(async tx=>{const t=await read(tx,'SELECT owner FROM sq_trainers WHERE owner=?'+lock(tx),[uid]);assert(t,'Trainer profile not found',404);const v=await tx.query('DELETE FROM sq_trainer_portraits WHERE owner=? AND stage=? AND id=?',[uid,b.stage,b.id]);assert(v.count===1,'Portrait changed; refresh',409);return own(tx,uid)}))}
 let m=r.match(/^trainers\/([a-f0-9-]+)\/portrait$/);if(m&&method==='GET'){assert(validId(m[1]),'Invalid trainer',404);const t=await read(db,"SELECT owner FROM sq_trainers WHERE owner=? AND status='approved'",[m[1]]);assert(t,'Verified trainer not found',404);return send({portrait:image(await read(db,"SELECT * FROM sq_trainer_portraits WHERE owner=? AND stage='approved'",[m[1]]))})}
 if(r==='admin/portrait-queue'&&method==='GET'){await adminSession(db,user,req,'trainer');return send({portraits:(await all(db,"SELECT p.owner,p.id,p.stage,p.created,p.size_bytes,t.data FROM sq_trainer_portraits p JOIN sq_trainers t ON t.owner=p.owner WHERE p.stage='pending' AND t.status='approved' AND p.owner<>? ORDER BY p.created LIMIT 100",[uid])).map(p=>({owner:p.owner,id:p.id,created:p.created,size:Number(p.size_bytes),displayName:JSON.parse(p.data).displayName}))})}
 m=r.match(/^admin\/portraits\/([a-f0-9-]+)$/);if(m&&['GET','POST'].includes(method)){await adminSession(db,user,req,'trainer');assert(validId(m[1]),'Invalid request',404);await rate('sq-portrait-review:'+uid,30,60000);return send(await db.transaction(async tx=>{const initial=await read(tx,"SELECT owner FROM sq_trainer_portraits WHERE id=? AND stage='pending'",[m[1]]);assert(initial&&initial.owner!==uid,'Portrait not pending',404);const t=await read(tx,'SELECT status FROM sq_trainers WHERE owner=?'+lock(tx),[initial.owner]);const p=await read(tx,"SELECT * FROM sq_trainer_portraits WHERE id=? AND owner=? AND stage='pending'",[m[1],initial.owner]);assert(p&&t?.status==='approved','A verified trainer must submit this portrait',409);const detail={trainerId:p.owner,portraitId:p.id,sha256:p.sha256};if(method==='GET'){await audit(tx,uid,'trainer_portrait_view',detail);return {portrait:image(p),trainerId:p.owner}}
  const b=await body();assert(['approved','rejected'].includes(b.status)&&typeof b.reason==='string'&&b.reason.trim().length>=5&&b.reason.trim().length<=500,'Decision and reason required');assert(await read(tx,"SELECT id FROM sq_audit WHERE actor=? AND action='trainer_portrait_view' AND detail=?",[uid,JSON.stringify(detail)]),'Open this exact portrait before reviewing',409);
  if(b.status==='approved'){await tx.query("DELETE FROM sq_trainer_portraits WHERE owner=? AND stage='approved'",[p.owner]);await tx.query("UPDATE sq_trainer_portraits SET stage='approved',reason=? WHERE id=?",[b.reason.trim(),p.id])}
  else {await tx.query("DELETE FROM sq_trainer_portraits WHERE owner=? AND stage='rejected'",[p.owner]);await tx.query("UPDATE sq_trainer_portraits SET stage='rejected',data='',reason=? WHERE id=?",[b.reason.trim(),p.id])}
  await audit(tx,uid,'trainer_portrait_decision',{...detail,status:b.status,reason:b.reason.trim()});return {ok:true}
 }))}
 return false
}
