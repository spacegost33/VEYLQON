import {routeStats,paceText,durationText} from './activity-model.js';
import {elapsed} from './recorder-model.js';

// Persist distance once per accepted GPS batch rather than re-reading every route
// point for each foreground-service notification. Same accepted route and
// segment rules as the recording screen; never bridge a pause or GPS gap.
export function distanceMetadata(d,points=d.points||[]){
 return {distanceKm:routeStats(points).distance,distancePointCount:points.length};
}
export function hasDistanceMetadata(d,count){
 return Number.isFinite(d.distanceKm)&&d.distanceKm>=0&&d.distancePointCount===count;
}
export function addDistanceMetadata(previous,points,offset=0){
 return {distanceKm:previous+routeStats(points).distance,distancePointCount:offset+points.length};
}
export function workoutNotification(d,now=Date.now()){
 if(!d?.runningSince||d.submitted||d.limit)return null;
 const points=d.points||[];
 const km=Number.isFinite(d.distanceKm)&&d.distanceKm>=0?d.distanceKm:routeStats(points).distance;
 const ms=Math.min(86400000,elapsed(d,now));
 const paused=!!d.autoPausedAt;
 const stale=!!d.error||now-(d.lastFix||d.runningSince)>15000;
 const sport=['Run','Walk','Cycle','Hike','Workout','Swim'].includes(d.type)?d.type:'Activity';
 const pace=paceText(ms/60000,km).replace(' /km','/km');
 return {
  title:'VEYLQON Health · '+sport+(paused?' paused':''),
  body:km.toFixed(2)+' km · '+pace+' avg pace · '+durationText(ms)+(stale?' · Waiting for GPS':''),
  elapsedMs:ms,ticking:!paused
 };
}
