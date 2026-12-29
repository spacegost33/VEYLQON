import {assert,passwordMatches} from '../../core/util.js';
const now=()=>new Date().toISOString();
export async function effectiveHealthPrivacy(db,owner){
 const r=(await db.query('SELECT settings FROM nh_privacy WHERE owner=?',[owner])).rows[0];
 const profile=(await db.query('SELECT visibility FROM nh_athlete_profiles WHERE owner=?',[owner])).rows[0];
 let stored={};try{stored=JSON.parse(r?.settings||'{}')||{}}catch{}
 return {...DEFAULT_HEALTH_PRIVACY,activity_visibility:profile?.visibility||'Public',...stored};
}

export const DEFAULT_HEALTH_PRIVACY={gps_visibility:'Only Me',activity_visibility:'Only Me',discoverable:false,show_level:true,read_receipts:false,notification_preview:false};
export function validateHealthPrivacy(value){assert(value&&typeof value==='object'&&!Array.isArray(value),'Invalid privacy preferences',400);const out={};for(const k of Object.keys(DEFAULT_HEALTH_PRIVACY)){if(!(k in value))continue;const v=value[k];if(k.endsWith('_visibility'))assert(['Only Me','Followers','Public'].includes(v),'Invalid visibility',400);else assert(typeof v==='boolean','Invalid privacy preference',400);out[k]=v;}assert(Object.keys(value).every(k=>k in DEFAULT_HEALTH_PRIVACY),'Unknown privacy preference',400);return out;}
export async function healthPrivacySchema(db){for(const q of [
`CREATE TABLE IF NOT EXISTS nh_privacy(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,settings TEXT NOT NULL,updated TEXT NOT NULL)`,
`CREATE TABLE IF NOT EXISTS nh_profile_deletion(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,requested_at TEXT NOT NULL,expires_at TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending')`
])await db.query(q)}
export default async function healthPrivacy({db,path,method,user,send,body}){
 if(!path.startsWith('/api/health/privacy'))return false;
 const owner=user.id;
 if(path==='/api/health/privacy'&&method==='GET'){
  return send({settings:await effectiveHealthPrivacy(db,owner)});
 }
 if(path==='/api/health/privacy'&&method==='PUT'){
  const {futureOnly,...input}=await body();const changes=validateHealthPrivacy(input);const settings=await db.transaction(async tx=>{
   if(tx.dialect==='postgres')await tx.query('SELECT id FROM nx2_users WHERE id=? FOR UPDATE',[owner]);
   const existing=(await tx.query('SELECT settings FROM nh_privacy WHERE owner=?',[owner])).rows[0];let stored={};try{stored=JSON.parse(existing?.settings||'{}')||{}}catch{}
   const updated={...stored,...changes};await tx.query('INSERT INTO nh_privacy(owner,settings,updated) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET settings=excluded.settings,updated=excluded.updated',[owner,JSON.stringify(updated),now()]);
   if(futureOnly!==true&&'activity_visibility' in changes)await tx.query("UPDATE nh_social_posts SET visibility=? WHERE owner=? AND id IN (SELECT post FROM nh_automatic_posts)",[changes.activity_visibility,owner]);
   // GPS sharing always remains a normalized trace, never precise coordinates; filter by audience at read time.
   return effectiveHealthPrivacy(tx,owner);
  });return send({settings});
 }
 if(path==='/api/health/privacy/deletion'&&method==='GET'){
  const r=(await db.query('SELECT requested_at,expires_at,status FROM nh_profile_deletion WHERE owner=?',[owner])).rows[0];return send({deletion:r||null,notice:'VEYLQON Health profile deletion is separate from your VEYLQON identity. Final erasure is not yet automated.'});
 }
 if(path==='/api/health/privacy/deletion'&&method==='POST'){
  const b=await body();assert(['DELETE VEYLQON HEALTH','DELETE NOVA HEALTH'].includes(b.confirm)&&typeof b.password==='string','Type DELETE VEYLQON HEALTH and enter your password',400);
  const r=(await db.query('SELECT password FROM nx2_users WHERE id=?',[owner])).rows[0];assert(r&&await passwordMatches(b.password,r.password),'Reauthentication failed',403);
  const start=Date.now(),deadline=new Date(start+7*86400000).toISOString();
  await db.query(`INSERT INTO nh_profile_deletion(owner,requested_at,expires_at,status) VALUES(?,?,?,'pending') ON CONFLICT(owner) DO UPDATE SET requested_at=excluded.requested_at,expires_at=excluded.expires_at,status='pending'`,[owner,new Date(start).toISOString(),deadline]);
  return send({ok:true,expires_at:deadline,warning:'Deletion is pending, not completed. Automatic data erasure and service suspension are not yet implemented.'},202);
 }
 if(path==='/api/health/privacy/deletion/finish'&&method==='POST'){
  const d=await body();
  assert(d.confirm==='ERASE HEALTH'&&typeof d.password==='string'&&d.password.length<=128,'Type ERASE HEALTH and enter your password');
  await db.transaction(async tx=>{
   const user=(await tx.query('SELECT password FROM nx2_users WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[owner])).rows[0];
   assert(user&&await passwordMatches(d.password,user.password),'Incorrect password',403);
   const due=await tx.query("DELETE FROM nh_profile_deletion WHERE owner=? AND status='pending' AND expires_at<=?",[owner,now()]);
   assert(due.count===1,'Wait until the seven-day recovery period ends',409);
   for(const table of ['nh_fitvyn_preferences','nh_fitvyn_training_changes','nh_marks','nh_entries','nh_participants','nh_preferences','nh_board','nh_club_requests','nh_club_members','nh_club_events','nh_clubs','nh_covers','nh_social_comment_likes','nh_social_comments','nh_social_likes','nh_social_posts','nh_story_likes','nh_social_stories','nh_saved_routes','nh_track_imports','nh_safety_sessions','nh_safety_contacts','nh_athlete_profiles','nh_coach_threads','nh_coach_settings','nh_coach_plans','nh_coach_history','nh_calendar_events','nh_privacy']){
    await tx.query('DELETE FROM '+table+' WHERE owner=?',[owner]);
   }
   for(const table of ['nh_social_follows','nh_follow_requests'])await tx.query('DELETE FROM '+table+' WHERE follower=? OR followed=?',[owner,owner]);
   await tx.query('DELETE FROM nh_fitvyn_dm_pins WHERE owner=? OR peer=?',[owner,owner]);
   await tx.query('DELETE FROM nh_fitvyn_message_keys WHERE sender=? OR recipient=?',[owner,owner]);
   await tx.query('DELETE FROM nh_story_views WHERE viewer=?',[owner]);
   await tx.query('DELETE FROM nh_room_messages WHERE sender=?',[owner]);
   await tx.query('DELETE FROM nh_inbox_notifications WHERE owner=? OR actor=?',[owner,owner]);
   await tx.query('DELETE FROM nh_direct_messages WHERE sender=? OR recipient=?',[owner,owner]);
   await tx.query('DELETE FROM nh_message_requests WHERE sender=? OR recipient=?',[owner,owner]);
   await tx.query('DELETE FROM nh_global_members WHERE owner=?',[owner]);
   await tx.query("DELETE FROM nx2_records WHERE owner=? AND kind LIKE 'nh.%'",[owner]);
  });
  return send({ok:true});
 }
 if(path==='/api/health/privacy/deletion/cancel'&&method==='POST'){
  const r=await db.query("DELETE FROM nh_profile_deletion WHERE owner=? AND status='pending' AND expires_at>?",[owner,now()]);assert(r.count,'No recoverable deletion request',404);return send({ok:true});
 }
 return false;
}
