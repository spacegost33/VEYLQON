import {createHash,randomUUID} from 'node:crypto';
import {parseFitBase64} from './fit-track.js';
import {assert} from '../../core/util.js';
const attr=(s,k)=>{const m=s.match(new RegExp('\\b'+k+'="([^"]+)"','i'));return m?.[1]};
const tag=(s,k)=>{const m=s.match(new RegExp('<(?:[\\w.-]+:)?'+k+'(?:\\s[^>]*)?>([^<]*)<\\/(?:[\\w.-]+:)?'+k+'>','i'));return m?.[1]?.trim()};
export function parseTrackXml(xml){
 assert(typeof xml==='string'&&xml.length>=20&&xml.length<=1500000,'Track must be XML smaller than 1.5 MB',400);
 assert(!/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml),'External XML declarations are not supported',400);
 const gpx=/<(?:\w+:)?gpx(?:\s|>)/i.test(xml),tcx=/<(?:\w+:)?TrainingCenterDatabase(?:\s|>)/i.test(xml);
 assert(gpx||tcx,'Only GPX or TCX tracks are supported',400);
 const format=gpx?'GPX':'TCX',pts=[];
 const pattern=gpx?/<(?:\w+:)?trkpt\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?trkpt>/gi:/<(?:\w+:)?Trackpoint\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Trackpoint>/gi;
 for(const m of xml.matchAll(pattern)){
  const body=gpx?m[2]:m[1],pos=tcx?body.match(/<(?:\w+:)?Position>([\s\S]*?)<\/(?:\w+:)?Position>/i)?.[1]:null;
  const lat=Number(gpx?attr(m[1],'lat'):tag(pos||'','LatitudeDegrees')),lon=Number(gpx?attr(m[1],'lon'):tag(pos||'','LongitudeDegrees'));
  const stamp=Date.parse(tag(body,gpx?'time':'Time')||'');
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||!Number.isFinite(stamp))continue;
  pts.push({lat,lon,time:new Date(stamp).toISOString()});
  assert(pts.length<=10000,'Maximum 10,000 GPS points per import',400);
 }
 assert(pts.length>=2,'Track needs at least two valid timed GPS points',400);
 for(let i=1;i<pts.length;i++)assert(Date.parse(pts[i].time)>=Date.parse(pts[i-1].time),'Track timestamps must be chronological',400);
 return {format,points:pts.length,start:pts[0].time,end:pts.at(-1).time,elapsedSeconds:Math.round((Date.parse(pts.at(-1).time)-Date.parse(pts[0].time))/1000),first:pts[0],last:pts.at(-1)};
}
function parseImport(b){
 assert(b&&typeof b==='object'&&((typeof b.xml==='string')!==(typeof b.fitBase64==='string')),'Choose exactly one track file');
 return typeof b.fitBase64==='string'?{parsed:parseFitBase64(b.fitBase64),bytes:Buffer.from(b.fitBase64,'base64')}:{parsed:parseTrackXml(b.xml),bytes:b.xml};
}
export async function healthImportsSchema(db){
 await db.query(`CREATE TABLE IF NOT EXISTS nh_track_imports(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,sha256 TEXT NOT NULL,format TEXT NOT NULL,points INTEGER NOT NULL,started TEXT NOT NULL,ended TEXT NOT NULL,elapsed_seconds INTEGER NOT NULL,created TEXT NOT NULL,UNIQUE(owner,sha256))`);
 await db.query('CREATE INDEX IF NOT EXISTS nh_track_imports_owner ON nh_track_imports(owner,created)');
}
export default async function healthImports({db,path,method,user,send,body}){
 if(!path.startsWith('/api/health/imports'))return false;
 const owner=user.id;
 if(path==='/api/health/imports'&&method==='GET'){
  const r=await db.query('SELECT id,format,points,started,ended,elapsed_seconds,created FROM nh_track_imports WHERE owner=? ORDER BY created DESC LIMIT 50',[owner]);
  return send({items:r.rows,notice:'Imported tracks are unverified, private metadata only. They do not count as workouts, PRs, XP or leaderboard entries.'});
 }
 if(path==='/api/health/imports/preview'&&method==='POST'){
  const b=await body();const {parsed:preview}=parseImport(b);return send({preview,verified:false,requiresConfirmation:true});
 }
 if(path==='/api/health/imports'&&method==='POST'){
  const b=await body();assert(b.confirm===true,'Review and explicitly confirm the import',400);
  const {parsed,bytes}=parseImport(b),sha256=createHash('sha256').update(bytes).digest('hex');
  const result=await db.transaction(async tx=>{await tx.query('SELECT id FROM nx2_users WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[owner]);
  const existing=(await tx.query('SELECT id FROM nh_track_imports WHERE owner=? AND sha256=?',[owner,sha256])).rows[0];
  if(existing)return {id:existing.id,duplicate:true,verified:false};
  const id=randomUUID();await tx.query('INSERT INTO nh_track_imports(id,owner,sha256,format,points,started,ended,elapsed_seconds,created) VALUES(?,?,?,?,?,?,?,?,?)',[id,owner,sha256,parsed.format,parsed.points,parsed.start,parsed.end,parsed.elapsedSeconds,new Date().toISOString()]);
  return {id,duplicate:false,verified:false};});
  return send(result,result.duplicate?200:201);
 }
 const m=path.match(/^\/api\/health\/imports\/([a-f0-9-]+)$/);
 if(m&&method==='DELETE'){const result=await db.query('DELETE FROM nh_track_imports WHERE id=? AND owner=?',[m[1],owner]);assert(result.count,'Import not found',404);return send({ok:true});}
 return false;
}
