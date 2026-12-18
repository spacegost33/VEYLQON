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
   return {id,created};
  });return send({...result,founding_deadline:clubDeadline(result.created)},201);
 }
 const match=path.match(/^\/api\/health\/clubs\/([a-f0-9-]+)(?:\/(request|requests|members|leave|events))?(?:\/([a-f0-9-]+))?$/);
 if(!match)return false;
 const [,id,action,subject]=match,club=await clubById(db,id);
 assert(club,'Club not found',404);
 const role=(await membership(db,id,uid))?.role;
 if(!action&&method==='GET'){
  assert(club.visibility==='Public'||role,'This club is private',403);
  return send(await clubView(db,club,uid));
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
  const eventId=randomUUID();await db.query('INSERT INTO nh_club_events(id,club,owner,title,details,starts,created) VALUES(?,?,?,?,?,?,?)',[eventId,id,uid,title,details,new Date(starts).toISOString(),iso()]);
  return send({id:eventId},201);
 }
 return false;
}
