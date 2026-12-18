import {randomUUID} from 'node:crypto';
import {assert} from '../../core/util.js';

export async function healthSocialSchema(db){
  for(const sql of [
    'CREATE TABLE IF NOT EXISTS nh_social_posts(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,body TEXT NOT NULL,visibility TEXT NOT NULL,activity_id TEXT,created TEXT NOT NULL,deleted INTEGER NOT NULL DEFAULT 0)',
    'CREATE INDEX IF NOT EXISTS nh_social_posts_feed ON nh_social_posts(created,deleted)',
    'CREATE TABLE IF NOT EXISTS nh_social_follows(follower TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,followed TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,created TEXT NOT NULL,PRIMARY KEY(follower,followed))',
    'CREATE TABLE IF NOT EXISTS nh_social_likes(post TEXT NOT NULL REFERENCES nh_social_posts(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,PRIMARY KEY(post,owner))',
    'CREATE TABLE IF NOT EXISTS nh_social_comments(id TEXT PRIMARY KEY,post TEXT NOT NULL REFERENCES nh_social_posts(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,body TEXT NOT NULL,created TEXT NOT NULL)'
  ])await db.query(sql);
}
const visibility=['Public','Followers','Only Me'];
const visible=`(p.owner=? OR (p.visibility='Public') OR (p.visibility='Followers' AND EXISTS(SELECT 1 FROM nh_social_follows f WHERE f.follower=? AND f.followed=p.owner)))`;
export default async function healthSocial({db,path,method,url,user,send,body}){
  if(!path.startsWith('/api/health/social/'))return false;
  const uid=user.id;
  if(path==='/api/health/social/feed'&&method==='GET'){
    const filter=url.searchParams.get('filter')==='Following'?'Following':'Discover';
    const limit=Math.min(30,Math.max(1,Number(url.searchParams.get('limit'))||20));
    const cursor=url.searchParams.get('before')||'9999-12-31T23:59:59.999Z';
    const followOnly=filter==='Following'?` AND (p.owner=? OR EXISTS(SELECT 1 FROM nh_social_follows f WHERE f.follower=? AND f.followed=p.owner))`:'';
    const args=[uid,uid,uid,cursor];if(filter==='Following')args.push(uid,uid);args.push(limit);
    const result=await db.query(`SELECT p.id,p.owner,u.name AS author,p.body,p.visibility,p.activity_id,p.created, (SELECT COUNT(*) FROM nh_social_likes l WHERE l.post=p.id) AS likes,(SELECT COUNT(*) FROM nh_social_comments c WHERE c.post=p.id) AS comments,CASE WHEN EXISTS(SELECT 1 FROM nh_social_likes l WHERE l.post=p.id AND l.owner=?) THEN 1 ELSE 0 END AS liked FROM nh_social_posts p JOIN nx2_users u ON u.id=p.owner WHERE p.deleted=0 AND ${visible} AND p.created<? ${followOnly} ORDER BY p.created DESC LIMIT ?`,args);
    return send({items:result.rows,next:result.rows.length===limit?result.rows.at(-1).created:null});
  }
  if(path==='/api/health/social/posts'&&method==='POST'){
    const data=await body();const text=String(data.body||'').trim();assert(text.length>0&&text.length<=2000,'Post must contain 1–2000 characters',400);assert(visibility.includes(data.visibility),'Invalid visibility',400);
    // Activity links are intentionally not accepted until ownership can be verified against the record API.
    assert(!data.activity_id,'Activity-linked publishing is not yet supported',400);
    const id=randomUUID(),created=new Date().toISOString();await db.query('INSERT INTO nh_social_posts(id,owner,body,visibility,activity_id,created) VALUES(?,?,?,?,?,?)',[id,uid,text,data.visibility,null,created]);return send({id,created},201);
  }
  const postMatch=path.match(/^\/api\/health\/social\/posts\/([a-f0-9-]+)$/);
  if(postMatch&&method==='DELETE'){const r=await db.query('UPDATE nh_social_posts SET deleted=1 WHERE id=? AND owner=? AND deleted=0',[postMatch[1],uid]);assert(r.count>0,'Post not found',404);return send({ok:true});}
  const like=path.match(/^\/api\/health\/social\/posts\/([a-f0-9-]+)\/like$/);
  if(like&&['POST','DELETE'].includes(method)){
    const p=(await db.query(`SELECT p.id FROM nh_social_posts p WHERE p.id=? AND p.deleted=0 AND ${visible}`,[like[1],uid,uid])).rows[0];assert(p,'Post not found',404);
    if(method==='POST')await db.query('INSERT INTO nh_social_likes(post,owner) VALUES(?,?) ON CONFLICT DO NOTHING',[like[1],uid]);
    else await db.query('DELETE FROM nh_social_likes WHERE post=? AND owner=?',[like[1],uid]);return send({ok:true});
  }
  const comments=path.match(/^\/api\/health\/social\/posts\/([a-f0-9-]+)\/comments$/);
  if(comments){const p=(await db.query(`SELECT p.id FROM nh_social_posts p WHERE p.id=? AND p.deleted=0 AND ${visible}`,[comments[1],uid,uid])).rows[0];assert(p,'Post not found',404);
    if(method==='GET')return send({items:(await db.query('SELECT c.id,c.body,c.created,u.name AS author FROM nh_social_comments c JOIN nx2_users u ON u.id=c.owner WHERE c.post=? ORDER BY c.created DESC LIMIT 100',[comments[1]])).rows});
    if(method==='POST'){const d=await body(),value=String(d.body||'').trim();assert(value.length>0&&value.length<=500,'Comment must contain 1–500 characters',400);const id=randomUUID();await db.query('INSERT INTO nh_social_comments(id,post,owner,body,created) VALUES(?,?,?,?,?)',[id,comments[1],uid,value,new Date().toISOString()]);return send({id},201);}
  }
  if(path==='/api/health/social/people'&&method==='GET'){
    const q=String(url.searchParams.get('q')||'').trim();assert(q.length>=2&&q.length<=60,'Search requires 2–60 characters',400);
    const people=(await db.query('SELECT id,name,username FROM nx2_users WHERE id<>? AND (LOWER(name) LIKE ? OR LOWER(username) LIKE ?) ORDER BY name LIMIT 20',[uid,'%'+q.toLowerCase()+'%','%'+q.toLowerCase()+'%'])).rows;return send({items:people});
  }
  const follow=path.match(/^\/api\/health\/social\/follow\/([a-f0-9-]+)$/);
  if(follow&&['POST','DELETE'].includes(method)){
    assert(follow[1]!==uid,'Cannot follow yourself',400);
    if(method==='POST'){assert((await db.query('SELECT id FROM nx2_users WHERE id=?',[follow[1]])).rows.length,'User not found',404);await db.query('INSERT INTO nh_social_follows(follower,followed,created) VALUES(?,?,?) ON CONFLICT DO NOTHING',[uid,follow[1],new Date().toISOString()]);}
    else await db.query('DELETE FROM nh_social_follows WHERE follower=? AND followed=?',[uid,follow[1]]);
    return send({ok:true});
  }
  return false;
}
