import {routePoints,routeStats,paceText} from './activity-model.js';
// Read-only local analysis: never uploads coordinates or claims GPS verification.
export function inspectRoute(raw){
 const points=routePoints(raw);
 if(points.length<2)return {available:false,points:points.length,segments:0,distanceKm:0,movingSeconds:0,splits:[],bounds:null,quality:'No usable route'};
 const stats=routeStats(points);let segments=0,gaps=0,minLat=90,maxLat=-90,minLon=180,maxLon=-180;
 for(let i=0;i<points.length;i++){const p=points[i];minLat=Math.min(minLat,p.lat);maxLat=Math.max(maxLat,p.lat);minLon=Math.min(minLon,p.lon);maxLon=Math.max(maxLon,p.lon);if(i===0||p.segment)segments++;if(i>0&&p.segment)gaps++}
 return {available:stats.distance>0,points:points.length,segments,gaps,distanceKm:stats.distance,movingSeconds:stats.seconds,ascentM:stats.gain,movingPace:paceText(stats.seconds/60,stats.distance),splits:stats.splits.map((seconds,index)=>({km:index+1,seconds,pace:paceText(seconds/60,1)})),bounds:{minLat,maxLat,minLon,maxLon},quality:stats.distance<=0?'No measurable movement':gaps?'Contains recording pauses':'Continuous recorded track'};
}
export function elapsedPace(minutes,km){return paceText(minutes,km)}
