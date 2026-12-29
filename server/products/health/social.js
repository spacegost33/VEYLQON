import {hub,hubSchema} from './hub.js';
import {performance} from './performance.js';
import {username} from '../../core/identity.js';
import {randomUUID} from 'node:crypto';
import {assert} from '../../core/util.js';
import {haversine} from '../../../web/core/domain.js';
import {routePoints} from '../../../web/core/activity-model.js';
import {healthInboxSchema,notifyHealth,mutualFollow} from './inbox.js';
import {normalizeAthleteProfile,athleteSchema,athleteCanAppearInSearch,athleteSafeSettings} from './athletes.js';
import {healthPrivacySchema,effectiveHealthPrivacy} from './privacy.js';
const now=()=>new Date().toISOString(), visibility=['Public','Followers','Only Me'];
export async function healthSocialSchema(db){
 await db.query('CREATE TABLE IF NOT EXISTS nh_covers(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,cover TEXT)');
  for(const sql of [
    'CREATE TABLE IF NOT EXISTS nh_social_posts(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,body TEXT NOT NULL,visibility TEXT NOT NULL,activity_id TEXT,created TEXT NOT NULL,deleted INTEGER NOT NULL DEFAULT 0)',
    'CREATE INDEX IF NOT EXISTS nh_social_posts_feed ON nh_social_posts(created,deleted)',
    'CREATE TABLE IF NOT EXISTS nh_social_follows(follower TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,followed TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,created TEXT NOT NULL,PRIMARY KEY(follower,followed))',
    'CREATE TABLE IF NOT EXISTS nh_follow_requests(follower TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,followed TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,created TEXT NOT NULL,PRIMARY KEY(follower,followed))',
    'CREATE TABLE IF NOT EXISTS nh_social_migrations(id TEXT PRIMARY KEY)',
    'CREATE TABLE IF NOT EXISTS nh_automatic_posts(post TEXT PRIMARY KEY REFERENCES nh_social_posts(id) ON DELETE CASCADE)',
    'CREATE TABLE IF NOT EXISTS nh_social_likes(post TEXT NOT NULL REFERENCES nh_social_posts(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,PRIMARY KEY(post,owner))',
    'CREATE TABLE IF NOT EXISTS nh_social_comments(id TEXT PRIMARY KEY,post TEXT NOT NULL REFERENCES nh_social_posts(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,body TEXT NOT NULL,created TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS nh_social_post_content(post TEXT PRIMARY KEY REFERENCES nh_social_posts(id) ON DELETE CASCADE,photo TEXT,share_route INTEGER NOT NULL DEFAULT 0)',
    'CREATE TABLE IF NOT EXISTS nh_social_comment_replies(comment_id TEXT PRIMARY KEY REFERENCES nh_social_comments(id) ON DELETE CASCADE,parent_id TEXT NOT NULL REFERENCES nh_social_comments(id) ON DELETE CASCADE)',
    'CREATE TABLE IF NOT EXISTS nh_social_comment_likes(comment_id TEXT NOT NULL REFERENCES nh_social_comments(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,PRIMARY KEY(comment_id,owner))',
    'CREATE TABLE IF NOT EXISTS nh_social_stories(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,body TEXT NOT NULL,visibility TEXT NOT NULL,photo TEXT,activity_id TEXT,share_route INTEGER NOT NULL DEFAULT 0,created TEXT NOT NULL,expires TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS nh_stories_expiry ON nh_social_stories(expires)',
    'CREATE TABLE IF NOT EXISTS nh_story_views(story TEXT NOT NULL REFERENCES nh_social_stories(id) ON DELETE CASCADE,viewer TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,created TEXT NOT NULL,PRIMARY KEY(story,viewer))',
    'CREATE TABLE IF NOT EXISTS nh_story_likes(story TEXT NOT NULL REFERENCES nh_social_stories(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,PRIMARY KEY(story,owner))',
    'CREATE TABLE IF NOT EXISTS nh_social_reports(id TEXT PRIMARY KEY,reporter TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,kind TEXT NOT NULL,target TEXT NOT NULL,reason TEXT NOT NULL,created TEXT NOT NULL,UNIQUE(reporter,kind,target))'
  ])await db.query(sql);
  await healthInboxSchema(db);await hubSchema(db);
  await athleteSchema(db);
  await healthPrivacySchema(db);
  await db.transaction(async tx=>{
    const migration=await tx.query("INSERT INTO nh_social_migrations(id) VALUES('private-follow-approval-v1') ON CONFLICT DO NOTHING");
    if(migration.count){await tx.query("INSERT INTO nh_follow_requests(follower,followed,created) SELECT f.follower,f.followed,f.created FROM nh_social_follows f JOIN nh_athlete_profiles p ON p.owner=f.followed WHERE p.visibility='Followers' ON CONFLICT DO NOTHING");
    await tx.query("DELETE FROM nh_social_follows WHERE followed IN (SELECT owner FROM nh_athlete_profiles WHERE visibility IN ('Followers','Only Me'))");}
  });
}
const postVisible=`NOT EXISTS(SELECT 1 FROM fv_public_moderation fm WHERE fm.kind='post' AND fm.target=p.id AND fm.hidden=1)`;
const commentVisible=`NOT EXISTS(SELECT 1 FROM fv_public_moderation fm WHERE fm.kind='comment' AND fm.target=c.id AND fm.hidden=1)`;
const visible=`${postVisible} AND (p.owner=? OR (p.visibility='Public') OR (p.visibility='Followers' AND EXISTS(SELECT 1 FROM nh_social_follows f WHERE f.follower=? AND f.followed=p.owner))) AND (p.owner=? OR COALESCE((SELECT ap.visibility FROM nh_athlete_profiles ap WHERE ap.owner=p.owner),'Public')='Public' OR (COALESCE((SELECT ap.visibility FROM nh_athlete_profiles ap WHERE ap.owner=p.owner),'Public')='Followers' AND EXISTS(SELECT 1 FROM nh_social_follows f2 WHERE f2.follower=? AND f2.followed=p.owner))) AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=? AND b.blocked=p.owner) OR (b.owner=p.owner AND b.blocked=?))`;
const access=uid=>[uid,uid,uid,uid,uid,uid];
const activeWorkout=`(NOT EXISTS(SELECT 1 FROM nh_automatic_posts ap WHERE ap.post=p.id) OR EXISTS(SELECT 1 FROM nx2_records ar WHERE ar.id=p.activity_id AND ar.owner=p.owner AND ar.deleted=0))`;
const postSelect=`SELECT p.id,p.owner,o.likes_hidden,o.comments_hidden,u.name AS author,u.avatar,p.body,p.visibility,p.activity_id,p.created,CASE WHEN x.photo IS NULL THEN 0 ELSE 1 END AS has_photo,COALESCE(x.share_route,0) AS share_route,(SELECT COUNT(*) FROM nh_social_likes l WHERE l.post=p.id) AS likes,(SELECT COUNT(*) FROM nh_social_comments c WHERE c.post=p.id AND ${commentVisible}) AS comments,CASE WHEN EXISTS(SELECT 1 FROM nh_social_likes l WHERE l.post=p.id AND l.owner=?) THEN 1 ELSE 0 END AS liked FROM nh_social_posts p JOIN nx2_users u ON u.id=p.owner LEFT JOIN nh_options o ON o.post=p.id LEFT JOIN nh_social_post_content x ON x.post=p.id`;
async function post(db,uid,id){const p=(await db.query(postSelect+' WHERE p.id=? AND p.deleted=0 AND '+activeWorkout+' AND '+visible,[uid,id,...access(uid)])).rows[0];assert(p,'Post not found',404);return p;}
async function story(db,uid,id){const p=(await db.query('SELECT p.id,p.owner,u.name AS author,u.avatar,p.body,p.visibility,p.activity_id,p.share_route,p.created,p.expires,CASE WHEN p.photo IS NULL THEN 0 ELSE 1 END AS has_photo FROM nh_social_stories p JOIN nx2_users u ON u.id=p.owner WHERE p.id=? AND p.expires>? AND '+visible,[id,now(),...access(uid)])).rows[0];assert(p,'Story not found',404);return p;}
export function validPhoto(value){
 if(value===null||value===undefined||value==='')return null;
 assert(typeof value==='string'&&value.length<=700000,'Photo must be under 500 KB',413);
 const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 assert(m,'Choose a JPEG, PNG or WebP image');
 const b=Buffer.from(m[2],'base64');assert(b.length<=500*1024&&b.toString('base64')===m[2],'Invalid or oversized photo',400);
 const ok=m[1]==='jpeg'?b.length>10&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217:m[1]==='png'?b.length>24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):b.length>12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
 assert(ok,'Invalid image format');return value;
}
async function activity(db,owner,id,share=false){
 if(!id)return null;
 const r=(await db.query("SELECT data FROM nx2_records WHERE id=? AND owner=? AND kind='nh.activities' AND deleted=0",[id,owner])).rows[0];
 if(!r)return null;
 const a=JSON.parse(r.data);let points=share&&!a.mapHidden?routePoints(a.route):[];if(points.length>1&&a.maskStartEndMeters>0){const first=points[0],last=points.at(-1),radius=Math.min(5000,a.maskStartEndMeters)/1000;let hidden=false;const clipped=[];for(const p of points){if(haversine(first,p)<radius||haversine(last,p)<radius){hidden=true;continue}clipped.push({...p,segment:!!p.segment||hidden});hidden=false}points=clipped}
 const shape=trace(points);
 return {id,title:a.title,type:a.type,date:a.date,distance:a.distance,minutes:a.minutes,source:a.source,shape};
}
async function enriched(db,p,viewer){let share=!!p.share_route;
 if(share&&viewer!==p.owner&&(await db.query('SELECT 1 FROM nh_automatic_posts WHERE post=?',[p.id])).rows.length){const privacy=await effectiveHealthPrivacy(db,p.owner);share=privacy.gps_visibility==='Public'||privacy.gps_visibility==='Followers'&&!!(await db.query('SELECT 1 FROM nh_social_follows WHERE follower=? AND followed=?',[viewer,p.owner])).rows.length;}
 if(viewer!==p.owner&&p.likes_hidden)delete p.likes;
 if(p.comments_hidden)delete p.comments;
 return {...p,activity:await activity(db,p.owner,p.activity_id,share)};}
