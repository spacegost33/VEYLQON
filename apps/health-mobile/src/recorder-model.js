import {acceptFix,routeStats} from './activity-model.js';
import {validDate} from './consistency-model.js';
export function elapsed(d,now=Date.now()){return Math.max(0,d.elapsed+(d.runningSince?Math.max(0,(d.autoPausedAt||now)-d.runningSince):0))}
export function ingest(d,locations){if(!d.runningSince||d.submitted)return d;for(const l of [...locations].filter(x=>x&&x.coords&&Number.isFinite(x.timestamp)).sort((a,b)=>a.timestamp-b.timestamp)){const c=l.coords,p={lat:c.latitude,lon:c.longitude,time:l.timestamp,accuracy:c.accuracy};if(Number.isFinite(c.altitude))p.alt=c.altitude;if(p.time<d.runningSince||p.time<=(d.lastFix||0)||p.time<=(d.points.at(-1)?.time||0)||p.time>Date.now()+60000)continue;if(Number.isFinite(p.accuracy)&&p.accuracy<=40){if(d.lastFix&&p.time-d.lastFix>15000)d.newSegment=true;d.lastFix=p.time;d.error=""}if(d.autoPause&&Number.isFinite(c.accuracy)&&c.accuracy<=25&&Number.isFinite(c.speed)&&c.speed>=0){
 const moving=c.speed>=0.65;
 if(!moving){if(!d.stationarySince)d.stationarySince=p.time;if(!d.autoPausedAt&&p.time-d.stationarySince>=10000)d.autoPausedAt=Math.max(d.runningSince,d.stationarySince);}
 else {d.stationarySince=0;if(d.autoPausedAt){d.elapsed=elapsed(d,p.time);d.runningSince=p.time;d.autoPausedAt=0;d.newSegment=true;}}
 }d.accuracy=p.accuracy;if(d.autoPausedAt)continue;const outcome=acceptFix(d.newSegment?null:d.points.at(-1),p,d.type);if(outcome==='start'||outcome==='move'){if(outcome==='start')p.segment=true;
p.lat=+p.lat.toFixed(6);p.lon=+p.lon.toFixed(6);p.accuracy=Math.round(p.accuracy);if(Number.isFinite(p.alt))p.alt=Math.round(p.alt);
if(elapsed(d,p.time)>=86400000||(d.pointOffset||0)+d.points.length>=12000){d.elapsed=Math.min(86400000,elapsed(d,p.time));d.runningSince=0;d.limit=true;break}d.points.push(p);d.newSegment=false}}return d}
export function payload(d){if(d.runningSince||d.points.length<2||routeStats(d.points).distance<=0||d.elapsed<1000||d.elapsed>86400000)throw Error('Pause and record a valid moving activity of under 24 hours before saving.');return {sessionId:d.id,data:{title:d.title||d.type+' activity',type:d.type,date:d.date,distance:routeStats(d.points).distance,minutes:d.elapsed/60000,steps:0,route:JSON.stringify(d.points),source:'GPS',notes:d.notes||''}}}
// Validate Android Intl output before passing it into strict calendar calculations.
export function day(zone,now=new Date()){
 try{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone||'UTC',calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const vals=['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value);
  if(vals.every(v=>typeof v==='string'&&/^\d+$/.test(v))){
   const candidate=vals.map((v,i)=>v.padStart(i===0?4:2,'0')).join('-');
   if(validDate(candidate))return candidate;
  }
 }catch{}
 // Use the same instant, with UTC as the known-valid fallback.
 return now.toISOString().slice(0,10);
}
