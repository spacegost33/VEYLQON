import test from 'node:test';
import assert from 'node:assert/strict';
import {distanceMetadata,addDistanceMetadata,hasDistanceMetadata,workoutNotification} from '../src/workout-notification-model.js';
import {routeStats,paceText,durationText} from '../src/activity-model.js';
import {ingest,elapsed} from '../src/recorder-model.js';
const p=(time,longitude,segment=false)=>({time,lat:12,lon:longitude,accuracy:5,segment});
const points=[p(1000,77,true),p(2000,77.0001),p(3000,77.0002),p(9000,78,true),p(11000,78.0001),p(12000,78.0002)];
test('incremental accepted GPS batches exactly match full route distance and gaps',()=>{
 const first=distanceMetadata({},points.slice(0,3));
 const second=addDistanceMetadata(first.distanceKm,points.slice(2),2);
 assert.equal(second.distancePointCount,points.length);
 assert.ok(Math.abs(second.distanceKm-routeStats(points).distance)<1e-12);
 assert.ok(hasDistanceMetadata(second,points.length));
});
test('empty and legacy drafts use real GPS fixes, not fake pace',()=>{
 assert.equal(workoutNotification({type:'Run',runningSince:1000,elapsed:0,points:[]},1000).body,'0.00 km · — avg pace · 0:00');
 const d={type:'Run',runningSince:1000,elapsed:0,lastFix:12000,points};
 const n=workoutNotification(d,13000),km=routeStats(points).distance;
 assert.equal(n.body,km.toFixed(2)+' km · '+paceText(elapsed(d,13000)/60000,km).replace(' /km','/km')+' avg pace · '+durationText(elapsed(d,13000)));
 assert.equal(n.ticking,true);
});
test('auto-paused workout notification freezes elapsed time',()=>{
 const d={type:'Run',runningSince:1000,autoPausedAt:7000,elapsed:0,distanceKm:.1,lastFix:8000};
 const a=workoutNotification(d,10000),b=workoutNotification(d,12000);
 assert.equal(a.elapsedMs,6000);assert.equal(a.elapsedMs,b.elapsedMs);assert.equal(a.body,b.body);assert.equal(a.ticking,false);assert.match(a.title,/paused/);
});
test('GPS waiting and stopped/limited/submitted state do not invent fixes',()=>{
 const d={type:'Run',runningSince:1000,elapsed:0,lastFix:1000,distanceKm:.5};
 assert.match(workoutNotification(d,20000).body,/0\.50 km.*Waiting for GPS/);
 assert.equal(workoutNotification({...d,runningSince:0}),null);
 assert.equal(workoutNotification({...d,limit:true}),null);assert.equal(workoutNotification({...d,submitted:true}),null);
});
test('distance metadata composes the recorder’s actual filtered fixes',()=>{
 const fix=(timestamp,longitude,accuracy=5)=>({timestamp,coords:{latitude:12,longitude,accuracy}});
 const d={type:'Run',runningSince:1000,elapsed:0,newSegment:true,points:[]};
 ingest(d,[fix(1000,77,90),fix(2000,77),fix(2000,77.001),fix(12000,77.0002)]);
 const meta=distanceMetadata(d); assert.equal(meta.distancePointCount,2);
 const window={...d,points:[d.points.at(-1)],pointOffset:1};
 ingest(window,[fix(22000,77.0004)]);
 const a=addDistanceMetadata(meta.distanceKm,window.points,1);
 const full=d.points.concat(window.points.slice(1));
 assert.ok(Math.abs(a.distanceKm-routeStats(full).distance)<1e-12);
});