async function content(db,uid,data){
 const body=typeof data.body==='string'?data.body.trim():'',photo=validPhoto(data.photo),activityId=data.activity_id||null;
 assert(body.length<=2000&&(body||photo||activityId),'Add a caption, photo or workout');assert(visibility.includes(data.visibility),'Invalid visibility');
 if(activityId)assert(typeof activityId==='string'&&await activity(db,uid,activityId),'Activity not found or not owned',404);
 assert(!data.share_route||activityId,'Select a workout to share its route');
 return {body,photo,activityId,share:data.share_route===true?1:0};
}
async function report(db,uid,kind,id,data){const reason=String(data.reason||'').trim();assert(reason.length>=3&&reason.length<=300,'Provide a report reason (3–300 characters)');await db.query('INSERT INTO nh_social_reports(id,reporter,kind,target,reason,created) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING',[randomUUID(),uid,kind,id,reason,now()]);}
export default async function healthSocial({db,path,method,url,user,send,body}){
 if(!path.startsWith('/api/health/social/'))return false;
 const uid=user.id;
 if(path.startsWith('/api/health/social/hub/'))return hub({db,user,path,method,body,url,send});
 if(path==='/api/health/social/bookmarks')return send({items:(await db.query(`SELECT p.id,p.body,u.name FROM nh_marks m JOIN nh_social_posts p ON p.id=m.post JOIN nx2_users u ON u.id=p.owner WHERE m.owner=? AND m.kind='save' AND p.deleted=0 AND ${activeWorkout} AND ${visible}`,[uid,...access(uid)])).rows});
 if(path==='/api/health/social/feed'&&method==='GET'){
  const following=url.searchParams.get('filter')==='Following',limit=Math.min(20,Math.max(1,Math.floor(Number(url.searchParams.get('limit'))||12))),raw=url.searchParams.get('before')||'9999-12-31T23:59:59.999Z', [stamp,id]=raw.split('|');
  const followOnly=following?' AND (p.owner=? OR EXISTS(SELECT 1 FROM nh_social_follows f WHERE f.follower=? AND f.followed=p.owner))':'';
  const cursor=id?' AND (p.created<? OR (p.created=? AND p.id<?))':' AND p.created<?';
  const args=[uid,...access(uid),...(id?[stamp,stamp,id]:[stamp]),...(following?[uid,uid]:[]),limit];
  const rows=(await db.query(postSelect+' WHERE p.deleted=0 AND '+activeWorkout+' AND '+visible+' AND NOT EXISTS(SELECT 1 FROM nh_marks m WHERE m.owner=? AND m.post=p.id AND m.kind=\'hide\')'+cursor+followOnly+' ORDER BY p.created DESC,p.id DESC LIMIT ?',[...args.slice(0,7),uid,...args.slice(7)])).rows;
  return send({items:await Promise.all(rows.map(p=>enriched(db,p,uid))),next:rows.length===limit?rows.at(-1).created+'|'+rows.at(-1).id:null});
 }
 if(path==='/api/health/social/posts'&&method==='POST'){
  const d=await body(),c=await content(db,uid,d),id=randomUUID(),created=now();
  await db.transaction(async tx=>{
   if(tx.dialect==='postgres')await tx.query('SELECT id FROM nx2_users WHERE id=? FOR UPDATE',[uid]);
   assert(Number((await tx.query('SELECT COUNT(*) AS n FROM nh_social_posts WHERE owner=? AND deleted=0',[uid])).rows[0].n)<500,'Post limit reached; delete an older post',409);
   if(c.photo)assert(Number((await tx.query('SELECT COUNT(*) AS n FROM nh_social_post_content x JOIN nh_social_posts p ON p.id=x.post WHERE p.owner=? AND p.deleted=0 AND x.photo IS NOT NULL',[uid])).rows[0].n)<50,'Photo limit reached; delete an older photo post',409);
   await tx.query('INSERT INTO nh_social_posts(id,owner,body,visibility,activity_id,created) VALUES(?,?,?,?,?,?)',[id,uid,c.body,d.visibility,c.activityId,created]);
   await tx.query('INSERT INTO nh_social_post_content(post,photo,share_route) VALUES(?,?,?)',[id,c.photo,c.share]);
  });return send({id,created},201);
 }
 const pm=path.match(/^\/api\/health\/social\/posts\/([a-f0-9-]+)(?:\/(like|comments|photo|report|options|save|hide|erase))?$/);
 if(pm){
  const [,id,action]=pm,p=await post(db,uid,id);
  if(['save','hide'].includes(action)&&['POST','DELETE'].includes(method)){
   await db.query(method==='POST'?'INSERT INTO nh_marks(owner,post,kind) VALUES(?,?,?) ON CONFLICT DO NOTHING':'DELETE FROM nh_marks WHERE owner=? AND post=? AND kind=?',[uid,id,action]);return send({ok:true})
  }
  if(action==='options'&&method==='PUT'){
   assert(uid===p.owner,'Owner only',403);const d=await body();
   await db.query('INSERT INTO nh_options VALUES(?,?,?) ON CONFLICT(post) DO UPDATE SET likes_hidden=excluded.likes_hidden,comments_hidden=excluded.comments_hidden',[id,d.likes_hidden?1:0,d.comments_hidden?1:0]);return send({ok:true})
  }
  if(action==='erase'&&method==='DELETE'){
   assert(uid===p.owner&&p.activity_id,'Owner only',403);
   await db.transaction(async tx=>{
   await tx.query("UPDATE nx2_records SET deleted=1,updated=?,revision=revision+1 WHERE id=? AND owner=? AND kind='nh.activities'",[now(),p.activity_id,uid]);
   await tx.query('UPDATE nh_social_posts SET deleted=1 WHERE owner=? AND activity_id=?',[uid,p.activity_id]);
   });return send({ok:true})
  }
  if(action==='comments'&&p.comments_hidden){if(method==='GET')return send({items:[]});assert(false,'Comments hidden',403)}
  if(!action&&method==='GET')return send({post:{...await enriched(db,p,uid),performance:await performance(db,p,uid,visible,access)}});
  if(!action&&method==='DELETE'){assert(p.owner===uid,'Post not found',404);await db.transaction(async tx=>{await tx.query('UPDATE nh_social_posts SET deleted=1 WHERE id=? AND owner=?',[id,uid]);await tx.query('DELETE FROM nh_social_post_content WHERE post=?',[id]);});return send({ok:true});}
  if(!action&&method==='PATCH'){assert(p.owner===uid,'Post not found',404);const d=await body(),caption=String(d.body??'').trim();assert(caption.length<=2000&&(caption||p.has_photo||p.activity_id),'Invalid caption');assert(visibility.includes(d.visibility),'Invalid visibility');await db.query('UPDATE nh_social_posts SET body=?,visibility=? WHERE id=? AND owner=?',[caption,d.visibility,id,uid]);return send({ok:true});}
  if(action==='photo'&&method==='GET'){const r=(await db.query('SELECT photo FROM nh_social_post_content WHERE post=?',[id])).rows[0];assert(r?.photo,'Photo not found',404);return send({photo:r.photo});}
  if(action==='report'&&method==='POST'){await report(db,uid,'post',id,await body());return send({ok:true});}
  if(action==='like'&&['POST','DELETE'].includes(method)){if(method==='POST'){const r=await db.query('INSERT INTO nh_social_likes(post,owner) VALUES(?,?) ON CONFLICT DO NOTHING',[id,uid]);if(r.count&&uid!==p.owner)await notifyHealth(db,p.owner,'like',uid,id,'Liked your activity post');}else await db.query('DELETE FROM nh_social_likes WHERE post=? AND owner=?',[id,uid]);return send({ok:true});}
  if(action==='comments'&&method==='GET'){
   const items=(await db.query(`SELECT c.id,c.owner,c.body,c.created,u.name AS author,u.avatar,r.parent_id,(SELECT COUNT(*) FROM nh_social_comment_likes l WHERE l.comment_id=c.id) AS likes,CASE WHEN EXISTS(SELECT 1 FROM nh_social_comment_likes l WHERE l.comment_id=c.id AND l.owner=?) THEN 1 ELSE 0 END AS liked FROM nh_social_comments c JOIN nx2_users u ON u.id=c.owner LEFT JOIN nh_social_comment_replies r ON r.comment_id=c.id WHERE c.post=? AND ${commentVisible} AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=? AND b.blocked=c.owner) OR (b.owner=c.owner AND b.blocked=?)) ORDER BY c.created ASC,c.id ASC LIMIT 300`,[uid,id,uid,uid])).rows;
   return send({items});
  }
  if(action==='comments'&&method==='POST'){const d=await body(),value=String(d.body||'').trim(),cid=randomUUID();assert(value.length>0&&value.length<=500,'Comment must contain 1–500 characters');if(d.parent_id)assert((await db.query(`SELECT c.id FROM nh_social_comments c WHERE c.id=? AND c.post=? AND ${commentVisible} AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=? AND b.blocked=c.owner) OR (b.owner=c.owner AND b.blocked=?))`,[d.parent_id,id,uid,uid])).rows.length,'Reply target not found',404);await db.transaction(async tx=>{await tx.query('INSERT INTO nh_social_comments(id,post,owner,body,created) VALUES(?,?,?,?,?)',[cid,id,uid,value,now()]);if(d.parent_id)await tx.query('INSERT INTO nh_social_comment_replies(comment_id,parent_id) VALUES(?,?)',[cid,d.parent_id]);});if(uid!==p.owner)await notifyHealth(db,p.owner,'comment',uid,id,'Commented on your post');return send({id:cid},201);}
 }
 const cm=path.match(/^\/api\/health\/social\/comments\/([a-f0-9-]+)(?:\/(like|report))?$/);
 if(cm){const [,id,action]=cm,c=(await db.query(`SELECT c.* FROM nh_social_comments c WHERE c.id=? AND ${commentVisible}`,[id])).rows[0];assert(c,'Comment not found',404);const p=await post(db,uid,c.post);assert(!p.comments_hidden,'Comments hidden',403);assert(!(await db.query('SELECT 1 FROM nx2_blocks WHERE (owner=? AND blocked=?) OR (owner=? AND blocked=?)',[uid,c.owner,c.owner,uid])).rows.length,'Comment not found',404);
 if(!action&&method==='DELETE'){assert(uid===c.owner||uid===p.owner,'Comment not found',404);await db.query('DELETE FROM nh_social_comments WHERE id=?',[id]);return send({ok:true});}
 if(!action&&method==='PATCH'){assert(uid===c.owner,'Comment not found',404);const d=await body(),value=String(d.body||'').trim();assert(value.length>0&&value.length<=500,'Comment must contain 1–500 characters');await db.query('UPDATE nh_social_comments SET body=? WHERE id=?',[value,id]);return send({ok:true});}
 if(action==='like'&&['POST','DELETE'].includes(method)){if(method==='POST')await db.query('INSERT INTO nh_social_comment_likes(comment_id,owner) VALUES(?,?) ON CONFLICT DO NOTHING',[id,uid]);else await db.query('DELETE FROM nh_social_comment_likes WHERE comment_id=? AND owner=?',[id,uid]);return send({ok:true});}
 if(action==='report'&&method==='POST'){await report(db,uid,'comment',id,await body());return send({ok:true});}}
 if(path==='/api/health/social/stories'&&method==='GET'){
  await db.query('DELETE FROM nh_social_stories WHERE expires<=?',[now()]);
  const rows=(await db.query(`SELECT p.id,p.owner,u.name AS author,u.avatar,p.created,p.expires,CASE WHEN EXISTS(SELECT 1 FROM nh_story_views v WHERE v.story=p.id AND v.viewer=?) THEN 1 ELSE 0 END AS seen FROM nh_social_stories p JOIN nx2_users u ON u.id=p.owner WHERE p.expires>? AND ${visible} AND (p.owner=? OR EXISTS(SELECT 1 FROM nh_social_follows f WHERE f.follower=? AND f.followed=p.owner)) ORDER BY p.created DESC LIMIT 80`,[uid,now(),...access(uid),uid,uid])).rows;return send({items:rows});
 }
 if(path==='/api/health/social/stories'&&method==='POST'){
  const d=await body(),c=await content(db,uid,d),id=randomUUID(),created=now(),expires=new Date(Date.now()+86400000).toISOString();
  await db.transaction(async tx=>{if(tx.dialect==='postgres')await tx.query('SELECT id FROM nx2_users WHERE id=? FOR UPDATE',[uid]);await tx.query('DELETE FROM nh_social_stories WHERE owner=? AND expires<=?',[uid,created]);assert(Number((await tx.query('SELECT COUNT(*) AS n FROM nh_social_stories WHERE owner=?',[uid])).rows[0].n)<12,'Story limit reached',409);await tx.query('INSERT INTO nh_social_stories(id,owner,body,visibility,photo,activity_id,share_route,created,expires) VALUES(?,?,?,?,?,?,?,?,?)',[id,uid,c.body,d.visibility,c.photo,c.activityId,c.share,created,expires]);});return send({id,created,expires},201);
 }
 const sm=path.match(/^\/api\/health\/social\/stories\/([a-f0-9-]+)(?:\/(photo|viewers|like|reply|report))?$/);
 if(sm){const [,id,action]=sm,p=await story(db,uid,id);
  if(!action&&method==='GET'){if(uid!==p.owner)await db.query('INSERT INTO nh_story_views(story,viewer,created) VALUES(?,?,?) ON CONFLICT DO NOTHING',[id,uid,now()]);const viewCount=uid===p.owner?Number((await db.query('SELECT COUNT(*) AS n FROM nh_story_views WHERE story=?',[id])).rows[0].n):undefined;const liked=!!(await db.query('SELECT 1 FROM nh_story_likes WHERE story=? AND owner=?',[id,uid])).rows.length;return send({story:{...await enriched(db,p,uid),viewCount,liked}});}
  if(!action&&method==='DELETE'){assert(uid===p.owner,'Story not found',404);await db.query('DELETE FROM nh_social_stories WHERE id=? AND owner=?',[id,uid]);return send({ok:true});}
  if(action==='photo'&&method==='GET'){const r=(await db.query('SELECT photo FROM nh_social_stories WHERE id=?',[id])).rows[0];assert(r?.photo,'Photo not found',404);return send({photo:r.photo});}
  if(action==='viewers'&&method==='GET'){assert(uid===p.owner,'Story not found',404);return send({items:(await db.query('SELECT u.id,u.name,u.avatar,v.created FROM nh_story_views v JOIN nx2_users u ON u.id=v.viewer WHERE v.story=? ORDER BY v.created DESC LIMIT 200',[id])).rows});}
  if(action==='like'&&['POST','DELETE'].includes(method)){assert(uid!==p.owner,'Cannot react to your own story');if(method==='POST'){const r=await db.query('INSERT INTO nh_story_likes(story,owner) VALUES(?,?) ON CONFLICT DO NOTHING',[id,uid]);if(r.count)await notifyHealth(db,p.owner,'story-like',uid,id,'Liked your story');}else await db.query('DELETE FROM nh_story_likes WHERE story=? AND owner=?',[id,uid]);return send({ok:true});}
  if(action==='reply'&&method==='POST'){assert(await mutualFollow(db,uid,p.owner),'Story replies require mutual following',403);const d=await body(),text=String(d.body||'').trim();assert(text.length>0&&text.length<=500,'Reply must contain 1–500 characters');const mid=randomUUID();await db.query('INSERT INTO nh_direct_messages(id,sender,recipient,body,created) VALUES(?,?,?,?,?)',[mid,uid,p.owner,'Story reply: '+text,now()]);await notifyHealth(db,p.owner,'message',uid,mid,'New story reply');return send({id:mid},201);}
  if(action==='report'&&method==='POST'){await report(db,uid,'story',id,await body());return send({ok:true});}
 }
 if(path==='/api/health/social/people'&&method==='GET'){
  const q=String(url.searchParams.get('q')||'').trim().replace(/^@/,'');assert(q.length>=2&&q.length<=60,'Search requires 2–60 characters');const term='%'+q.toLowerCase().replace(/[\\%_]/g,'\\$&')+'%';
  const people=(await db.query(`SELECT u.id,u.name,u.username,u.avatar,p.city,COALESCE(p.visibility,'Public') AS visibility,h.settings,(SELECT COUNT(*) FROM nh_social_follows a JOIN nh_social_follows b ON a.followed=b.followed WHERE a.follower=? AND b.follower=u.id) AS mutual_count,CASE WHEN EXISTS(SELECT 1 FROM nh_social_follows f WHERE f.follower=? AND f.followed=u.id) THEN 1 ELSE 0 END AS following,CASE WHEN EXISTS(SELECT 1 FROM nh_follow_requests f WHERE f.follower=? AND f.followed=u.id) THEN 1 ELSE 0 END AS pending FROM nx2_users u LEFT JOIN nh_athlete_profiles p ON p.owner=u.id LEFT JOIN nh_privacy h ON h.owner=u.id WHERE u.id<>? AND (u.email_required=0 OR u.email_verified=1) AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=? AND b.blocked=u.id) OR (b.owner=u.id AND b.blocked=?)) AND (LOWER(u.name) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(u.username,'')) LIKE ? ESCAPE '\\') ORDER BY u.name LIMIT 100`,[uid,uid,uid,uid,uid,uid,term,term])).rows;
  return send({items:people.filter(p=>p.visibility!=='Only Me').slice(0,20).map(({settings,...p})=>({...p,city:p.visibility==='Public'?p.city:undefined,private:p.visibility==='Followers'}))});
 }
 if(path==='/api/health/social/identity'&&method==='PUT'){
  const d=await body(),handle=username(d.username),name=String(d.name||'').trim();
  assert(name.length>=2&&name.length<=60,'Enter a name of 2–60 characters');
  await db.transaction(async tx=>{
   assert(!(await tx.query('SELECT id FROM nx2_users WHERE username=? AND id<>?',[handle,uid])).rows.length,'Username taken',409);
   const old=(await tx.query('SELECT username,username_changed FROM nx2_users WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[uid])).rows[0];
   if(old.username!==handle){
    assert(!old.username_changed||Date.now()-Date.parse(old.username_changed)>=30*86400000,'Username can be changed once every 30 days',409);
    await tx.query('UPDATE nx2_users SET username=?,username_changed=? WHERE id=?',[handle,now(),uid]);
   }
   await tx.query('UPDATE nx2_users SET name=? WHERE id=?',[name,uid]);
   if(d.profile){
    const profile=normalizeAthleteProfile(d.profile);
    assert(typeof d.discoverable==='boolean','Choose search visibility');
    await tx.query('INSERT INTO nh_athlete_profiles(owner,bio,city,visibility,show_level,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET bio=excluded.bio,city=excluded.city,visibility=excluded.visibility,show_level=excluded.show_level,updated=excluded.updated',[uid,profile.bio,profile.city,profile.visibility,profile.show_level,now()]);
    const existing=(await tx.query('SELECT settings FROM nh_privacy WHERE owner=?',[uid])).rows[0];
    const settings={...JSON.parse(existing?.settings||'{}'),discoverable:d.discoverable};
    await tx.query('INSERT INTO nh_privacy(owner,settings,updated) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET settings=excluded.settings,updated=excluded.updated',[uid,JSON.stringify(settings),now()]);
   }
   if(d.avatar!==undefined)assert(!d.avatar||d.avatar.length<=350000,'Choose a smaller avatar');
   if(d.avatar!==undefined)await tx.query('UPDATE nx2_users SET avatar=? WHERE id=?',[validPhoto(d.avatar),uid]);
   if(d.cover!==undefined)await tx.query('INSERT INTO nh_covers(owner,cover) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET cover=excluded.cover',[uid,validPhoto(d.cover)]);
  });return send({ok:true});
 }
 const profile=path.match(/^\/api\/health\/social\/profile\/([a-f0-9-]+)$/);
 if(profile&&method==='GET'){const target=profile[1];const p=(await db.query(`SELECT u.id,u.name,u.username,u.avatar,COALESCE(a.visibility,'Public') AS visibility,a.bio,a.city FROM nx2_users u LEFT JOIN nh_athlete_profiles a ON a.owner=u.id WHERE u.id=? AND (u.email_required=0 OR u.email_verified=1) AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=? AND b.blocked=u.id) OR (b.owner=u.id AND b.blocked=?))`,[target,uid,uid])).rows[0];assert(p&&(p.visibility!=='Only Me'||target===uid),'Athlete not found',404);
 const following=!!(await db.query('SELECT 1 FROM nh_social_follows WHERE follower=? AND followed=?',[uid,target])).rows.length,pending=!!(await db.query('SELECT 1 FROM nh_follow_requests WHERE follower=? AND followed=?',[uid,target])).rows.length,allowed=target===uid||p.visibility==='Public'||following;
 p.mutual=await mutualFollow(db,uid,target);
 if(allowed&&url?.searchParams.get('expanded')==='1'){
  if(p.visibility==='Public')p.routes=(await db.query("SELECT id,title,distance,sport FROM nh_saved_routes WHERE owner=? AND visibility='Public' ORDER BY created DESC LIMIT 50",[target])).rows;
  p.cover=(await db.query('SELECT cover FROM nh_covers WHERE owner=?',[target])).rows[0]?.cover;
  for(const [key,col] of [['followers','followed'],['follows','follower']])p[key]=Number((await db.query('SELECT COUNT(*) AS n FROM nh_social_follows WHERE '+col+'=?',[target])).rows[0].n);
  const rows=(await db.query(`SELECT r.id,r.data,MAX(p.id) AS post FROM nx2_records r LEFT JOIN nh_social_posts p ON p.activity_id=r.id AND p.owner=r.owner AND p.deleted=0 AND ${visible} WHERE r.owner=? AND r.deleted=0 AND r.kind='nh.activities' AND (r.owner=? OR p.id IS NOT NULL) GROUP BY r.id,r.data`,[...access(uid),target,uid])).rows;
  p.activities=rows.map(r=>{const {title,distance,date,minutes,type,route}=JSON.parse(r.data);return {id:r.id,post:r.post,title,distance,date,minutes,type,shape:target===uid?trace(routePoints(route)):[]}}).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  // Use the same visibility and enrichment rules as the Home feed. Only bounded post previews; never duplicate avatar or photo blobs.
  const postIds=p.activities.slice(0,50).map(a=>a.post).filter(Boolean);
  p.activityPosts=[];
  if(postIds.length){
   const previews=(await db.query(postSelect+' WHERE p.id IN ('+postIds.map(()=>'?').join(',')+') AND p.deleted=0 AND '+activeWorkout+' AND '+visible,[uid,...postIds,...access(uid)])).rows;
   p.activityPosts=await Promise.all(previews.map(async preview=>{const {avatar,...safe}=await enriched(db,preview,uid);return safe}));
  }
  p.clubs=(await db.query("SELECT c.name FROM nh_clubs c JOIN nh_club_members m ON m.club=c.id WHERE m.owner=? AND c.deleted=0 AND (c.visibility='Public' OR m.owner=?)",[target,uid])).rows;
 }
 if(!allowed){delete p.bio;delete p.city;}return send({profile:{...p,following,pending,allowed,private:p.visibility==='Followers'}});}
 if(path==='/api/health/social/follow-requests'&&method==='GET'){
  return send({items:(await db.query(`SELECT u.id,u.name,u.username,u.avatar,f.created FROM nh_follow_requests f JOIN nx2_users u ON u.id=f.follower WHERE f.followed=? AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=? AND b.blocked=u.id) OR (b.owner=u.id AND b.blocked=?)) ORDER BY f.created DESC LIMIT 100`,[uid,uid,uid])).rows});
 }
 const approval=path.match(/^\/api\/health\/social\/follow-requests\/([a-f0-9-]+)$/);
 if(approval&&['POST','DELETE'].includes(method)){const target=approval[1];await db.transaction(async tx=>{
   if(tx.dialect==='postgres')await tx.query('SELECT id FROM nx2_users WHERE id=? FOR UPDATE',[uid]);
   assert((await tx.query('SELECT 1 FROM nh_follow_requests WHERE follower=? AND followed=?',[target,uid])).rows.length,'Request not found',404);
   if(method==='POST'){assert((await tx.query('SELECT visibility FROM nh_athlete_profiles WHERE owner=?',[uid])).rows[0]?.visibility!=='Only Me','Change profile visibility before approving followers',403);assert(!(await tx.query('SELECT 1 FROM nx2_blocks WHERE (owner=? AND blocked=?) OR (owner=? AND blocked=?)',[uid,target,target,uid])).rows.length,'User unavailable',404);await tx.query('INSERT INTO nh_social_follows(follower,followed,created) VALUES(?,?,?) ON CONFLICT DO NOTHING',[target,uid,now()]);await notifyHealth(tx,target,'follow-accepted',uid,uid,'Accepted your follow request');}
   await tx.query('DELETE FROM nh_follow_requests WHERE follower=? AND followed=?',[target,uid]);});return send({ok:true});}
 const follow=path.match(/^\/api\/health\/social\/follow\/([a-f0-9-]+)$/);
 if(follow&&['POST','DELETE'].includes(method)){const target=follow[1];assert(target!==uid,'Cannot follow yourself');
  const state=await db.transaction(async tx=>{
   if(method==='DELETE'){await tx.query('DELETE FROM nh_social_follows WHERE follower=? AND followed=?',[uid,target]);await tx.query('DELETE FROM nh_follow_requests WHERE follower=? AND followed=?',[uid,target]);return 'none';}
   const recipient=(await tx.query('SELECT id FROM nx2_users WHERE id=? AND (email_required=0 OR email_verified=1)'+(tx.dialect==='postgres'?' FOR UPDATE':''),[target])).rows[0];assert(recipient,'User not found',404);
   assert(!(await tx.query('SELECT 1 FROM nx2_blocks WHERE (owner=? AND blocked=?) OR (owner=? AND blocked=?)',[uid,target,target,uid])).rows.length,'User not found',404);
   const mode=(await tx.query('SELECT visibility FROM nh_athlete_profiles WHERE owner=?',[target])).rows[0]?.visibility||'Public';assert(mode!=='Only Me','User not available for following',403);
   if((await tx.query('SELECT 1 FROM nh_social_follows WHERE follower=? AND followed=?',[uid,target])).rows.length)return 'following';
   if(mode==='Followers'){const r=await tx.query('INSERT INTO nh_follow_requests(follower,followed,created) VALUES(?,?,?) ON CONFLICT DO NOTHING',[uid,target,now()]);if(r.count)await notifyHealth(tx,target,'follow-request',uid,uid,'Requested to follow you');return 'pending';}
   await tx.query('INSERT INTO nh_social_follows(follower,followed,created) VALUES(?,?,?) ON CONFLICT DO NOTHING',[uid,target,now()]);await tx.query('DELETE FROM nh_follow_requests WHERE follower=? AND followed=?',[uid,target]);return 'following';
  });return send({ok:true,state});}
 return false;
}

function trace(points){
 // Share only normalized route shape, never raw coordinates, timestamps, altitude or street maps.
 let shape=[];
 if(points.length>1){
  const xs=points.map(p=>p.lon),ys=points.map(p=>p.lat),minX=Math.min(...xs),minY=Math.min(...ys),cos=Math.max(.01,Math.cos((minY+Math.max(...ys))/2*Math.PI/180)),scale=Math.max((Math.max(...xs)-minX)*cos,Math.max(...ys)-minY,1e-8),stride=Math.max(1,Math.ceil(points.length/96));
  let segment=false;
  for(let i=0;i<points.length;i++){segment=segment||!!points[i].segment;if(i%stride===0||i===points.length-1){shape.push({x:Math.round((points[i].lon-minX)*cos/scale*1000)/1000,y:Math.round((Math.max(...ys)-points[i].lat)/scale*1000)/1000,segment});segment=false;}}
 }

 return shape;
}
