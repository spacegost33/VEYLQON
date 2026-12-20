import {randomUUID} from 'node:crypto';
import {assert} from '../../core/util.js';
const dateOK=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const timeOK=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export function validateCalendarEvent(x){
 assert(x&&typeof x==='object','Invalid calendar entry',400);
 assert(typeof x.title==='string'&&x.title.trim().length>0&&x.title.length<=120,'Title must be 1–120 characters',400);
 assert(dateOK(x.date),'Invalid date',400);assert(timeOK(x.start)&&timeOK(x.end)&&x.end>x.start,'End time must be after start time',400);
 assert(['Run','Walk','Cycle','Hike','Swim','Strength','Recovery','Other'].includes(x.sport),'Invalid activity type',400);
 assert(['None','Weekly'].includes(x.repeat||'None'),'Invalid recurrence',400);
 return {title:x.title.trim(),date:x.date,start:x.start,end:x.end,sport:x.sport,repeat:x.repeat||'None',notes:typeof x.notes==='string'?x.notes.slice(0,500):''};
}
export function overlaps(a,b){return a.date===b.date&&a.start<b.end&&b.start<a.end;}
export async function healthCalendarSchema(db){
 await db.query(`CREATE TABLE IF NOT EXISTS nh_calendar_events(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,title TEXT NOT NULL,date TEXT NOT NULL,start TEXT NOT NULL,"end" TEXT NOT NULL,sport TEXT NOT NULL,repeat TEXT NOT NULL DEFAULT 'None',notes TEXT NOT NULL DEFAULT '',created TEXT NOT NULL,updated TEXT NOT NULL)`);
 await db.query('CREATE TABLE IF NOT EXISTS nh_event_options(event_id TEXT PRIMARY KEY REFERENCES nh_calendar_events(id) ON DELETE CASCADE,target REAL,reminder INTEGER)');
 await db.query('CREATE INDEX IF NOT EXISTS nh_calendar_owner_date ON nh_calendar_events(owner,date)');
}
export default async function healthCalendar({db,path,method,url,user,send,body}){
 if(!path.startsWith('/api/health/calendar'))return false;
 const owner=user.id;
 if(path==='/api/health/calendar'&&method==='GET'){
  const month=url.searchParams.get('month');assert(typeof month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month),'Invalid month',400);
  const r=await db.query('SELECT id,title,date,start,"end",sport,repeat,notes FROM nh_calendar_events WHERE owner=? AND date>=? AND date<? ORDER BY date,start LIMIT 500',[owner,month+'-01',nextMonth(month)]);
  // Weekly recurrence is materialized only in this response, never copied into the database.
  const prior=(await db.query("SELECT id,title,date,start,\"end\",sport,repeat,notes FROM nh_calendar_events WHERE owner=? AND repeat='Weekly' AND date<? ORDER BY date DESC LIMIT 200",[owner,month+'-01'])).rows;
  const opts=(await db.query('SELECT o.* FROM nh_event_options o JOIN nh_calendar_events e ON e.id=o.event_id WHERE e.owner=?',[owner])).rows;
  const byId=new Map(opts.map(o=>[o.event_id,o]));for(const x of [...r.rows,...prior])Object.assign(x,byId.get(x.id));
  const items=[...r.rows];for(const p of [...prior,...r.rows.filter(x=>x.repeat==='Weekly')]){let d=new Date(p.date+'T12:00:00Z');const stop=nextMonth(month)+'-01';for(let i=0;i<260;i++){d.setUTCDate(d.getUTCDate()+7);const ds=d.toISOString().slice(0,10);if(ds>=stop)break;if(ds>=month+'-01')items.push({...p,original:p.date,date:ds,occurrence:true});}}
  items.sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));return send({items});
 }
 if(path==='/api/health/calendar'&&method==='POST'){
  const input=await body();const p=validateCalendarEvent(input);const existing=(await db.query('SELECT id,date,start,"end",repeat FROM nh_calendar_events WHERE owner=? AND date=?',[owner,p.date])).rows;
  const conflicts=existing.filter(x=>x.id!==input.id&&overlaps(x,p)).length;
  assert(!conflicts||input.confirmConflict===true,'Time conflict: confirm before saving',409);
  const target=Number(input.target||0),reminder=Number(input.reminder||0);
  assert(Number.isFinite(target)&&target>=0&&target<=1000&&[0,5,15,30,60].includes(reminder),'Check distance and reminder',400);
  const options=id=>db.query('INSERT INTO nh_event_options VALUES(?,?,?) ON CONFLICT(event_id) DO UPDATE SET target=excluded.target,reminder=excluded.reminder',[id,target,reminder]);
  if(input.id){
    const r=await db.query('UPDATE nh_calendar_events SET title=?,date=?,start=?,"end"=?,sport=?,repeat=?,notes=?,updated=? WHERE id=? AND owner=?',[p.title,p.date,p.start,p.end,p.sport,p.repeat,p.notes,new Date().toISOString(),input.id,owner]);
    assert(r.count,'Event not found',404);await options(input.id);return send({ok:true,id:input.id})
  }
  const id=randomUUID(),stamp=new Date().toISOString();await db.query('INSERT INTO nh_calendar_events(id,owner,title,date,start,"end",sport,repeat,notes,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[id,owner,p.title,p.date,p.start,p.end,p.sport,p.repeat,p.notes,stamp,stamp]);await options(id);return send({ok:true,id,conflicts},201);
 }
 const m=path.match(/^\/api\/health\/calendar\/([a-f0-9-]+)$/);
 if(m&&method==='DELETE'){const r=await db.query('DELETE FROM nh_calendar_events WHERE id=? AND owner=?',[m[1],owner]);assert(r.count>0,'Calendar entry not found',404);return send({ok:true});}
 return false;
}
function nextMonth(m){const [y,mm]=m.split('-').map(Number);return `${y+(mm===12?1:0)}-${String(mm===12?1:mm+1).padStart(2,'0')}`;}
