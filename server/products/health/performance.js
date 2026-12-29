import {routePoints,routeStats} from '../../../web/core/activity-model.js';
import {haversine} from '../../../web/core/domain.js';

export function samples(points){
 const ds=[0];
 for(let i=1;i<points.length;i++)ds.push(ds[i-1]+(points[i].segment?0:haversine(points[i-1],points[i])));
 if(ds.at(-1)<.1)return [];
 let j=1;
 return Array.from({length:41},(_,i)=>{
  const d=ds.at(-1)*i/40;
  while(j<ds.length-1&&ds[j]<d)j++;
  const a=points[j-1],b=points[j],t=(d-ds[j-1])/(ds[j]-ds[j-1]||1);
  return {lat:a.lat+t*(b.lat-a.lat),lon:a.lon+t*(b.lon-a.lon)};
 });
}
export function sameCourse(a,b){
 if(!a.length||!b.length||haversine(a[0],b[0])>.08||haversine(a.at(-1),b.at(-1))>.08)return false;
 return a.filter((p,i)=>haversine(p,b[i])<.09).length>=38;
}
export async function performance(db,p,uid,visible,access){
 if(!p.activity_id)return;
 const row=(await db.query("SELECT data FROM nx2_records WHERE owner=? AND id=? AND kind='nh.activities' AND deleted=0",[p.owner,p.activity_id])).rows[0];
 if(!row)return;
 const a=JSON.parse(row.data),points=routePoints(a.route);
 if(points.length<2)return;
 const s=routeStats(points),elapsed=(points.at(-1).time-points[0].time)/1000;
 const extra=s.distance-s.splits.length;
 const parts=s.splits.map(seconds=>({km:1,seconds}));
 if(extra>.00001)parts.push({km:extra,seconds:s.seconds-s.splits.reduce((n,v)=>n+v,0)});
 const result={seconds:s.seconds,elapsed,gain:s.gain,maxSpeed:s.maxSpeed,parts,
 elevation:p.owner!==uid?[]:points.filter((x,i)=>Number.isFinite(x.alt)&&i%Math.ceil(points.length/60)===0).map(x=>x.alt),
 points:p.owner===uid?points:undefined};
 if(a.mapHidden)return result;
 const course=samples(points);
 if(!course.length||a.source!=='GPS'||!s.seconds)return result;
 const rows=(await db.query(`SELECT DISTINCT p.owner,u.name,r.data,h.settings FROM nh_social_posts p JOIN nx2_records r ON r.id=p.activity_id AND r.owner=p.owner JOIN nx2_users u ON u.id=p.owner LEFT JOIN nh_privacy h ON h.owner=p.owner WHERE p.deleted=0 AND r.deleted=0 AND r.kind='nh.activities' AND (p.owner=? OR (p.visibility='Public' AND COALESCE((SELECT ap.visibility FROM nh_athlete_profiles ap WHERE ap.owner=p.owner),'Public')='Public')) AND ${visible}`,[uid,...access(uid)])).rows;
 const best=new Map(),totals=new Map();
 for(const r of rows){
  if(r.owner!==uid&&JSON.parse(r.settings||'{}').gps_visibility!=='Public')continue;
  const b=JSON.parse(r.data);
  if(b.mapHidden||b.source!=='GPS'||b.type!==a.type||Math.abs(b.distance-a.distance)>s.distance*.06)continue;
  const path=routePoints(b.route);
  if(!sameCourse(course,samples(path)))continue;
  const stats=routeStats(path);
  if(Math.abs(stats.distance-s.distance)>s.distance*.05||!stats.seconds)continue;
  totals.set(r.owner,(totals.get(r.owner)||0)+stats.distance);
  if(!best.has(r.owner)||best.get(r.owner).seconds>stats.seconds)best.set(r.owner,{name:r.name,seconds:stats.seconds,pace:stats.seconds/stats.distance,me:r.owner===uid});
 }
 if(!best.has(p.owner))return result;
 const sorted=[...best.values()].sort((a,b)=>a.seconds-b.seconds),rank=sorted.findIndex(x=>x.me)+1;
 const competitors=[...best].map(([id,x])=>({...x,distance:totals.get(id)}));
 const boards={};
 for(const metric of ['pace','distance','seconds']){
  const order=competitors.slice().sort((a,b)=>metric==='distance'?b.distance-a.distance:a[metric]-b[metric]);
  const place=order.findIndex(x=>x.me)+1;
  boards[metric]={items:order.slice(0,10),place,percentile:place&&Math.round((order.length-place+1)*100/order.length)};
 }
 return {...result,boards,leaders:sorted.slice(0,10),total:sorted.length,rank,pb:best.get(uid)?.seconds,percentile:rank&&Math.round(100*(sorted.length-rank+1)/sorted.length)};
}
