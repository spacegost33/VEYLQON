import test from 'node:test';import assert from 'node:assert/strict';import {recentTraining} from '../src/mineral-model.mjs';
test('training overview excludes future, deleted and old activities and computes actual values',()=>{
 const a=recentTraining([{date:'2026-12-22',distance:3.5,minutes:20},{date:'2026-12-16',distance:6.5,minutes:40},{date:'2026-12-15',distance:99},{date:'2026-12-23',distance:99},{date:'2026-12-22',distance:99,deleted:true}], '2026-12-22');
 assert.equal(a.distance,10);assert.equal(a.minutes,60);assert.equal(a.count,2);assert.equal(a.days.length,7);assert.equal(a.days[0].km,6.5);assert.equal(a.days[6].km,3.5);
});
test('empty overview is zero and never fabricates workouts',()=>{const a=recentTraining([],'2026-12-22');assert.equal(a.count,0);assert.equal(a.distance,0);assert.ok(a.days.every(d=>d.km===0));});
