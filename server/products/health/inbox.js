import {randomUUID} from 'node:crypto';
import {assert} from '../../core/util.js';
const now=()=>new Date().toISOString();
export async function healthInboxSchema(db){
 for(const sql of [
  `CREATE TABLE IF NOT EXISTS nh_message_requests(sender TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,body TEXT NOT NULL,status TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(sender,recipient))`,
  `CREATE TABLE IF NOT EXISTS nh_direct_messages(id TEXT PRIMARY KEY,sender TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,body TEXT NOT NULL,created TEXT NOT NULL,read_at TEXT,deleted_sender INTEGER NOT NULL DEFAULT 0,deleted_recipient INTEGER NOT NULL DEFAULT 0,unsent INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS nh_dm_inbox ON nh_direct_messages(recipient,created)`,
  `CREATE INDEX IF NOT EXISTS nh_dm_sent ON nh_direct_messages(sender,created)`,
  `CREATE TABLE IF NOT EXISTS nh_inbox_notifications(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,kind TEXT NOT NULL,actor TEXT REFERENCES nx2_users(id) ON DELETE SET NULL,reference TEXT,body TEXT NOT NULL,created TEXT NOT NULL,read_at TEXT,deleted INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS nh_notifications_owner ON nh_inbox_notifications(owner,created)`
 ])await db.query(sql);
}
export async function notifyHealth(db,owner,kind,actor,reference,body){
 await db.query('INSERT INTO nh_inbox_notifications(id,owner,kind,actor,reference,body,created) VALUES(?,?,?,?,?,?,?)',[randomUUID(),owner,kind,actor,reference,String(body).slice(0,240),now()]);
}
export async function mutualFollow(db,a,b){
 if(a===b)return false;
 const result=await db.query(`SELECT COUNT(*) AS n FROM nh_social_follows WHERE (follower=? AND followed=?) OR (follower=? AND followed=?)`,[a,b,b,a]);
 return Number(result.rows[0]?.n)===2;
}
async function notBlocked(db,a,b){
 const r=await db.query('SELECT 1 FROM nx2_blocks WHERE (owner=? AND blocked=?) OR (owner=? AND blocked=?)',[a,b,b,a]);
 assert(!r.rows.length,'Messaging unavailable',403);
}
export default async function healthInbox({db,path,method,url,user,send,body}){
 if(!path.startsWith('/api/health/inbox/'))return false;
 const uid=user.id;
 if(path==='/api/health/inbox/requests'&&method==='GET'){
  return send({items:(await db.query(`SELECT r.sender AS id,u.name,u.username,u.avatar,r.body,r.created FROM nh_message_requests r JOIN nx2_users u ON u.id=r.sender WHERE r.recipient=? AND r.status='pending' AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=r.sender AND b.blocked=r.recipient) OR (b.owner=r.recipient AND b.blocked=r.sender)) ORDER BY r.created DESC LIMIT 100`,[uid])).rows});
 }
 const req=path.match(/^\/api\/health\/inbox\/requests\/([a-f0-9-]+)$/);
 if(req&&['POST','PATCH','DELETE'].includes(method)){
  const peer=req[1];assert(peer!==uid,'Invalid recipient');await notBlocked(db,uid,peer);
  if(method==='POST'){
   assert((await db.query('SELECT id FROM nx2_users WHERE id=?',[peer])).rows.length,'Recipient not found',404);
   const d=await body(),value=String(d.body||'').trim();assert(value.length>0&&value.length<=500,'Request must contain 1–500 characters');
   await db.transaction(async tx=>{await tx.query('SELECT id FROM nx2_users WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[uid]);const n=(await tx.query('SELECT COUNT(*) AS n FROM nh_message_requests WHERE sender=? AND created>?',[uid,new Date(Date.now()-86400000).toISOString()])).rows[0].n;assert(Number(n)<10,'Daily message request limit',429);const r=await tx.query("INSERT INTO nh_message_requests VALUES(?,?,?,'pending',?) ON CONFLICT DO NOTHING",[uid,peer,value,now()]);assert(r.count,'Request already sent or declined',409);await notifyHealth(tx,peer,'message_request',uid,null,'New message request');});return send({ok:true},201);
  }
  await db.transaction(async tx=>{const r=(await tx.query("SELECT body FROM nh_message_requests WHERE sender=? AND recipient=? AND status='pending'"+(tx.dialect==='postgres'?' FOR UPDATE':''),[peer,uid])).rows[0];assert(r,'Request not found',404);await tx.query('UPDATE nh_message_requests SET status=? WHERE sender=? AND recipient=?',[method==='PATCH'?'accepted':'declined',peer,uid]);if(method==='PATCH')await tx.query('INSERT INTO nh_direct_messages(id,sender,recipient,body,created) VALUES(?,?,?,?,?)',[randomUUID(),peer,uid,r.body,now()]);});return send({ok:true});
 }
 if(path==='/api/health/inbox/conversations'&&method==='GET'){
 const rows=(await db.query(`WITH ranked AS (SELECT m.id,m.sender,m.recipient,m.body,m.created,m.read_at,CASE WHEN m.sender=? THEN m.recipient ELSE m.sender END AS peer,ROW_NUMBER() OVER (PARTITION BY CASE WHEN m.sender=? THEN m.recipient ELSE m.sender END ORDER BY m.created DESC,m.id DESC) AS rank FROM nh_direct_messages m WHERE (m.sender=? AND m.deleted_sender=0 OR m.recipient=? AND m.deleted_recipient=0) AND m.unsent=0 AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=m.sender AND b.blocked=m.recipient) OR (b.owner=m.recipient AND b.blocked=m.sender))) SELECT r.*,u.name AS peer_name,u.avatar AS peer_avatar,CASE WHEN p.peer IS NULL THEN 0 ELSE 1 END AS pinned FROM ranked r JOIN nx2_users u ON u.id=r.peer LEFT JOIN nh_fitvyn_dm_pins p ON p.owner=? AND p.peer=r.peer WHERE r.rank=1 ORDER BY pinned DESC,r.created DESC,r.id DESC LIMIT 300`,[uid,uid,uid,uid,uid])).rows;
 return send({items:rows.map(({rank,...r})=>({...r,pinned:!!r.pinned,read_at:r.recipient===uid?r.read_at:null,unread:r.recipient===uid&&!r.read_at}))});
 }
 const pin=path.match(/^\/api\/health\/inbox\/pins\/([a-f0-9-]+)$/);
 if(pin&&method==='PUT'){const peer=pin[1],d=await body();assert(typeof d.pinned==='boolean'&&peer!==uid,'Invalid pin');await notBlocked(db,uid,peer);assert((await db.query('SELECT 1 FROM nh_direct_messages WHERE unsent=0 AND ((sender=? AND recipient=? AND deleted_sender=0) OR (sender=? AND recipient=? AND deleted_recipient=0)) LIMIT 1',[uid,peer,peer,uid])).rows.length,'Conversation missing',404);if(d.pinned)await db.query('INSERT INTO nh_fitvyn_dm_pins(owner,peer,updated) VALUES(?,?,?) ON CONFLICT(owner,peer) DO UPDATE SET updated=excluded.updated',[uid,peer,now()]);else await db.query('DELETE FROM nh_fitvyn_dm_pins WHERE owner=? AND peer=?',[uid,peer]);return send({ok:true})}
 if(path==='/api/health/inbox/notifications/read-all'&&method==='POST'){await db.query('UPDATE nh_inbox_notifications SET read_at=? WHERE owner=? AND deleted=0 AND read_at IS NULL',[now(),uid]);return send({ok:true})}
 const thread=path.match(/^\/api\/health\/inbox\/threads\/([a-f0-9-]+)$/);
 if(thread){const peer=thread[1];await notBlocked(db,uid,peer);assert(await mutualFollow(db,uid,peer)||(await db.query("SELECT 1 FROM nh_message_requests WHERE status='accepted' AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))",[uid,peer,peer,uid])).rows.length,'Direct messages require mutual following or an accepted request',403);
  if(method==='GET'){
   const rows=(await db.query(`SELECT id,sender,recipient,body,created,read_at FROM nh_direct_messages WHERE ((sender=? AND recipient=? AND deleted_sender=0) OR (sender=? AND recipient=? AND deleted_recipient=0)) AND unsent=0 ORDER BY created DESC LIMIT 100`,[uid,peer,peer,uid])).rows;
   const pref=(await db.query('SELECT settings FROM nh_privacy WHERE owner=?',[peer])).rows[0];let receipts=false;try{receipts=JSON.parse(pref?.settings||'{}').read_receipts===true}catch{}
   await db.query('UPDATE nh_direct_messages SET read_at=? WHERE sender=? AND recipient=? AND read_at IS NULL',[now(),peer,uid]);return send({items:rows.reverse().map(r=>({...r,read_at:r.recipient===uid||receipts?r.read_at:null}))});
  }
  if(method==='POST'){
   const d=await body(),value=String(d.body??'').trim();assert(value.length>=1&&value.length<=2000,'Message must contain 1–2000 characters',400);
   if(d.clientId!==undefined)assert(typeof d.clientId==='string'&&/^[a-f0-9-]{36}$/i.test(d.clientId),'Invalid client ID');
   const result=await db.transaction(async tx=>{await tx.query('SELECT id FROM nx2_users WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[uid]);await notBlocked(tx,uid,peer);if(d.clientId){const existing=(await tx.query('SELECT k.recipient,m.id,m.created,m.body FROM nh_fitvyn_message_keys k JOIN nh_direct_messages m ON m.id=k.message_id WHERE k.sender=? AND k.client_id=?',[uid,d.clientId])).rows[0];if(existing){assert(existing.recipient===peer&&existing.body===value,'Client ID already used',409);return {id:existing.id,created:existing.created}}}const id=randomUUID(),created=now();await tx.query('INSERT INTO nh_direct_messages(id,sender,recipient,body,created) VALUES(?,?,?,?,?)',[id,uid,peer,value,created]);if(d.clientId)await tx.query('INSERT INTO nh_fitvyn_message_keys(sender,client_id,message_id,recipient) VALUES(?,?,?,?)',[uid,d.clientId,id,peer]);await notifyHealth(tx,peer,'message',uid,id,'New direct message');return {id,created}});return send(result,201);
  }
 }
 const mark=path.match(/^\/api\/health\/inbox\/messages\/([a-f0-9-]+)\/(read|unsend|delete)$/);
 if(mark&&method==='POST'){
  const [_,id,action]=mark;
  if(action==='read')await db.query('UPDATE nh_direct_messages SET read_at=? WHERE id=? AND recipient=? AND read_at IS NULL',[now(),id,uid]);
  if(action==='unsend'){const r=await db.query('UPDATE nh_direct_messages SET unsent=1,body=? WHERE id=? AND sender=?',['',id,uid]);assert(r.count,'Message not found',404);}
  if(action==='delete'){const r=await db.query('UPDATE nh_direct_messages SET deleted_sender=CASE WHEN sender=? THEN 1 ELSE deleted_sender END,deleted_recipient=CASE WHEN recipient=? THEN 1 ELSE deleted_recipient END WHERE id=? AND (sender=? OR recipient=?)',[uid,uid,id,uid,uid]);assert(r.count,'Message not found',404);}
  return send({ok:true});
 }
 if(path==='/api/health/inbox/notifications'&&method==='GET'){
  const items=(await db.query(`SELECT n.id,n.kind,n.actor,n.reference,n.body,n.created,n.read_at,u.name AS actor_name,u.avatar AS actor_avatar FROM nh_inbox_notifications n LEFT JOIN nx2_users u ON u.id=n.actor WHERE n.owner=? AND n.deleted=0 AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=n.owner AND b.blocked=n.actor) OR (b.owner=n.actor AND b.blocked=n.owner)) ORDER BY n.created DESC LIMIT 100`,[uid])).rows;return send({items});
 }
 const notification=path.match(/^\/api\/health\/inbox\/notifications\/([a-f0-9-]+)$/);
 if(notification&&['PATCH','DELETE'].includes(method)){
  if(method==='PATCH')await db.query('UPDATE nh_inbox_notifications SET read_at=? WHERE id=? AND owner=?',[now(),notification[1],uid]);
  else await db.query('UPDATE nh_inbox_notifications SET deleted=1 WHERE id=? AND owner=?',[notification[1],uid]);return send({ok:true});
 }
 return false;
}
