import {randomUUID} from 'node:crypto';
import {assert} from '../../core/util.js';
const now=()=>new Date().toISOString();
export async function healthInboxSchema(db){
 for(const sql of [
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
 if(path==='/api/health/inbox/conversations'&&method==='GET'){
  const rows=(await db.query(`SELECT m.id,m.sender,m.recipient,m.body,m.created,m.read_at,u.name AS peer_name FROM nh_direct_messages m JOIN nx2_users u ON u.id=CASE WHEN m.sender=? THEN m.recipient ELSE m.sender END WHERE (m.sender=? AND m.deleted_sender=0 OR m.recipient=? AND m.deleted_recipient=0) AND m.unsent=0 ORDER BY m.created DESC LIMIT 300`,[uid,uid,uid])).rows;
  const seen=new Set(),items=[];for(const r of rows){const peer=r.sender===uid?r.recipient:r.sender;if(!seen.has(peer)){seen.add(peer);items.push({...r,peer,unread:r.recipient===uid&&!r.read_at});}}
  return send({items});
 }
 const thread=path.match(/^\/api\/health\/inbox\/threads\/([a-f0-9-]+)$/);
 if(thread){const peer=thread[1];await notBlocked(db,uid,peer);assert(await mutualFollow(db,uid,peer),'Direct messages require mutual following',403);
  if(method==='GET'){
   const rows=(await db.query(`SELECT id,sender,recipient,body,created,read_at FROM nh_direct_messages WHERE ((sender=? AND recipient=? AND deleted_sender=0) OR (sender=? AND recipient=? AND deleted_recipient=0)) AND unsent=0 ORDER BY created DESC LIMIT 100`,[uid,peer,peer,uid])).rows;
   return send({items:rows.reverse()});
  }
  if(method==='POST'){
   const d=await body(),value=String(d.body??'').trim();assert(value.length>=1&&value.length<=2000,'Message must contain 1–2000 characters',400);
   const id=randomUUID(),created=now();await db.query('INSERT INTO nh_direct_messages(id,sender,recipient,body,created) VALUES(?,?,?,?,?)',[id,uid,peer,value,created]);
   await notifyHealth(db,peer,'message',uid,id,'New direct message');return send({id,created},201);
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
  const items=(await db.query('SELECT id,kind,actor,reference,body,created,read_at FROM nh_inbox_notifications WHERE owner=? AND deleted=0 ORDER BY created DESC LIMIT 100',[uid])).rows;return send({items});
 }
 const notification=path.match(/^\/api\/health\/inbox\/notifications\/([a-f0-9-]+)$/);
 if(notification&&['PATCH','DELETE'].includes(method)){
  if(method==='PATCH')await db.query('UPDATE nh_inbox_notifications SET read_at=? WHERE id=? AND owner=?',[now(),notification[1],uid]);
  else await db.query('UPDATE nh_inbox_notifications SET deleted=1 WHERE id=? AND owner=?',[notification[1],uid]);return send({ok:true});
 }
 return false;
}
