import {randomUUID} from 'node:crypto';
import {assert} from '../../core/util.js';
import {isFitvynAdminPermission,recordFitvynAdminAudit} from './fitvyn-membership.js';
import {haversine} from '../../../apps/health-mobile/src/domain.js';
import {routePoints,routeStats} from '../../../apps/health-mobile/src/activity-model.js';
const now=()=>new Date().toISOString();
export async function globalSchema(db){
 await db.query(`CREATE TABLE IF NOT EXISTS nh_global_events(id TEXT PRIMARY KEY,title TEXT NOT NULL,details TEXT NOT NULL,sport TEXT NOT NULL,kind TEXT NOT NULL,goal REAL NOT NULL,starts TEXT NOT NULL,ends TEXT NOT NULL,created TEXT NOT NULL)`);
 await db.query(`CREATE TABLE IF NOT EXISTS nh_global_members(event TEXT NOT NULL REFERENCES nh_global_events(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,joined TEXT NOT NULL,PRIMARY KEY(event,owner))`);
 await db.query(`CREATE TABLE IF NOT EXISTS nh_global_scores(event TEXT NOT NULL,owner TEXT NOT NULL,km REAL NOT NULL,record_count INTEGER NOT NULL,record_updated TEXT NOT NULL,refreshed TEXT NOT NULL,PRIMARY KEY(event,owner),FOREIGN KEY(event,owner) REFERENCES nh_global_members(event,owner) ON DELETE CASCADE)`);
}
export function verifiedProgress(records,event,joined){
 const intervals=[];let km=0;
 const start=Math.max(Date.parse(event.starts),Date.parse(joined)),end=Math.min(Date.parse(event.ends),Date.now(),event.publication_status==='archived'?Date.parse(event.publication_updated):Infinity);
 const caps={Run:30,Walk:12,Cycle:100,Hike:15};
 for(const r of records){let a;try{a=JSON.parse(r.data)}catch{continue}if(a.source!=='GPS'||a.type!==event.sport||!caps[a.type])continue;
 const p=routePoints(a.route);if(p.length<2||p.some((v,i)=>i&&v.time<=p[i-1].time))continue;
 const s=p[0].time,e=p.at(-1).time;if(s<start||e>end||e<=s||intervals.some(([x,y])=>s<y&&e>x))continue;
 if(p.some((v,i)=>i&&!v.segment&&(v.time-p[i-1].time>60000||haversine(p[i-1],v)*3600000/(v.time-p[i-1].time)>caps[a.type])))continue;
 const stats=routeStats(p);if(stats.distance<=0||stats.distance>1000||stats.maxSpeed>caps[a.type]||stats.seconds<60)continue;
 intervals.push([s,e]);km+=stats.distance;
 }return Math.round(km*100)/100;
}
export default async function globalEvents({db,path,method,user,req,body,send}){
 if(!path.startsWith('/api/health/global'))return false;
 const uid=user.id,admin=await isFitvynAdminPermission(db,user,req,'challenges');
 if(path==='/api/health/global'&&method==='POST'){
  assert(admin,'Fitvyn administrator MFA required',403);const d=await body();const title=String(d.title||'').trim(),details=String(d.details||'').trim();
  assert(title.length>0&&title.length<=100&&details.length<=2000,'Invalid title or details');assert(['Run','Walk','Cycle','Hike'].includes(d.sport)&&['Challenge','Event'].includes(d.kind),'Invalid sport or kind');
  const goal=d.kind==='Challenge'?Number(d.goal):0,s=Date.parse(d.starts),e=Date.parse(d.ends);assert(Number.isFinite(s)&&Number.isFinite(e)&&e>s&&e>Date.now()&&e-s<=366*86400000,'Invalid dates');assert(Number.isFinite(goal)&&goal>=0&&goal<=10000&&(d.kind==='Event'||goal>0),'Invalid goal');
  const id=randomUUID();await db.transaction(async tx=>{await tx.query('SELECT singleton FROM fv_plan WHERE singleton=1'+(tx.dialect==='postgres'?' FOR UPDATE':''));assert(await isFitvynAdminPermission(tx,user,req,'challenges'),'Fitvyn administrator MFA required',403);await tx.query('INSERT INTO nh_global_events VALUES(?,?,?,?,?,?,?,?,?)',[id,title,details,d.sport,d.kind,goal,new Date(s).toISOString(),new Date(e).toISOString(),now()]);await recordFitvynAdminAudit(tx,uid,'global_event_created',{eventId:id});});return send({id},201);
 }
 if(path==='/api/health/global'&&method==='GET'){
  const items=(await db.query(`SELECT e.*,COALESCE(p.status,'published') AS publication_status,m.joined,(SELECT COUNT(*) FROM nh_global_members WHERE event=e.id) AS entrants FROM nh_global_events e LEFT JOIN nh_global_members m ON m.event=e.id AND m.owner=? LEFT JOIN fv_challenge_publication p ON p.event=e.id WHERE COALESCE(p.status,'published')='published' OR (p.status='archived' AND m.owner IS NOT NULL) ORDER BY e.starts DESC LIMIT 100`,[uid])).rows;
  return send({items,admin});
 }
 const match=path.match(/^\/api\/health\/global\/([a-f0-9-]+)(\/join)?$/);if(!match)return false;
 const id=match[1],event=(await db.query("SELECT e.*,COALESCE(p.status,'published') AS publication_status,p.updated AS publication_updated FROM nh_global_events e LEFT JOIN fv_challenge_publication p ON p.event=e.id WHERE e.id=? AND (COALESCE(p.status,'published')='published' OR (p.status='archived' AND EXISTS(SELECT 1 FROM nh_global_members m WHERE m.event=e.id AND m.owner=?)))",[id,uid])).rows[0];assert(event,'Event not found',404);
 if(match[2]&&['POST','DELETE'].includes(method)){
  await db.transaction(async tx=>{
    const current=(await tx.query('SELECT id,ends FROM nh_global_events WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[id])).rows[0];assert(current,'Event not found',404);
    const publication=(await tx.query('SELECT status FROM fv_challenge_publication WHERE event=?',[id])).rows[0]?.status||'published';
    if(method==='POST'){assert(publication==='published'&&Date.parse(current.ends)>Date.now(),'Event is not open',409);await tx.query('INSERT INTO nh_global_members VALUES(?,?,?) ON CONFLICT DO NOTHING',[id,uid,now()]);}
    else await tx.query('DELETE FROM nh_global_members WHERE event=? AND owner=?',[id,uid]);
  });return send({ok:true});
 }
 if(!match[2]&&method==='GET'){
  const own=(await db.query('SELECT joined FROM nh_global_members WHERE event=? AND owner=?',[id,uid])).rows[0];
  let km=0,progressLimited=false;
  if(own&&event.kind==='Challenge'){
   // Limit per-request work. Other athletes' raw routes are never fetched for the board.
   // Score snapshots are suppressed when records change, until that athlete refreshes.
   const fingerprint=async()=> (await db.query("SELECT COUNT(*) AS n,COALESCE(MAX(updated),'') AS stamp FROM nx2_records WHERE owner=? AND kind='nh.activities' AND deleted=0",[uid])).rows[0];
   const before=await fingerprint();
   const cache=(await db.query('SELECT * FROM nh_global_scores WHERE event=? AND owner=?',[id,uid])).rows[0];
   if(event.publication_status!=='archived'&&cache&&Number(cache.record_count)===Number(before.n)&&cache.record_updated===before.stamp)km=Number(cache.km);
   else{
    const afterJoin=own.joined>event.starts?own.joined:event.starts;
    const candidates=(await db.query("SELECT id,LENGTH(data) AS bytes FROM nx2_records WHERE owner=? AND kind='nh.activities' AND deleted=0 AND created>=? ORDER BY created,id LIMIT 5001",[uid,afterJoin])).rows;
    // Prevent large GPS records from exhausting a request. Incomplete results are never ranked.
    if(candidates.length>5000||candidates.reduce((n,r)=>n+Number(r.bytes),0)>24*1024*1024){progressLimited=true;}
    else{
     const records=[];for(let i=0;i<candidates.length;i+=30){const ids=candidates.slice(i,i+30).map(r=>r.id);records.push(...(await db.query("SELECT data FROM nx2_records WHERE owner=? AND kind='nh.activities' AND deleted=0 AND id IN ("+ids.map(()=>'?').join(',')+") ORDER BY created,id",[uid,...ids])).rows)}
     km=verifiedProgress(records,event,own.joined);const after=await fingerprint();
     if(Number(before.n)!==Number(after.n)||before.stamp!==after.stamp)progressLimited=true;
     else if(event.publication_status!=='archived')await db.query('INSERT INTO nh_global_scores VALUES(?,?,?,?,?,?) ON CONFLICT(event,owner) DO UPDATE SET km=excluded.km,record_count=excluded.record_count,record_updated=excluded.record_updated,refreshed=excluded.refreshed',[id,uid,km,Number(after.n),after.stamp,now()]);
    }
   }
  }
  const scores=event.kind==='Challenge'&&event.publication_status!=='archived'?(await db.query(`SELECT u.name,s.km,s.owner,s.refreshed FROM nh_global_scores s JOIN nx2_users u ON u.id=s.owner LEFT JOIN nh_athlete_profiles p ON p.owner=s.owner WHERE s.event=? AND (s.owner=? OR p.visibility='Public') AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=? AND b.blocked=s.owner) OR (b.owner=s.owner AND b.blocked=?)) AND s.record_count=(SELECT COUNT(*) FROM nx2_records r WHERE r.owner=s.owner AND r.kind='nh.activities' AND r.deleted=0) AND s.record_updated=(SELECT COALESCE(MAX(updated),'') FROM nx2_records r WHERE r.owner=s.owner AND r.kind='nh.activities' AND r.deleted=0) ORDER BY s.km DESC,s.refreshed ASC LIMIT 50`,[id,uid,uid,uid])).rows.map(r=>({name:r.name,km:Number(r.km),me:r.owner===uid,refreshed:r.refreshed})):[];
  return send({event,joined:!!own,km,earned:!!own&&!progressLimited&&event.kind==='Challenge'&&km>=event.goal,scores,progressLimited,leaderboardLimited:true});
 }return false;
}
