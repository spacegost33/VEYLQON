import {test} from 'node:test';
import assert from 'node:assert/strict';
import {airIntent, invokeAir, controlAirRun} from '../src/air-core.mjs';

test('AIR accepts complete run commands and never routes mixed, negative, or partial instructions',()=>{
 for(const text of ['Hey AIR, record running.', 'start my run', 'record running activity', 'Hey A I R, start recording my run!', 'Please record my run'])
  assert.equal(airIntent(text),'health.run.start',text);
 assert.equal(airIntent('Hey AIR, pause my run'),'health.run.pause');
 assert.equal(airIntent('resume my run'),'health.run.resume');
 assert.equal(airIntent('talk to coach'),'health.coach.open');
 for(const x of ['Don’t start my run','start my run and send an email','delete all workouts','Should I start my run?','Hey AIR', 'record my cycle'])
  assert.equal(airIntent(x),null,x);
});
test('AIR denies actions by default, and Health grants do not unlock another service',async()=>{
 let calls=0;
 const id='health.run.start', f=()=>++calls;
 const handlers={[id]:f,'store.order':f};
 for(const [action,account,grants] of [[id,null,[id]],[id,'one',[]],[id,'one',['life.createTask']],['store.order','one',['health.recordWorkout','store.order']]])
  await assert.rejects(invokeAir(action,{account,grants:new Set(grants),handlers}));
 assert.equal(calls,0);
 assert.equal(await invokeAir(id,{account:'one',grants:new Set(['health.recordWorkout']),handlers}),1);
});
function fixture(initial=null){
 let draft=initial, starts=0, stops=0, opens=0;
 return {read:()=>draft, start:async()=>{starts++;draft={type:'Run',runningSince:1}}, stop:async()=>{stops++;draft={...draft,runningSince:0}}, showTrack:()=>opens++, counts:()=>[starts,stops,opens]};
}
test('Recording is announced only after the existing recorder reports a running run',async()=>{
 const f=fixture();
 assert.match(await controlAirRun('start',f),/recording started.*Waiting for a GPS fix/);
 assert.match(await controlAirRun('start',f),/already recording/);
 assert.equal(await controlAirRun('pause',f),'Run paused.');
 assert.match(await controlAirRun('resume',f),/resumed/);
 assert.deepEqual(f.counts(),[2,1,4]);
 const missing=fixture();missing.start=async()=>{};
 await assert.rejects(controlAirRun('start',missing),/did not start/);
 assert.equal(missing.counts()[2],0);
 missing.start=async()=>{throw Error('Allow precise location')};
 await assert.rejects(controlAirRun('start',missing),/Allow precise location/);
 assert.equal(missing.counts()[2],0);
});
test('Starting, pausing and resuming never overwrite or stop a different or finished activity',async()=>{
 for(const d of [{type:'Cycle',runningSince:1},{type:'Run',finished:true},{type:'Run',submitted:true}]){
  const f=fixture(d);
  for(const action of ['start','pause','resume'])await assert.rejects(controlAirRun(action,f));
  assert.deepEqual(f.counts(),[0,0,0]);
 }
 const paused=fixture({type:'Run',runningSince:0});
 await assert.rejects(controlAirRun('start',paused),/paused run/);
 assert.deepEqual(paused.counts(),[0,0,0]);
});
