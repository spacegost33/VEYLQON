import {validPhoto} from './social.js';
import {randomUUID} from 'node:crypto';
import {assert} from '../../core/util.js';
const DAY=86400000;
export const CLUB_LIMIT=3, MIN_FOUNDING_MEMBERS=15, FOUNDING_DAYS=14;
const iso=()=>new Date().toISOString();
export function clubDeadline(created){return new Date(Date.parse(created)+FOUNDING_DAYS*DAY).toISOString();}
export function foundingState(created,count,now=Date.now()){
 const deadline=Date.parse(created)+FOUNDING_DAYS*DAY;
 return {qualified:count>=MIN_FOUNDING_MEMBERS,expired:count<MIN_FOUNDING_MEMBERS&&now>=deadline,deadline:new Date(deadline).toISOString(),needed:Math.max(0,MIN_FOUNDING_MEMBERS-count)};
}
export async function healthClubsSchema(db){for(const sql of [
 `CREATE TABLE IF NOT EXISTS nh_clubs(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,name TEXT NOT NULL,description TEXT NOT NULL,visibility TEXT NOT NULL,created TEXT NOT NULL,deleted INTEGER NOT NULL DEFAULT 0,qualified INTEGER NOT NULL DEFAULT 0)`,
 `CREATE TABLE IF NOT EXISTS nh_club_members(club TEXT NOT NULL REFERENCES nh_clubs(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,role TEXT NOT NULL,joined TEXT NOT NULL,PRIMARY KEY(club,owner))`,
 `CREATE TABLE IF NOT EXISTS nh_club_requests(club TEXT NOT NULL REFERENCES nh_clubs(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,created TEXT NOT NULL,PRIMARY KEY(club,owner))`,
 `CREATE TABLE IF NOT EXISTS nh_club_events(id TEXT PRIMARY KEY,club TEXT NOT NULL REFERENCES nh_clubs(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,title TEXT NOT NULL,details TEXT NOT NULL,starts TEXT NOT NULL,created TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS nh_art(club TEXT PRIMARY KEY REFERENCES nh_clubs(id) ON DELETE CASCADE,logo TEXT,cover TEXT)`,
 `CREATE TABLE IF NOT EXISTS nh_board(id TEXT PRIMARY KEY,club TEXT REFERENCES nh_clubs(id) ON DELETE CASCADE,owner TEXT REFERENCES nx2_users(id) ON DELETE CASCADE,channel TEXT,content TEXT,created TEXT)`,
 `CREATE TABLE IF NOT EXISTS nh_targets(event TEXT PRIMARY KEY REFERENCES nh_club_events(id) ON DELETE CASCADE,goal REAL,ends TEXT)`,
 `CREATE TABLE IF NOT EXISTS nh_entries(event TEXT REFERENCES nh_club_events(id) ON DELETE CASCADE,owner TEXT REFERENCES nx2_users(id) ON DELETE CASCADE,PRIMARY KEY(event,owner))`,
 `CREATE INDEX IF NOT EXISTS nh_club_members_owner ON nh_club_members(owner)`,
 `CREATE INDEX IF NOT EXISTS nh_club_events_club ON nh_club_events(club,starts)`])await db.query(sql);}
