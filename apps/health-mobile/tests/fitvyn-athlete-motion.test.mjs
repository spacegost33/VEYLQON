import test from 'node:test';
import assert from 'node:assert/strict';
import {athleteRig,athleteMotionMode,athleteSize,celebrationRig} from '../src/fitvyn-athlete-model.mjs';
test('running and walking use different pace and joint trajectories with a seamless cycle',()=>{
 const run=athleteRig('Run'),walk=athleteRig('Walk');
 assert.ok(run.duration<walk.duration);assert.notDeepEqual(run.hip,walk.hip);assert.notDeepEqual(run.knee,walk.knee);
 assert.ok(Math.max(...run.knee)>Math.max(...walk.knee));assert.ok(run.lean>walk.lean);
 for(const g of [run,walk,athleteRig('Hike')])for(const k of ['hip','knee','shoulder','elbow','farHip','farKnee','farShoulder','farElbow','bob']){
  assert.equal(g[k].length,g.phase.length);assert.equal(g[k][0],g[k].at(-1));assert.ok(g[k].every(Number.isFinite));
 }
 assert.equal(run.farHip[0],run.hip[4]);assert.equal(athleteRig('Swim'),null);
});
test('gait runs only with active foreground, visible and motion permitted',()=>{
 const base={sport:'Run',active:true,reduceMotion:false,foreground:true,visible:true};
 assert.equal(athleteMotionMode(base),'gait');
 for(const x of [{active:false},{reduceMotion:true},{foreground:false},{visible:false},{sport:'Cycle'}])assert.equal(athleteMotionMode({...base,...x}),'rest');
});
test('completion uses bounded celebration pose or static accessible fallback',()=>{
 assert.equal(athleteMotionMode({celebration:true,foreground:true,reduceMotion:false}),'celebration');
 assert.equal(athleteMotionMode({celebration:true,foreground:false,reduceMotion:false}),'celebration-static');
 assert.equal(athleteMotionMode({celebration:true,foreground:true,reduceMotion:true}),'celebration-static');
 assert.equal(celebrationRig.bob[0],0);assert.equal(celebrationRig.bob.at(-1),0);
 assert.ok(celebrationRig.nearShoulder.at(-1)<-90&&celebrationRig.farShoulder.at(-1)>90);
 assert.equal(athleteSize(0),36);assert.equal(athleteSize(999),220);assert.equal(athleteSize(NaN),112);
});
