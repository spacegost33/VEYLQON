import test from 'node:test';
import assert from 'node:assert/strict';
import {ingest} from '../src/recorder-model.js';
import {routeStats,routePoints} from '../src/activity-model.js';
test('reconnecting after a GPS outage never joins the gap',()=>{
 const d={runningSince:1000,elapsed:0,type:'Run',points:[]};
 const f=(timestamp,longitude)=>({timestamp,coords:{latitude:12,longitude,accuracy:5}});
 ingest(d,[f(2000,77),f(6000,77.0001),f(26000,77.001),f(30000,77.0011)]);
 assert.equal(d.points[2].segment,true);assert.ok(routeStats(d.points).distance<.03);assert.equal(d.runningSince,1000)
});
test('longer than 4000 points preserved',()=>assert.equal(routePoints(Array.from({length:5000},(_,i)=>({lat:12,lon:77,time:i+1}))).length,5000))