// Cleanup is deliberately executed at every club API request, including reads. A scheduled
// worker should also invoke this function to guarantee expiry without incoming traffic.
export async function expireUnqualifiedClubs(db,now=Date.now()){
 const cutoff=new Date(now-FOUNDING_DAYS*DAY).toISOString();
 const result=await db.query(`UPDATE nh_clubs SET deleted=1 WHERE deleted=0 AND qualified=0 AND created<=? AND (SELECT COUNT(*) FROM nh_club_members m WHERE m.club=nh_clubs.id)<?`,[cutoff,MIN_FOUNDING_MEMBERS]);
 return result.count;
}
async function clubById(db,id){return (await db.query('SELECT * FROM nh_clubs WHERE id=? AND deleted=0',[id])).rows[0];}
async function membership(db,id,uid){return (await db.query('SELECT role FROM nh_club_members WHERE club=? AND owner=?',[id,uid])).rows[0];}
async function clubView(db,club,uid){
 const count=Number((await db.query('SELECT COUNT(*) AS n FROM nh_club_members WHERE club=?',[club.id])).rows[0].n);
 const state=foundingState(club.created,count);
 return {...club,member_count:count,founding_deadline:state.deadline,founding_needed:state.needed,qualified:!!club.qualified||state.qualified,joined:!!(await membership(db,club.id,uid)),pending:!!(await db.query('SELECT 1 FROM nh_club_requests WHERE club=? AND owner=?',[club.id,uid])).rows.length};
}
export default async function healthClubs({db,path,method,url,user,send,body}){
 if(!path.startsWith('/api/health/clubs'))return false;
 const uid=user.id;
 await expireUnqualifiedClubs(db);
 if(path==='/api/health/clubs/community'&&method==='GET'){
  const items=(await db.query(`SELECT e.*,c.name, (SELECT COUNT(*) FROM nh_entries t WHERE t.event=e.id) AS entrants,
   (SELECT COUNT(*) FROM nh_entries t WHERE t.event=e.id AND t.owner=?) AS registered
   FROM nh_club_events e JOIN nh_clubs c ON e.club=c.id WHERE c.deleted=0 AND (c.visibility='Public' OR EXISTS(SELECT 1 FROM nh_club_members m WHERE m.club=c.id AND m.owner=?)) ORDER BY e.starts DESC`,[uid,uid])).rows;
  for(const e of items){
   e.registered=!!Number(e.registered);
   const meta=(await db.query('SELECT * FROM nh_targets WHERE event=?',[e.id])).rows[0];
   if(meta){
    Object.assign(e,meta);
    e.scores=await distances(db,uid,'nh_entries','event',e.id,e.starts,meta.ends);
   }
  }
  return send({items});
 }

 if(path==='/api/health/clubs'&&method==='GET'){
  const scope=url.searchParams.get('scope')==='mine'?'mine':'discover';
  const rows=(await db.query(scope==='mine'?`SELECT c.* FROM nh_clubs c JOIN nh_club_members m ON m.club=c.id WHERE m.owner=? AND c.deleted=0 ORDER BY c.created DESC LIMIT 100`:`SELECT * FROM nh_clubs WHERE deleted=0 AND visibility='Public' ORDER BY created DESC LIMIT 100`,scope==='mine'?[uid]:[])).rows;
  return send({items:await Promise.all(rows.map(c=>clubView(db,c,uid))),limit:CLUB_LIMIT});
 }
 if(path==='/api/health/clubs'&&method==='POST'){
  const data=await body(),name=String(data.name||'').trim(),description=String(data.description||'').trim(),visibility=data.visibility||'Public';
  assert(name.length>=3&&name.length<=70,'Club name must be 3–70 characters',400);
  assert(description.length<=1000,'Description is too long',400);
  assert(['Public','Private'].includes(visibility),'Invalid club visibility',400);
  const result=await db.transaction(async tx=>{
   const n=Number((await tx.query(`SELECT COUNT(*) AS n FROM nh_club_members m JOIN nh_clubs c ON c.id=m.club WHERE m.owner=? AND c.deleted=0`,[uid])).rows[0].n);
   assert(n<CLUB_LIMIT,'You can belong to at most three clubs',409);
   const id=randomUUID(),created=iso();
   await tx.query('INSERT INTO nh_clubs(id,owner,name,description,visibility,created) VALUES(?,?,?,?,?,?)',[id,uid,name,description,visibility,created]);
   await tx.query('INSERT INTO nh_club_members(club,owner,role,joined) VALUES(?,?,?,?)',[id,uid,'Owner',created]);
   await saveArt(tx,id,data);return {id,created};
  });return send({...result,founding_deadline:clubDeadline(result.created)},201);
 }
 const match=path.match(/^\/api\/health\/clubs\/([a-f0-9-]+)(?:\/(workspace|register|request|requests|members|leave|events))?(?:\/([a-f0-9-]+))?$/);
 if(!match)return false;
 const [,id,action,subject]=match,club=await clubById(db,id);
 assert(club,'Club not found',404);
 const role=(await membership(db,id,uid))?.role;
 const admin=['Owner','Admin'].includes(role);
 if(!action&&method==='PATCH'){
  assert(admin,'Admin permission required',403);
  const d=await body(),name=String(d.name||'').trim(),description=String(d.description||'');
  assert(name.length>=3&&name.length<=70&&description.length<=1000&&['Public','Private'].includes(d.visibility),'Check club details');
  await db.transaction(async tx=>{
   await tx.query('UPDATE nh_clubs SET name=?,description=?,visibility=? WHERE id=?',[name,description,d.visibility,id]);
   await saveArt(tx,id,d);
  });return send({ok:true});
 }
 if(action==='workspace'){
  assert(role,'Join this club first',403);
  if(method==='POST'){
   const d=await body(),text=String(d.text||'').trim();
   assert(['Posts','Chat'].includes(d.channel)&&text&&text.length<=2000,'Enter 1–2000 characters');
   await db.query('INSERT INTO nh_board(id,club,owner,channel,content,created) VALUES(?,?,?,?,?,?)',[randomUUID(),id,uid,d.channel,text,iso()]);
   return send({ok:true});
  }
  if(method==='GET'){
   const items=(await db.query(`SELECT b.*,u.name FROM nh_board b JOIN nx2_users u ON b.owner=u.id WHERE b.club=? AND NOT EXISTS(SELECT 1 FROM nx2_blocks x WHERE (x.owner=? AND x.blocked=b.owner) OR (x.blocked=? AND x.owner=b.owner)) ORDER BY b.created DESC LIMIT 200`,[id,uid,uid])).rows;
   if(url.searchParams.get('messages')==='1')return send({items});
   return send({items,admin,role,scores:await distances(db,uid,'nh_club_members','club',id,'0000','9999')});
  }
 }
 if(action==='register'&&subject){
  assert(role||club.visibility==='Public','Members only',403);
  const e=(await db.query('SELECT e.starts,t.ends FROM nh_club_events e LEFT JOIN nh_targets t ON t.event=e.id WHERE e.id=? AND e.club=?',[subject,id])).rows[0];
  assert(e,'Event not found',404);
  if(method==='POST'){
   assert(Date.parse(e.ends||e.starts)>Date.now(),'Registration closed');
   await db.query('INSERT INTO nh_entries(event,owner) VALUES(?,?) ON CONFLICT DO NOTHING',[subject,uid]);
  }else if(method==='DELETE')await db.query('DELETE FROM nh_entries WHERE event=? AND owner=?',[subject,uid]);
  else return false;
  return send({ok:true});
 }
 if(action==='members'&&subject&&method==='PATCH'){
  assert(role==='Owner'&&subject!==uid,'Only the club owner can change roles',403);
  const d=await body();assert(['Admin','Member'].includes(d.role),'Invalid role');
  await db.query('UPDATE nh_club_members SET role=? WHERE club=? AND owner=?',[d.role,id,subject]);
  return send({ok:true});
 }
 if(!action&&method==='GET'){
  assert(club.visibility==='Public'||role,'This club is private',403);
  return send({...await clubView(db,club,uid),...(await db.query('SELECT logo,cover FROM nh_art WHERE club=?',[id])).rows[0]});
 }
 if(!action&&method==='DELETE'){
  assert(club.owner===uid,'Only the owner can delete the club',403);
  await db.query('UPDATE nh_clubs SET deleted=1 WHERE id=?',[id]);return send({ok:true,workouts_preserved:true});
 }
 if(action==='request'&&method==='POST'){
  assert(!role,'Already a member',409);
  await db.query('INSERT INTO nh_club_requests(club,owner,created) VALUES(?,?,?) ON CONFLICT DO NOTHING',[id,uid,iso()]);return send({ok:true,status:'Pending'});
 }
 if(action==='requests'&&method==='GET'){
  assert(['Owner','Admin'].includes(role),'Admin permission required',403);
  return send({items:(await db.query('SELECT r.owner,u.name,r.created FROM nh_club_requests r JOIN nx2_users u ON u.id=r.owner WHERE r.club=? ORDER BY r.created',[id])).rows});
 }
 if(action==='requests'&&subject&&method==='POST'){
  assert(['Owner','Admin'].includes(role),'Admin permission required',403);
  await db.transaction(async tx=>{
   assert((await tx.query('SELECT 1 FROM nh_club_requests WHERE club=? AND owner=?',[id,subject])).rows.length,'Request not found',404);
   const n=Number((await tx.query(`SELECT COUNT(*) AS n FROM nh_club_members m JOIN nh_clubs c ON c.id=m.club WHERE m.owner=? AND c.deleted=0`,[subject])).rows[0].n);
   assert(n<CLUB_LIMIT,'Applicant already belongs to three clubs',409);
   await tx.query('INSERT INTO nh_club_members(club,owner,role,joined) VALUES(?,?,?,?)',[id,subject,'Member',iso()]);
   await tx.query('DELETE FROM nh_club_requests WHERE club=? AND owner=?',[id,subject]);
   const members=Number((await tx.query('SELECT COUNT(*) AS n FROM nh_club_members WHERE club=?',[id])).rows[0].n);
   if(members>=MIN_FOUNDING_MEMBERS)await tx.query('UPDATE nh_clubs SET qualified=1 WHERE id=?',[id]);
  });return send({ok:true});
 }
 if(action==='requests'&&subject&&method==='DELETE'){
  assert(['Owner','Admin'].includes(role)||uid===subject,'Permission denied',403);
  await db.query('DELETE FROM nh_club_requests WHERE club=? AND owner=?',[id,subject]);return send({ok:true});
 }
 if(action==='leave'&&method==='POST'){
  assert(role,'Not a member',409);assert(role!=='Owner','Owner must delete the club instead',409);
  await db.query('DELETE FROM nh_club_members WHERE club=? AND owner=?',[id,uid]);return send({ok:true});
 }
 if(action==='members'&&method==='GET'){
  assert(club.visibility==='Public'||role,'This club is private',403);
  return send({items:(await db.query('SELECT m.owner,u.name,m.role,m.joined FROM nh_club_members m JOIN nx2_users u ON u.id=m.owner WHERE m.club=? ORDER BY m.joined LIMIT 200',[id])).rows});
 }
 if(action==='events'&&method==='GET'){
  assert(club.visibility==='Public'||role,'This club is private',403);
  return send({items:(await db.query('SELECT id,title,details,starts,created FROM nh_club_events WHERE club=? ORDER BY starts LIMIT 100',[id])).rows});
 }
 if(action==='events'&&method==='POST'){
  assert(['Owner','Admin'].includes(role),'Admin permission required',403);
  const data=await body(),title=String(data.title||'').trim(),details=String(data.details||'').trim(),starts=String(data.starts||'');
  assert(title.length>=3&&title.length<=100,'Event title must be 3–100 characters',400);
  assert(details.length<=2000,'Event details too long',400);
  assert(Number.isFinite(Date.parse(starts))&&Date.parse(starts)>Date.now(),'Event must have a future start time',400);
  if(data.goal!=null)assert(Number(data.goal)>0&&Number(data.goal)<=10000&&Date.parse(data.ends)>Date.parse(starts),'Check distance and end time');
  const eventId=randomUUID();await db.transaction(async tx=>{await tx.query('INSERT INTO nh_club_events(id,club,owner,title,details,starts,created) VALUES(?,?,?,?,?,?,?)',[eventId,id,uid,title,details,new Date(starts).toISOString(),iso()]);
  if(data.goal!=null)await tx.query('INSERT INTO nh_targets(event,goal,ends) VALUES(?,?,?)',[eventId,Number(data.goal),new Date(data.ends).toISOString()]);
  });return send({id:eventId},201);
 }
 return false;
}

