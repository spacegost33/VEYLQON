import test from 'node:test';import assert from 'node:assert/strict';
import {inspectRoute,elapsedPace} from '../src/route-insights.js';
const p=(lon,time,segment=false)=>({lat:12,lon,time,segment});
test('missing and malformed route never crashes analysis',()=>{for(const x of [null,'broken','{}',[],[p(77,1000)]])assert.equal(inspectRoute(x).available,false)});
test('continuous route reports distance, bounds and moving time',()=>{const r=inspectRoute([p(77,1000),p(77.01,301000)]);assert.equal(r.available,true);assert.equal(r.segments,1);assert.ok(r.distanceKm>1);assert.equal(r.movingSeconds,300);assert.equal(r.bounds.minLon,77)});
test('pause excludes teleport and reports separate segment',()=>{const r=inspectRoute([p(77,1000),p(77.001,61000),p(78,361000,true),p(78.001,421000)]);assert.equal(r.segments,2);assert.equal(r.gaps,1);assert.ok(r.distanceKm<1);assert.equal(r.movingSeconds,120)});
test('elapsed pace uses total elapsed time',()=>assert.equal(elapsedPace(60,10),'6:00 /km'));
test('oversized route rejected',()=>assert.equal(inspectRoute(Array.from({length:12001},(_,i)=>p(77+i*.000001,1000+i*1000))).available,false));
