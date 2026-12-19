import {assert} from '../../core/util.js';
import {DEFAULT_HEALTH_PRIVACY} from './privacy.js';
const trim=(v,max)=>String(v??'').trim().slice(0,max);
export async function athleteSchema(db){await db.query("CREATE TABLE IF NOT EXISTS nh_athlete_profiles(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,bio TEXT NOT NULL DEFAULT '',city TEXT NOT NULL DEFAULT '',visibility TEXT NOT NULL DEFAULT 'Public',show_level INTEGER NOT NULL DEFAULT 1,updated TEXT NOT NULL)");}
export function normalizeAthleteProfile(b){assert(['Public','Followers','Only Me'].includes(b.visibility),'Invalid visibility',400);assert(typeof b.show_level==='boolean','Invalid level preference',400);return {bio:trim(b.bio,280),city:trim(b.city,80),visibility:b.visibility,show_level:b.show_level?1:0};}
export function athleteCanAppearInSearch(profile, privacy) {
 if (!profile || profile.visibility !== 'Public') return false;
 if (!privacy || privacy.discoverable !== true) return false;
 return true;
}
export function athleteSafeSettings(raw) {
 try { const value = JSON.parse(raw); return value && typeof value === 'object' && !Array.isArray(value) ? {...DEFAULT_HEALTH_PRIVACY,...value} : DEFAULT_HEALTH_PRIVACY; }
 catch { return DEFAULT_HEALTH_PRIVACY; }
}
export default async function athletes({db,path,method,url,user,send,body}){
 if(!path.startsWith('/api/health/athletes/'))return false;
 const owner=user.id;
 if(path==='/api/health/athletes/me'&&method==='GET'){
  const r=(await db.query('SELECT bio,city,visibility,show_level,updated FROM nh_athlete_profiles WHERE owner=?',[owner])).rows[0];return send({profile:r||{bio:'',city:'',visibility:'Public',show_level:1},name:user.name||'',id:owner});
 }
 if(path==='/api/health/athletes/me'&&method==='PUT'){
  const p=normalizeAthleteProfile(await body());await db.transaction(async tx=>{if(tx.dialect==='postgres')await tx.query('SELECT id FROM nx2_users WHERE id=? FOR UPDATE',[owner]);await tx.query('INSERT INTO nh_athlete_profiles(owner,bio,city,visibility,show_level,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET bio=excluded.bio,city=excluded.city,visibility=excluded.visibility,show_level=excluded.show_level,updated=excluded.updated',[owner,p.bio,p.city,p.visibility,p.show_level,new Date().toISOString()]);});return send({ok:true});
 }
 if(path==='/api/health/athletes/search'&&method==='GET'){
  const q=trim(url.searchParams.get('q'),60);assert(q.length>=2,'Enter at least two characters',400);const term='%'+q.toLowerCase().replace(/[\\%_]/g,'\\$&')+'%';
  const r=await db.query(`SELECT u.id,u.name,u.username,p.city,p.bio,p.visibility FROM nx2_users u JOIN nh_athlete_profiles p ON p.owner=u.id WHERE u.id<>? AND p.visibility='Public' AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=? AND b.blocked=u.id) OR (b.owner=u.id AND b.blocked=?)) AND (LOWER(u.name) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(u.username,'')) LIKE ? ESCAPE '\\') ORDER BY u.name LIMIT 100`,[owner,owner,owner,term,term]);
  if (!r.rows.length) return send({items:[]});
  const ids=r.rows.map(x=>x.id);
  const preferences=await db.query(`SELECT owner,settings FROM nh_privacy WHERE owner IN (${ids.map(()=>'?').join(',')})`,ids);
  const byOwner=new Map(preferences.rows.map(x=>[x.owner,athleteSafeSettings(x.settings)]));
  const items=r.rows.filter(x=>athleteCanAppearInSearch(x,byOwner.get(x.id))).slice(0,30).map(({visibility,...x})=>x);
  return send({items});
 }
 const m=path.match(/^\/api\/health\/athletes\/([a-f0-9-]+)$/);
 if(m&&method==='GET'){
  const uid=m[1],r=(await db.query(`SELECT u.id,u.name,u.username,p.bio,p.city,COALESCE(p.visibility,'Public') AS visibility,COALESCE(p.show_level,1) AS show_level FROM nx2_users u LEFT JOIN nh_athlete_profiles p ON p.owner=u.id WHERE u.id=? AND NOT EXISTS(SELECT 1 FROM nx2_blocks b WHERE (b.owner=? AND b.blocked=u.id) OR (b.owner=u.id AND b.blocked=?))`,[uid,owner,owner])).rows[0];assert(r,'Athlete not found',404);
  if(uid!==owner&&r.visibility!=='Public'){const following=(await db.query('SELECT 1 FROM nh_social_follows WHERE follower=? AND followed=?',[owner,uid])).rows.length>0;assert(r.visibility==='Followers'&&following,'Athlete profile is private',403);}
  return send({profile:r});
 }
 return false;
}
