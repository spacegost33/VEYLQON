import {randomUUID} from 'node:crypto';
import {assert,now} from '../../core/util.js';
import {FILE_LIMIT,STORAGE_LIMIT} from '../../../web/core/cloud-model.js';
import account from '../account/routes.js';
const read=async(db,q,a=[]) => (await db.query(q,a)).rows[0],all=async(db,q,a=[]) => (await db.query(q,a)).rows;
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const recordKinds=['nl.assignments','nl.resources','nl.papers'];
const mimeValid=(mime,buf)=>mime==='image/png'?buf.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):mime==='image/jpeg'?buf.subarray(0,3).equals(Buffer.from('ffd8ff','hex')):mime==='application/pdf'?buf.subarray(0,5).toString()==='%PDF-':mime==='text/plain'?!buf.includes(0):false;
export async function filesRoutes(ctx){
 const {db,user,path,method,body,send}=ctx,r=path.slice('/api/skilqon/'.length),owner=user.id;
 if(r==='account/password'&&method==='POST')return account({...ctx,path:'/api/account/password'});
 if(r==='learner/attachments'&&method==='POST'){
  const b=await body();assert(id(b.recordId),'Select an existing learning record first');const name=b.name,mime=b.mime;assert(typeof name==='string'&&name.trim().length>0&&name.length<=120&&!/[\x00-\x1f\x7f/\\]/.test(name),'Invalid filename');assert(typeof b.data==='string'&&b.data.length<=Math.ceil(FILE_LIMIT/3)*4&&/^[a-zA-Z0-9+/]*={0,2}$/.test(b.data),'Invalid attachment');const buf=Buffer.from(b.data,'base64');assert(buf.length&&buf.length<=FILE_LIMIT&&buf.toString('base64')===b.data&&mimeValid(mime,buf),'Use a genuine PDF, PNG, JPEG or plain-text file up to 1 MiB');const fid=randomUUID();
  return send(await db.transaction(async tx=>{
   await tx.query('SELECT id FROM nx2_users WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[owner]);const rec=await read(tx,'SELECT id,kind,data,revision FROM nx2_records WHERE id=? AND owner=? AND deleted=0'+(tx.dialect==='postgres'?' FOR UPDATE':''),[b.recordId,owner]);assert(rec&&recordKinds.includes(rec.kind),'Learning record not found',404);assert(rec.revision===b.revision,'Record changed; refresh',409);const used=Number((await read(tx,'SELECT COALESCE(SUM(size),0) n FROM nx2_files WHERE owner=?',[owner])).n);assert(used+buf.length<=STORAGE_LIMIT,'File storage quota reached',409);const data=JSON.parse(rec.data);
   await tx.query('INSERT INTO nx2_files(id,owner,name,mime,size,data,created,folder) VALUES(?,?,?,?,?,?,?,?)',[fid,owner,name.trim(),mime,buf.length,b.data,now(),'']);data.file=fid;const change=await tx.query('UPDATE nx2_records SET data=?,revision=revision+1,updated=? WHERE id=? AND owner=? AND revision=?',[JSON.stringify(data),now(),rec.id,owner,rec.revision]);assert(change.count===1,'Record changed; refresh',409);return {id:fid,name:name.trim(),mime,size:buf.length,recordId:rec.id,revision:rec.revision+1}
  }),201)
 }
 const m=r.match(/^learner\/attachments\/([a-f0-9-]+)$/);if(m&&method==='GET'){assert(id(m[1]),'Invalid record ID');const rec=await read(db,'SELECT kind,data FROM nx2_records WHERE id=? AND owner=? AND deleted=0',[m[1],owner]);assert(rec&&recordKinds.includes(rec.kind),'Learning record not found',404);const f=JSON.parse(rec.data).file;assert(id(f),'No attachment',404);const file=await read(db,'SELECT id,name,mime,size,data FROM nx2_files WHERE id=? AND (owner=? OR EXISTS(SELECT 1 FROM nx2_shares WHERE file_id=? AND recipient=?))',[f,owner,f,owner]);assert(file,'Attachment not found',404);const bytes=Buffer.from(file.data,'base64');assert(bytes.length<=FILE_LIMIT&&mimeValid(file.mime,bytes),'Unsupported attachment format',415);return send({name:file.name,mime:file.mime,size:Number(file.size),data:bytes.toString('base64')})}
 if(r==='learner/export'&&method==='GET'){
  const profile=await read(db,"SELECT data,updated FROM sq_profiles WHERE owner=? AND role='learner'",[owner]);const records=(await all(db,"SELECT id,kind,data,created,updated,revision FROM nx2_records WHERE owner=? AND kind LIKE 'nl.%' AND deleted=0 ORDER BY updated DESC LIMIT 5000",[owner])).map(x=>({...x,data:JSON.parse(x.data)}));const privateRecords=(await all(db,'SELECT id,kind,data,created,updated,revision FROM sq_private WHERE owner=? ORDER BY updated DESC LIMIT 3000',[owner])).map(x=>({...x,data:JSON.parse(x.data)}));
  const enrollments=await all(db,'SELECT course,created FROM sq_enrollments WHERE owner=?',[owner]),completions=await all(db,'SELECT lesson,created FROM sq_completions WHERE owner=?',[owner]),certificates=await all(db,'SELECT id,course,course_title,lesson_count,issued FROM sq_certificates WHERE owner=?',[owner]);
  return send({exportedAt:now(),scope:'MentorSlate learner-owned records only',profile:profile?JSON.parse(profile.data):null,records,privateRecords,enrollments,completions,certificates})
 }
 return false
}
