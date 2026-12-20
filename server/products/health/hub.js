import {randomUUID} from 'node:crypto';
import {assert} from '../../core/util.js';
import {notifyHealth,mutualFollow} from './inbox.js';
const now=()=>new Date().toISOString();
export async function hubSchema(db){
 for(const sql of [
 'nh_options(post TEXT PRIMARY KEY REFERENCES nh_social_posts(id) ON DELETE CASCADE,likes_hidden INTEGER,comments_hidden INTEGER)',
 'nh_marks(owner TEXT REFERENCES nx2_users(id) ON DELETE CASCADE,post TEXT REFERENCES nh_social_posts(id) ON DELETE CASCADE,kind TEXT,PRIMARY KEY(owner,post,kind))',
 'nh_rooms(id TEXT PRIMARY KEY,name TEXT,created TEXT)',
 'nh_participants(room TEXT REFERENCES nh_rooms(id) ON DELETE CASCADE,owner TEXT REFERENCES nx2_users(id) ON DELETE CASCADE,PRIMARY KEY(room,owner))',
 'nh_room_messages(id TEXT PRIMARY KEY,room TEXT REFERENCES nh_rooms(id) ON DELETE CASCADE,sender TEXT REFERENCES nx2_users(id) ON DELETE CASCADE,body TEXT,created TEXT)',
 'nh_preferences(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,prefs TEXT)'
 ])await db.query('CREATE TABLE IF NOT EXISTS '+sql)
}
export async function hub({db,user,path,method,body,url,send}){
 const uid=user.id,key=path.split('/').pop(),get=method==='GET',rows=async(sql,args=[])=> (await db.query(sql,args)).rows;
 if(key==='routes'&&get)return send({items:await rows(`SELECT r.id,r.title,r.sport,r.distance,r.start_lat,r.start_lon FROM nh_saved_routes r LEFT JOIN nh_athlete_profiles a ON r.owner=a.owner WHERE (r.owner=? OR (r.visibility='Public' AND COALESCE(a.visibility,'Public')='Public')) AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=? AND b.blocked=r.owner) OR (b.owner=r.owner AND b.blocked=?)) ORDER BY r.created DESC LIMIT 250`,[uid,uid,uid])});
 if(key==='prefs'){
  if(get)return send(JSON.parse((await rows('SELECT prefs FROM nh_preferences WHERE owner=?',[uid]))[0]?.prefs||'{}'));
  const data=JSON.stringify(await body());assert(data.length<10000,'Preferences too large');
  await db.query('INSERT INTO nh_preferences(owner,prefs) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET prefs=excluded.prefs',[uid,data]);return send({ok:true});
 }
 if(key==='read'&&method==='POST'){await db.query('UPDATE nh_inbox_notifications SET read_at=? WHERE owner=? AND read_at IS NULL',[now(),uid]);return send({ok:true})}
 if(key==='network'&&get){
 const id=url.searchParams.get('id')||uid;
 if(id!==uid){
 const mode=(await rows('SELECT visibility FROM nh_athlete_profiles WHERE owner=?',[id]))[0]?.visibility||'Public';
 assert(!(await rows('SELECT 1 FROM nx2_blocks WHERE (owner=? AND blocked=?) OR (owner=? AND blocked=?)',[id,uid,uid,id])).length&&(mode==='Public'||mode==='Followers'&&(await rows('SELECT 1 FROM nh_social_follows WHERE follower=? AND followed=?',[uid,id])).length),'Private account',403)
 }
 const items=await rows(`SELECT u.id,u.name,u.username,u.avatar,EXISTS(SELECT 1 FROM nh_social_follows WHERE follower=u.id AND followed=?) AS inbound,EXISTS(SELECT 1 FROM nh_social_follows WHERE follower=? AND followed=u.id) AS outbound FROM nx2_users u WHERE u.id IN (SELECT follower FROM nh_social_follows WHERE followed=? UNION SELECT followed FROM nh_social_follows WHERE follower=?) AND NOT EXISTS(SELECT 1 FROM nx2_blocks WHERE (owner=? AND blocked=u.id) OR (owner=u.id AND blocked=?)) ORDER BY u.name`,[id,id,id,id,uid,uid]);
 return send({items})
 }
 if(key==='rooms'){
 if(get)return send({items:await rows('SELECT r.* FROM nh_rooms r JOIN nh_participants m ON m.room=r.id WHERE m.owner=? ORDER BY r.created DESC',[uid])});
 const d=await body(),id=randomUUID(),name=String(d.name||'').trim();
 assert(name&&name.length<=60&&Array.isArray(d.members)&&d.members.length>=2&&d.members.length<=30,'Select 2–30 mutual followers and enter a group name');
 const members=[...new Set([uid,...d.members])];assert(members.length>=3,'Choose two different members');
 await db.transaction(async tx=>{
 await tx.query('INSERT INTO nh_rooms VALUES(?,?,?)',[id,name,now()]);
 for(const peer of members){
 assert(peer===uid||await mutualFollow(tx,uid,peer),'Mutual followers only',403);
 assert(!(await tx.query('SELECT 1 FROM nx2_blocks WHERE (owner=? AND blocked=?) OR (owner=? AND blocked=?)',[uid,peer,peer,uid])).rows.length,'Unavailable member',403);
 await tx.query('INSERT INTO nh_participants VALUES(?,?)',[id,peer])
 }
 });return send({id})
 }
 if(path.includes('/rooms/')){
 const members=await rows('SELECT owner FROM nh_participants WHERE room=?',[key]);assert(members.some(m=>m.owner===uid),'Members only',403);
 if(get)return send({items:(await rows(`SELECT m.*,u.name FROM nh_room_messages m JOIN nx2_users u ON u.id=m.sender WHERE room=? AND NOT EXISTS(SELECT 1 FROM nx2_blocks WHERE (owner=? AND blocked=m.sender) OR (owner=m.sender AND blocked=?)) ORDER BY m.created DESC LIMIT 100`,[key,uid,uid])).reverse()});
 const text=String((await body()).body||'').trim();assert(text&&text.length<=2000,'Enter a message');
 await db.transaction(async tx=>{
 await tx.query('INSERT INTO nh_room_messages VALUES(?,?,?,?,?)',[randomUUID(),key,uid,text,now()]);
 for(const {owner} of members)if(owner!==uid&&!(await tx.query('SELECT 1 FROM nx2_blocks WHERE (owner=? AND blocked=?) OR (owner=? AND blocked=?)',[uid,owner,owner,uid])).rows.length)await notifyHealth(tx,owner,'group',uid,key,'New group message')
 });return send({ok:true})
 }
 return false
}
