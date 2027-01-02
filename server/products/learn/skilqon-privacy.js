/* Account-owned privacy requests; never delete the shared VEYLQON identity. */
import {randomUUID} from 'node:crypto';
import {assert,now} from '../../core/util.js';
const read=async(db,q,a=[]) => (await db.query(q,a)).rows[0],all=async(db,q,a=[]) => (await db.query(q,a)).rows;
const lock=db=>db.dialect==='postgres'?' FOR UPDATE':'';
async function summary(db,owner,role){
 const bookingScope=role==='trainer'?'o.owner=?':'b.learner=?';
 const bookings=Number((await read(db,"SELECT COUNT(*) n FROM sq_bookings b JOIN sq_slots s ON s.id=b.slot JOIN sq_offers o ON o.id=s.offer WHERE b.status='confirmed' AND "+bookingScope,[owner])).n);
 const courses=role==='trainer'?Number((await read(db,"SELECT COUNT(*) n FROM sq_courses WHERE owner=? AND status='published'",[owner])).n):0;
 const openCases=Number((await read(db,"SELECT COUNT(*) n FROM sq_support WHERE owner=? AND status='open' AND id NOT IN (SELECT ticket FROM sq_privacy_requests WHERE owner=?)",[owner,owner])).n);
 const req=await read(db,'SELECT * FROM sq_privacy_requests WHERE owner=? AND role=?',[owner,role]);
 return {role,bookings,courses,openCases,request:req?{status:req.status,ticket:req.ticket,created:req.created,updated:req.updated}:null,automaticErasure:false};
}
export async function privacyRoutes(ctx,{reauth}){
 const {db,user,path,method,body,send,url,rate}=ctx,r=path.slice('/api/skilqon/'.length),uid=user.id;
 if(r==='account/reauth'&&method==='POST'){await rate('sq-reauth:'+uid,6,300000);const b=await body();await reauth(db,user,b.password);return send({ok:true})}
 if(r==='account/sessions'&&method==='GET')return send({sessions:await all(db,'SELECT public_id AS id,device,created,expires FROM nx2_sessions WHERE owner=? AND expires>? ORDER BY created DESC',[uid,now()])});
 if(r==='account/sessions/revoke'&&method==='POST'){await rate('sq-reauth:'+uid,6,300000);const b=await body();assert(typeof b.id==='string'&&b.id.length>=1&&b.id.length<=128,'Invalid session');await reauth(db,user,b.password);await db.query('DELETE FROM nx2_sessions WHERE owner=? AND public_id=?',[uid,b.id]);return send({ok:true})}
 if(r==='account/closure'&&method==='GET'){const role=url.searchParams.get('role');assert(['learner','trainer'].includes(role),'Invalid product role');return send(await summary(db,uid,role))}
 if(r==='account/closure'&&method==='POST'){
  const b=await body(),role=b.role;assert(['learner','trainer'].includes(role),'Invalid product role');assert(b.confirm===('trainer'===role?'CLOSE':'DELETE'),'Type the confirmation word');await rate('sq-reauth:'+uid,6,300000);await reauth(db,user,b.password);
  return send(await db.transaction(async tx=>{
   await tx.query('SELECT id FROM nx2_users WHERE id=?'+lock(tx),[uid]);const existing=await read(tx,'SELECT * FROM sq_privacy_requests WHERE owner=? AND role=?'+lock(tx),[uid,role]);
   if(existing?.status==='pending')return summary(tx,uid,role);
   const at=now(),ticket=randomUUID(),subject=role==='trainer'?'MentorSlate trainer workspace closure request':'MentorSlate learner data deletion request',counts=await summary(tx,uid,role);
   await tx.query("INSERT INTO sq_support(id,owner,category,subject,status,created,updated) VALUES(?,?,'Privacy or safety',?,'open',?,?)",[ticket,uid,subject,at,at]);
   await tx.query('INSERT INTO sq_support_messages(id,ticket,actor,staff,body,created) VALUES(?,?,?,0,?,?)',[randomUUID(),ticket,uid,'Account owner verified password and requested a MentorSlate-only closure/data deletion review. This does not authorize deletion of the shared VEYLQON account. Confirmed bookings: '+counts.bookings+'; published courses: '+counts.courses+'; other open support cases: '+counts.openCases+'. Review retention and obligations before any erasure.',at]);
   if(existing)await tx.query("UPDATE sq_privacy_requests SET ticket=?,status='pending',created=?,updated=? WHERE owner=? AND role=?",[ticket,at,at,uid,role]);else await tx.query("INSERT INTO sq_privacy_requests(owner,role,ticket,status,created,updated) VALUES(?,?,?,'pending',?,?)",[uid,role,ticket,at,at]);
   return summary(tx,uid,role)
  }),201)
 }
 if(r==='account/closure'&&method==='DELETE'){const b=await body();assert(['learner','trainer'].includes(b.role)&&b.confirm===true,'Confirm withdrawal');return send(await db.transaction(async tx=>{
   const r=await read(tx,'SELECT * FROM sq_privacy_requests WHERE owner=? AND role=?'+lock(tx),[uid,b.role]);assert(r?.status==='pending','No pending request',404);const at=now();await tx.query("UPDATE sq_privacy_requests SET status='withdrawn',updated=? WHERE owner=? AND role=?",[at,uid,b.role]);await tx.query("UPDATE sq_support SET status='resolved',updated=? WHERE id=? AND owner=?",[at,r.ticket,uid]);await tx.query('INSERT INTO sq_support_messages(id,ticket,actor,staff,body,created) VALUES(?,?,?,0,?,?)',[randomUUID(),r.ticket,uid,'Account owner withdrew the MentorSlate-only privacy request.',at]);return summary(tx,uid,b.role)
  }))}
 return false
}
