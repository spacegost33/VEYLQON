import {assert,now,text,uuid} from '../../core/util.js';
export const fitvynManagementSchema=[
 "CREATE TABLE IF NOT EXISTS fv_admin_roles(owner TEXT PRIMARY KEY REFERENCES fv_admin_members(owner) ON DELETE CASCADE,role TEXT NOT NULL CHECK(role IN ('operator','reviewer','viewer')),enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),updated TEXT NOT NULL)",
 "CREATE TABLE IF NOT EXISTS fv_catalogue(id TEXT PRIMARY KEY,title TEXT NOT NULL,description TEXT NOT NULL,sport TEXT NOT NULL,goal TEXT NOT NULL,weeks INTEGER NOT NULL,data TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('draft','published','archived')),created TEXT NOT NULL,updated TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)",
 "CREATE TABLE IF NOT EXISTS fv_challenge_publication(event TEXT PRIMARY KEY,status TEXT NOT NULL CHECK(status IN ('draft','published','archived')),updated TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)",
 "CREATE TABLE IF NOT EXISTS fv_public_moderation(kind TEXT NOT NULL CHECK(kind IN ('post','comment')),target TEXT NOT NULL,hidden INTEGER NOT NULL CHECK(hidden IN (0,1)),reason TEXT NOT NULL,updated TEXT NOT NULL,PRIMARY KEY(kind,target))",
 "CREATE INDEX IF NOT EXISTS fv_catalogue_status ON fv_catalogue(status,updated)",
 "CREATE INDEX IF NOT EXISTS fv_challenge_publication_status ON fv_challenge_publication(status,updated)"
];
export const fitvynRolePermissions={
 owner:['overview','billing','training','challenges','moderation','diagnostics','audit','admins'],
 operator:['overview','billing','training','challenges','moderation','diagnostics','audit'],
 reviewer:['overview','moderation'],viewer:['overview','diagnostics']
};
export const adminRoles=['operator','reviewer','viewer'];
const row=async(db,sql,args=[]) => (await db.query(sql,args)).rows[0];
const lock=db=>db.dialect==='postgres'?' FOR UPDATE':'';
const whole=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const outCatalogue=r=>({id:r.id,title:r.title,description:r.description,sport:r.sport,goal:r.goal,weeks:Number(r.weeks),sessions:JSON.parse(r.data),status:r.status,created:r.created,updated:r.updated,version:Number(r.version)});
export async function fitvynRole(db,owner){
 const m=await row(db,'SELECT m.origin,m.status,r.role,r.enabled FROM fv_admin_members m LEFT JOIN fv_admin_roles r ON r.owner=m.owner WHERE m.owner=?',[owner]);
 if(!m||m.enabled!=null&&Number(m.enabled)!==1)return null;
 const role=m.origin==='sql'?'owner':m.role||'operator';
 return {role,permissions:[...fitvynRolePermissions[role]],status:m.status};
}
export async function hasFitvynPermission(db,owner,permission){return !!(await fitvynRole(db,owner))?.permissions.includes(permission)}
export async function fitvynCatalogue(db,publishedOnly=true){
 return (await db.query('SELECT * FROM fv_catalogue'+(publishedOnly?" WHERE status='published'":'')+' ORDER BY updated DESC,id LIMIT 200')).rows.map(outCatalogue);
}
const outChallenge=r=>({id:r.id,title:r.title,description:r.details,sport:r.sport,kind:r.kind,metric:r.kind==='Challenge'?'distanceKm':null,target:Number(r.goal),startsAt:r.starts,endsAt:r.ends,created:r.created,status:r.status||'published',updated:r.updated||r.created,version:Number(r.version||1),entrants:Number(r.entrants||0)});
const challengeSelect="SELECT e.*,COALESCE(p.status,'published') AS status,p.updated,p.version,(SELECT COUNT(*) FROM nh_global_members m WHERE m.event=e.id) AS entrants FROM nh_global_events e LEFT JOIN fv_challenge_publication p ON p.event=e.id";
const publicPost="p.deleted=0 AND p.visibility='Public' AND ap.visibility='Public' AND (NOT EXISTS (SELECT 1 FROM nh_automatic_posts a WHERE a.post=p.id) OR EXISTS (SELECT 1 FROM nx2_records r WHERE r.id=p.activity_id AND r.owner=p.owner AND r.deleted=0))";
const reportedPostSelect="SELECT p.id AS target,p.body AS excerpt,p.created,COUNT(r.id) AS reports,COALESCE(m.hidden,0) AS hidden,m.reason,m.updated FROM nh_social_posts p JOIN nh_athlete_profiles ap ON ap.owner=p.owner JOIN nh_social_reports r ON r.kind='post' AND r.target=p.id LEFT JOIN fv_public_moderation m ON m.kind='post' AND m.target=p.id WHERE "+publicPost+" GROUP BY p.id,p.body,p.created,m.hidden,m.reason,m.updated";
const reportedCommentSelect="SELECT c.id AS target,c.body AS excerpt,c.created,COUNT(r.id) AS reports,COALESCE(m.hidden,0) AS hidden,m.reason,m.updated FROM nh_social_comments c JOIN nh_social_posts p ON p.id=c.post JOIN nh_athlete_profiles ap ON ap.owner=p.owner JOIN nh_athlete_profiles cp ON cp.owner=c.owner JOIN nh_social_reports r ON r.kind='comment' AND r.target=c.id LEFT JOIN fv_public_moderation m ON m.kind='comment' AND m.target=c.id WHERE cp.visibility='Public' AND "+publicPost+" GROUP BY c.id,c.body,c.created,m.hidden,m.reason,m.updated";
const modOut=(r,kind)=>({target:r.target,kind,excerpt:r.excerpt,created:r.created,reports:Number(r.reports),hidden:!!r.hidden,reason:r.reason||null,updated:r.updated||null});
function catalogueInput(b){
 const title=text(b.title,100),description=text(b.description,2000,false),goal=text(b.goal,120);
 assert(['Run','Walk','Cycle','Hike','Workout'].includes(b.sport)&&whole(b.weeks,1,52),'Invalid plan sport or duration');
 assert(Array.isArray(b.sessions)&&b.sessions.length>=1&&b.sessions.length<=b.weeks*7,'Invalid plan sessions');
 const days=new Set(),sessions=b.sessions.map(s=>{
  assert(s&&typeof s==='object'&&!Array.isArray(s)&&whole(s.week,1,b.weeks)&&whole(s.day,1,7),'Invalid session week/day');
  const k=s.week+':'+s.day;assert(!days.has(k),'Duplicate session day');days.add(k);
  assert(whole(s.minutes,0,300),'Invalid duration');const distanceKm=s.distanceKm??null;
  assert(distanceKm===null||typeof distanceKm==='number'&&Number.isFinite(distanceKm)&&distanceKm>=0&&distanceKm<=100,'Invalid distance');
  assert(['Rest','Easy','Moderate','Hard'].includes(s.intensity),'Invalid intensity');
  assert(s.intensity==='Rest'?s.minutes===0&&(distanceKm===null||distanceKm===0):s.minutes>0,'Invalid session duration');
  return {week:s.week,day:s.day,title:text(s.title,100),minutes:s.minutes,distanceKm,intensity:s.intensity,instructions:text(s.instructions??'',1000,false)};
 });
 assert(sessions.some(s=>s.intensity!=='Rest'),'Plan requires a workout');
 return {title,description,goal,sport:b.sport,weeks:b.weeks,sessions};
}
function challengeInput(b){
 const starts=Date.parse(b.startsAt),ends=Date.parse(b.endsAt);
 assert(typeof b.startsAt==='string'&&typeof b.endsAt==='string'&&Number.isFinite(starts)&&Number.isFinite(ends)&&ends>starts&&ends>Date.now()&&ends-starts<=366*86400000,'Invalid dates');
 assert(['Run','Walk','Cycle','Hike'].includes(b.sport)&&['Challenge','Event'].includes(b.kind),'Invalid sport or kind');
 const goal=b.kind==='Event'?0:b.target;
 assert(b.kind==='Event'||b.metric==='distanceKm'&&typeof goal==='number'&&Number.isFinite(goal)&&goal>0&&goal<=10000,'Only verified GPS distance challenges supported');
 return {title:text(b.title,100),description:text(b.description,2000,false),sport:b.sport,kind:b.kind,goal,starts:new Date(starts).toISOString(),ends:new Date(ends).toISOString()};
}
function versionCheck(b,item){assert(whole(b.version,1,2147483647)&&b.version===Number(item.version||1),'Item changed. Refresh before editing.',409)}
function statusCheck(b,item){assert(['draft','published','archived'].includes(b.status)&&b.confirmed===true,'Review and confirm publication change');assert(item.status!=='archived'||b.status==='draft','Restore archived content to draft first',409);assert(item.status!==b.status,'Status unchanged',409)}
export async function fitvynManagementRoute(ctx,action,{assertSession,recordAudit}){
 const {db,user,req,body,send,method}=ctx,uid=user.id;
 const scope=async(tx,p)=>{await assertSession(tx,user,req);assert(await hasFitvynPermission(tx,uid,p),'Fitvyn administrator permission required',403)};
 const change=(p,fn)=>db.transaction(async tx=>{await row(tx,'SELECT singleton FROM fv_plan WHERE singleton=1'+lock(tx));await scope(tx,p);return fn(tx)});
 if(action==='services'&&method==='GET'){const r=await fitvynRole(db,uid);return send({services:[{id:'fitvyn',name:'Fitvyn',available:true,role:r.role,permissions:r.permissions}]})}
 if(action==='diagnostics'&&method==='GET'){await scope(db,'diagnostics');const t=Date.now();await row(db,'SELECT singleton FROM fv_plan WHERE singleton=1');await row(db,'SELECT COUNT(*) AS n FROM fv_catalogue');return send({status:'ready',checkedAt:now(),database:'reachable',databaseProbeMs:Date.now()-t,payments:'not_configured',scope:'fitvyn',mfaConfigured:true,publicModeration:'reported_public_only'})}
 if(action==='catalogue'&&method==='GET'){await scope(db,'training');return send({items:await fitvynCatalogue(db,false)})}
 if(action==='catalogue'&&method==='POST'){
  const v=catalogueInput(await body());
  return send(await change('training',async tx=>{const id=uuid(),ts=now();await tx.query("INSERT INTO fv_catalogue(id,title,description,sport,goal,weeks,data,status,created,updated,version) VALUES(?,?,?,?,?,?,?,'draft',?,?,1)",[id,v.title,v.description,v.sport,v.goal,v.weeks,JSON.stringify(v.sessions),ts,ts]);await recordAudit(tx,uid,'catalogue_created',{id});return {item:outCatalogue(await row(tx,'SELECT * FROM fv_catalogue WHERE id=?',[id]))}}),201)
 }
 const catalog=action.match(/^catalogue\/([a-f0-9-]+)(?:\/(publication))?$/);
 if(catalog){const [,id,sub]=catalog;
  if(!sub&&method==='GET'){await scope(db,'training');const item=await row(db,'SELECT * FROM fv_catalogue WHERE id=?',[id]);assert(item,'Plan not found',404);return send({item:outCatalogue(item)})}
  if(!sub&&method==='PUT'||sub&&method==='POST'){const b=await body();return send(await change('training',async tx=>{
   const item=await row(tx,'SELECT * FROM fv_catalogue WHERE id=?'+lock(tx),[id]);assert(item,'Plan not found',404);versionCheck(b,item);
   if(sub){statusCheck(b,item);await tx.query('UPDATE fv_catalogue SET status=?,updated=?,version=version+1 WHERE id=?',[b.status,now(),id]);await recordAudit(tx,uid,'catalogue_publication',{id,status:b.status})}
   else{assert(item.status==='draft','Only drafts may be edited',409);const v=catalogueInput(b);await tx.query('UPDATE fv_catalogue SET title=?,description=?,sport=?,goal=?,weeks=?,data=?,updated=?,version=version+1 WHERE id=?',[v.title,v.description,v.sport,v.goal,v.weeks,JSON.stringify(v.sessions),now(),id]);await recordAudit(tx,uid,'catalogue_updated',{id})}
   return {item:outCatalogue(await row(tx,'SELECT * FROM fv_catalogue WHERE id=?',[id]))}
  }))}
 }
 if(action==='challenges'&&method==='GET'){await scope(db,'challenges');return send({items:(await db.query(challengeSelect+' ORDER BY e.starts DESC,e.id LIMIT 200')).rows.map(outChallenge)})}
 if(action==='challenges'&&method==='POST'){const v=challengeInput(await body());return send(await change('challenges',async tx=>{
  const id=uuid(),ts=now();await tx.query('INSERT INTO nh_global_events(id,title,details,sport,kind,goal,starts,ends,created) VALUES(?,?,?,?,?,?,?,?,?)',[id,v.title,v.description,v.sport,v.kind,v.goal,v.starts,v.ends,ts]);await tx.query("INSERT INTO fv_challenge_publication(event,status,updated,version) VALUES(?,'draft',?,1)",[id,ts]);await recordAudit(tx,uid,'challenge_created',{id});return {item:outChallenge(await row(tx,challengeSelect+' WHERE e.id=?',[id]))}
 }),201)}
 const challenge=action.match(/^challenges\/([a-f0-9-]+)(?:\/(publication))?$/);
 if(challenge){const [,id,sub]=challenge;
  if(!sub&&method==='GET'){await scope(db,'challenges');const item=await row(db,challengeSelect+' WHERE e.id=?',[id]);assert(item,'Challenge not found',404);return send({item:outChallenge(item)})}
  if(!sub&&method==='PUT'||sub&&method==='POST'){const b=await body();return send(await change('challenges',async tx=>{
   assert(await row(tx,'SELECT id FROM nh_global_events WHERE id=?'+lock(tx),[id]),'Challenge not found',404);const item=await row(tx,challengeSelect+' WHERE e.id=?',[id]);versionCheck(b,item);
   if(sub){statusCheck(b,item);if(b.status==='published')assert(Date.parse(item.ends)>Date.now(),'Challenge expired',409);if(b.status==='draft')assert(Number(item.entrants)===0,'Cannot edit rules after athletes join',409);
    await tx.query('INSERT INTO fv_challenge_publication(event,status,updated,version) VALUES(?,?,?,?) ON CONFLICT(event) DO UPDATE SET status=excluded.status,updated=excluded.updated,version=excluded.version',[id,b.status,now(),Number(item.version||1)+1]);await recordAudit(tx,uid,'challenge_publication',{id,status:b.status})
   }else{assert(item.status==='draft'&&Number(item.entrants)===0,'Only unjoined drafts may be edited',409);const v=challengeInput(b);await tx.query('UPDATE nh_global_events SET title=?,details=?,sport=?,kind=?,goal=?,starts=?,ends=? WHERE id=?',[v.title,v.description,v.sport,v.kind,v.goal,v.starts,v.ends,id]);await tx.query('UPDATE fv_challenge_publication SET updated=?,version=version+1 WHERE event=?',[now(),id]);await recordAudit(tx,uid,'challenge_updated',{id})}
   return {item:outChallenge(await row(tx,challengeSelect+' WHERE e.id=?',[id]))};
  }))}
 }
 if(action==='moderation'&&method==='GET'){await scope(db,'moderation');return send({items:[...(await db.query(reportedPostSelect+' ORDER BY p.created DESC LIMIT 100')).rows.map(r=>modOut(r,'post')),...(await db.query(reportedCommentSelect+' ORDER BY c.created DESC LIMIT 100')).rows.map(r=>modOut(r,'comment'))].sort((a,b)=>b.created.localeCompare(a.created)).slice(0,100)})}
 if(action==='moderation'&&method==='POST'){const b=await body();assert(['post','comment'].includes(b.kind)&&typeof b.target==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(b.target)&&typeof b.hidden==='boolean'&&['spam','harassment','unsafe','misleading','other'].includes(b.reason)&&b.confirmed===true,'Confirm public moderation decision');return send(await change('moderation',async tx=>{
  const isPost=b.kind==='post',target=await row(tx,isPost?'SELECT owner FROM nh_social_posts WHERE id=?'+lock(tx):'SELECT owner,post FROM nh_social_comments WHERE id=?'+lock(tx),[b.target]);assert(target,'Public reported item not found',404);
  const post=await row(tx,'SELECT owner FROM nh_social_posts WHERE id=?'+lock(tx),[isPost?b.target:target.post]);assert(post,'Public reported item not found',404);
  for(const owner of [...new Set([target.owner,post.owner])].sort())await row(tx,'SELECT owner FROM nh_athlete_profiles WHERE owner=?'+lock(tx),[owner]);
  assert(await row(tx,isPost?reportedPostSelect+' HAVING p.id=?':reportedCommentSelect+' HAVING c.id=?',[b.target]),'Public reported item not found',404);
  await tx.query('INSERT INTO fv_public_moderation(kind,target,hidden,reason,updated) VALUES(?,?,?,?,?) ON CONFLICT(kind,target) DO UPDATE SET hidden=excluded.hidden,reason=excluded.reason,updated=excluded.updated',[b.kind,b.target,b.hidden?1:0,b.reason,now()]);
  await recordAudit(tx,uid,'public_moderation',{kind:b.kind,target:b.target,hidden:b.hidden,reason:b.reason});return {ok:true}
 }))}
 return false;
}
