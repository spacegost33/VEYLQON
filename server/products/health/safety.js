import {notifyHealth,mutualFollow} from './inbox.js';
import {randomUUID} from 'node:crypto';
import {assert} from '../../core/util.js';
const iso=()=>new Date().toISOString();
export function safetyDuration(input){
  assert(Number.isInteger(input)&&input>=15&&input<=1440,'Choose a duration between 15 minutes and 24 hours',400);
  return input;
}
export function safetyExpired(s,now=Date.now()){return !s||s.stopped_at!==null||Date.parse(s.expires_at)<=now;}
export async function healthSafetySchema(db){
  for(const q of [
    `CREATE TABLE IF NOT EXISTS nh_safety_sessions(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,started_at TEXT NOT NULL,expires_at TEXT NOT NULL,stopped_at TEXT,sos_at TEXT,checkin_at TEXT,created TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS nh_safety_owner ON nh_safety_sessions(owner,expires_at)`,
    `CREATE TABLE IF NOT EXISTS nh_safety_contacts(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,name TEXT NOT NULL,contact TEXT NOT NULL,created TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS nh_safety_contacts_owner ON nh_safety_contacts(owner)`,
    `CREATE TABLE IF NOT EXISTS nh_trusted(contact_id TEXT PRIMARY KEY REFERENCES nh_safety_contacts(id) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE)`,
    `CREATE TABLE IF NOT EXISTS nh_share(session_id TEXT REFERENCES nh_safety_sessions(id) ON DELETE CASCADE,contact_id TEXT REFERENCES nh_trusted(contact_id) ON DELETE CASCADE,PRIMARY KEY(session_id,contact_id))`,
    `CREATE TABLE IF NOT EXISTS nh_position(session_id TEXT PRIMARY KEY REFERENCES nh_safety_sessions(id) ON DELETE CASCADE,lat REAL,lon REAL,stamp TEXT)`
  ])await db.query(q);
}
export default async function healthSafety({db,path,method,url,user,send,body}){
 if(!path.startsWith('/api/health/safety'))return false;
 const owner=user.id;
 if(path==='/api/health/safety'&&method==='GET'){
   const sessions=(await db.query('SELECT id,started_at,expires_at,stopped_at,sos_at,checkin_at,(SELECT COUNT(*) FROM nh_share h WHERE h.session_id=nh_safety_sessions.id) AS sharing FROM nh_safety_sessions WHERE owner=? ORDER BY started_at DESC LIMIT 20',[owner])).rows;
   const contacts=(await db.query('SELECT c.id,c.name,c.contact,t.recipient FROM nh_safety_contacts c LEFT JOIN nh_trusted t ON c.id=t.contact_id WHERE c.owner=? ORDER BY created DESC LIMIT 10',[owner])).rows;
   const incoming=(await db.query(`SELECT DISTINCT s.id,u.username,s.expires_at,s.sos_at,p.lat,p.lon,p.stamp FROM nh_share h JOIN nh_trusted t ON t.contact_id=h.contact_id JOIN nh_safety_sessions s ON s.id=h.session_id JOIN nx2_users u ON u.id=s.owner LEFT JOIN nh_position p ON p.session_id=s.id WHERE t.recipient=? AND s.stopped_at IS NULL AND s.expires_at>?`,[owner,iso()])).rows;
   const sent=(await db.query('SELECT p.* FROM nh_position p JOIN nh_safety_sessions s ON s.id=p.session_id WHERE s.owner=? AND s.stopped_at IS NULL AND s.expires_at>?',[owner,iso()])).rows[0];
   return send({incoming,sent,sessions:sessions.map(s=>({...s,sharing:Number(s.sharing),active:!safetyExpired(s)})),contacts,deliveryEnabled:false,notice:'No automatic SMS, emergency call, or external dispatch is configured.'});
 }
 if(path==='/api/health/safety/contacts'&&method==='POST'){
   const b=await body();assert(typeof b.name==='string'&&b.name.trim().length>0&&b.name.length<=80,'Invalid contact name',400);
   assert(typeof b.contact==='string'&&b.contact.trim().length>=(b.contact.startsWith("@")?3:5)&&b.contact.length<=120,'Invalid contact details',400);
   const count=(await db.query('SELECT COUNT(*) AS n FROM nh_safety_contacts WHERE owner=?',[owner])).rows[0];assert(Number(count.n)<10,'Maximum ten safety contacts',409);
   let peer;
   if(b.contact.startsWith('@')){
    peer=(await db.query('SELECT id FROM nx2_users WHERE username=?',[b.contact.slice(1).trim().toLowerCase()])).rows[0];
    assert(peer&&await mutualFollow(db,owner,peer.id),'Choose a mutual follower',400);
   }
   const id=randomUUID();await db.query('INSERT INTO nh_safety_contacts(id,owner,name,contact,created) VALUES(?,?,?,?,?)',[id,owner,b.name.trim(),b.contact.trim(),iso()]);
   if(peer)await db.query('INSERT INTO nh_trusted VALUES(?,?)',[id,peer.id]);
   return send({ok:true,id},201);
 }
 const contact=path.match(/^\/api\/health\/safety\/contacts\/([a-f0-9-]+)$/);
 if(contact&&method==='DELETE'){const r=await db.query('DELETE FROM nh_safety_contacts WHERE id=? AND owner=?',[contact[1],owner]);assert(r.count,'Contact not found',404);return send({ok:true});}
 if(path==='/api/health/safety/sessions'&&method==='POST'){
   const b=await body();const minutes=safetyDuration(b.minutes);
   const existing=(await db.query('SELECT id,expires_at,stopped_at FROM nh_safety_sessions WHERE owner=? ORDER BY started_at DESC LIMIT 1',[owner])).rows[0];
   assert(safetyExpired(existing),'Stop the active safety session first',409);
   const peers=[];
   for(const key of new Set(Array.isArray(b.contacts)?b.contacts.slice(0,10):[])){
    const peer=(await db.query('SELECT recipient FROM nh_trusted JOIN nh_safety_contacts ON contact_id=id WHERE id=? AND owner=?',[key,owner])).rows[0];
    assert(peer&&await mutualFollow(db,owner,peer.recipient),'Contact unavailable',400);peers.push([key,peer.recipient])
   }
   const start=Date.now(),id=randomUUID();await db.transaction(async tx=>{await tx.query('INSERT INTO nh_safety_sessions(id,owner,started_at,expires_at,created) VALUES(?,?,?,?,?)',[id,owner,new Date(start).toISOString(),new Date(start+minutes*60000).toISOString(),iso()]);
   for(const [key,recipient] of peers){
    await tx.query('INSERT INTO nh_share VALUES(?,?)',[id,key]);
    await notifyHealth(tx,recipient,'safety',owner,id,'Live location shared · open Profile → Safety')
   }});return send({ok:true,id,expires_at:new Date(start+minutes*60000).toISOString()},201);
 }
 const session=path.match(/^\/api\/health\/safety\/sessions\/([a-f0-9-]+)\/(stop|checkin|sos|position|extend)$/);
 if(session&&method==='POST'){
   const r=(await db.query('SELECT * FROM nh_safety_sessions WHERE id=? AND owner=?',[session[1],owner])).rows[0];assert(r,'Safety session not found',404);
   const action=session[2];if(action==='stop'){assert(!r.stopped_at,'Already stopped',409);await db.query('UPDATE nh_safety_sessions SET stopped_at=? WHERE id=? AND owner=?',[iso(),session[1],owner]);await db.query('DELETE FROM nh_position WHERE session_id=?',[r.id]);return send({ok:true,active:false});}
   assert(!safetyExpired(r),'Safety session has expired',409);
   if(action==='position'){
     const {lat,lon}=await body();assert(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180,'Invalid position',400);
     await db.query('DELETE FROM nh_position WHERE session_id IN (SELECT id FROM nh_safety_sessions WHERE stopped_at IS NOT NULL OR expires_at<=?)',[iso()]);
     await db.query('INSERT INTO nh_position VALUES(?,?,?,?) ON CONFLICT(session_id) DO UPDATE SET lat=excluded.lat,lon=excluded.lon,stamp=excluded.stamp',[r.id,lat,lon,iso()]);return send({ok:true})
   }
   if(action==='extend'){
     const end=Math.min(Date.parse(r.started_at)+86400000,Date.parse(r.expires_at)+3600000);
     await db.query('UPDATE nh_safety_sessions SET expires_at=? WHERE id=?',[new Date(end).toISOString(),r.id]);return send({ok:true})
   }
   if(action==='sos'){
    const peers=(await db.query('SELECT DISTINCT recipient FROM nh_share JOIN nh_trusted USING(contact_id) WHERE session_id=?',[r.id])).rows;
    if(!r.sos_at||Date.now()-Date.parse(r.sos_at)>30000)for(const peer of peers)await notifyHealth(db,peer.recipient,'safety',owner,r.id,'SOS · Open Profile → Safety for last shared location');
    await db.query('UPDATE nh_safety_sessions SET sos_at=? WHERE id=? AND owner=?',[iso(),session[1],owner]);return send({ok:true,inboxCount:peers.length,delivered:false,warning:'SOS saved in app only. Call local emergency services directly.'});}
   await db.query('UPDATE nh_safety_sessions SET checkin_at=? WHERE id=? AND owner=?',[iso(),session[1],owner]);return send({ok:true});
 }
 return false;
}