async function saveArt(tx,id,d){
 await tx.query('INSERT INTO nh_art(club,logo,cover) VALUES(?,?,?) ON CONFLICT(club) DO UPDATE SET logo=excluded.logo,cover=excluded.cover',[id,validPhoto(d.logo),validPhoto(d.cover)]);
}
async function distances(db,uid,table,key,id,start,end){
 const rows=(await db.query(`SELECT m.owner,u.name,r.data FROM ${table} m JOIN nx2_users u ON u.id=m.owner LEFT JOIN nx2_records r ON r.owner=m.owner AND r.kind='nh.activities' AND r.deleted=0 AND (r.owner=? OR EXISTS(SELECT 1 FROM nh_social_posts p WHERE p.activity_id=r.id AND p.owner=r.owner AND p.visibility='Public' AND p.deleted=0 AND NOT EXISTS(SELECT 1 FROM fv_public_moderation fm WHERE fm.kind='post' AND fm.target=p.id AND fm.hidden=1) AND COALESCE((SELECT visibility FROM nh_athlete_profiles WHERE owner=r.owner),'Public')='Public')) WHERE m.${key}=? AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=m.owner AND b.blocked=?) OR (b.blocked=m.owner AND b.owner=?))`,[uid,id,uid,uid])).rows;
 const scores=new Map();
 for(const r of rows){
  if(!scores.has(r.owner))scores.set(r.owner,{name:r.name,me:r.owner===uid,km:0});
  const a=JSON.parse(r.data||'{}');
  if(inWindow(a,start,end))scores.get(r.owner).km+=Number(a.distance)||0;
 }
 return [...scores.values()].sort((a,b)=>b.km-a.km);
}

function inWindow(a,start,end){
 if(start==='0000')return true;
 let first;
 try{first=(typeof a.route==='string'?JSON.parse(a.route):a.route)?.[0]?.time}catch{}
 if(Number.isFinite(first))return first>=Date.parse(start)&&first<=Date.parse(end);
 return a.date>=start.slice(0,10)&&a.date<=end.slice(0,10);
}
