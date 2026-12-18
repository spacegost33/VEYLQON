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
    `CREATE INDEX IF NOT EXISTS nh_safety_contacts_owner ON nh_safety_contacts(owner)`
  ])await db.query(q);
}
export default async function healthSafety({db,path,method,url,user,send,body}){
 if(!path.startsWith('/api/health/safety'))return false;
 const owner=user.id;
 if(path==='/api/health/safety'&&method==='GET'){
   const sessions=(await db.query('SELECT id,started_at,expires_at,stopped_at,sos_at,checkin_at FROM nh_safety_sessions WHERE owner=? ORDER BY started_at DESC LIMIT 20',[owner])).rows;
   const contacts=(await db.query('SELECT id,name,contact FROM nh_safety_contacts WHERE owner=? ORDER BY created DESC LIMIT 10',[owner])).rows;
   return send({sessions:sessions.map(s=>({...s,active:!safetyExpired(s)})),contacts,deliveryEnabled:false,notice:'No automatic SMS, emergency call, or external dispatch is configured.'});
 }
 if(path==='/api/health/safety/contacts'&&method==='POST'){
   const b=await body();assert(typeof b.name==='string'&&b.name.trim().length>0&&b.name.length<=80,'Invalid contact name',400);
   assert(typeof b.contact==='string'&&b.contact.trim().length>=5&&b.contact.length<=120,'Invalid contact details',400);
   const count=(await db.query('SELECT COUNT(*) AS n FROM nh_safety_contacts WHERE owner=?',[owner])).rows[0];assert(Number(count.n)<10,'Maximum ten safety contacts',409);
   const id=randomUUID();await db.query('INSERT INTO nh_safety_contacts(id,owner,name,contact,created) VALUES(?,?,?,?,?)',[id,owner,b.name.trim(),b.contact.trim(),iso()]);return send({ok:true,id},201);
 }
 const contact=path.match(/^\/api\/health\/safety\/contacts\/([a-f0-9-]+)$/);
 if(contact&&method==='DELETE'){const r=await db.query('DELETE FROM nh_safety_contacts WHERE id=? AND owner=?',[contact[1],owner]);assert(r.count,'Contact not found',404);return send({ok:true});}
 if(path==='/api/health/safety/sessions'&&method==='POST'){
   const b=await body();const minutes=safetyDuration(b.minutes);
   const existing=(await db.query('SELECT id,expires_at,stopped_at FROM nh_safety_sessions WHERE owner=? ORDER BY started_at DESC LIMIT 1',[owner])).rows[0];
   assert(safetyExpired(existing),'Stop the active safety session first',409);
   const start=Date.now(),id=randomUUID();await db.query('INSERT INTO nh_safety_sessions(id,owner,started_at,expires_at,created) VALUES(?,?,?,?,?)',[id,owner,new Date(start).toISOString(),new Date(start+minutes*60000).toISOString(),iso()]);return send({ok:true,id,expires_at:new Date(start+minutes*60000).toISOString()},201);
 }
 const session=path.match(/^\/api\/health\/safety\/sessions\/([a-f0-9-]+)\/(stop|checkin|sos)$/);
 if(session&&method==='POST'){
   const r=(await db.query('SELECT * FROM nh_safety_sessions WHERE id=? AND owner=?',[session[1],owner])).rows[0];assert(r,'Safety session not found',404);
   const action=session[2];if(action==='stop'){assert(!r.stopped_at,'Already stopped',409);await db.query('UPDATE nh_safety_sessions SET stopped_at=? WHERE id=? AND owner=?',[iso(),session[1],owner]);return send({ok:true,active:false});}
   assert(!safetyExpired(r),'Safety session has expired',409);
   if(action==='sos'){await db.query('UPDATE nh_safety_sessions SET sos_at=? WHERE id=? AND owner=?',[iso(),session[1],owner]);return send({ok:true,delivered:false,warning:'SOS saved in app only. Call local emergency services directly.'});}
   await db.query('UPDATE nh_safety_sessions SET checkin_at=? WHERE id=? AND owner=?',[iso(),session[1],owner]);return send({ok:true});
 }
 return false;
}
