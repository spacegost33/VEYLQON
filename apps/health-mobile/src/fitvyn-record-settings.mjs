import {routeStats,paceText,validPoint} from './activity-model.js';
export const METRICS=Object.freeze(['Elapsed Time','Distance','Avg Pace','Current Pace','Elevation']);
export const DEFAULT_RECORD_SETTINGS=Object.freeze({autoPause:false,countdown:3,metrics:Object.freeze(['Elapsed Time','Distance','Avg Pace','Elevation'])});
export function recordSettings(value={},prior=DEFAULT_RECORD_SETTINGS){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid recording settings.');
 if(Object.keys(value).some(k=>!['autoPause','countdown','metrics'].includes(k)))throw Error('Unknown recording setting.');
 const next={...prior,...value};
 if(typeof next.autoPause!=='boolean'||![0,3,5].includes(next.countdown)||!Array.isArray(next.metrics)||next.metrics.length<1||next.metrics.length>4||next.metrics[0]!=='Elapsed Time'||new Set(next.metrics).size!==next.metrics.length||next.metrics.some(m=>!METRICS.includes(m)))throw Error('Choose valid recording metrics and countdown.');
 return {...next,metrics:[...next.metrics]};
}
export function recentPace(points,now=Date.now(),{running=true,paused=false}={}){
 if(!running||paused||!Array.isArray(points)||points.length<2)return '—';
 const end=points.at(-1);if(!validPoint(end)||now-end.time>15000||end.time>now+1000)return '—';
 let start=points.length-1;
 while(start>0&&!points[start].segment&&validPoint(points[start-1])&&end.time-points[start-1].time<=30000)start--;
 if(start===points.length-1)return '—';const stats=routeStats(points.slice(start));
 if(stats.distance<.01||stats.seconds<2)return '—';
 return paceText(stats.seconds/60,stats.distance);
}
