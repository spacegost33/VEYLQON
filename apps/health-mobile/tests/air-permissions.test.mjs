import test from 'node:test';
import assert from 'node:assert/strict';
import {airPermissionKey,airPermissionRecord,updateAirPermission} from '../src/air-permissions.mjs';
import {invokeAir} from '../src/air-core.mjs';
test('AIR grants are purpose limited, opt in, and default denied',()=>{
  assert.deepEqual(airPermissionRecord({workout:'true',cloud:1,unknown:true}),{microphone:false,networkSpeech:false,workout:false,otherActivity:false,cloud:false,modelCloud:false});
  assert.deepEqual(updateAirPermission({},'workout',true),{microphone:false,networkSpeech:false,workout:true,otherActivity:false,cloud:false,modelCloud:false});
  assert.throws(()=>updateAirPermission({},'location',true));
});
test('AIR permissions are isolated across accounts and beta/production origins',()=>{
  const beta='https://veylqon-beta-api.example',prod='https://veylqon-api.example';
  assert.notEqual(airPermissionKey(beta,'a'),airPermissionKey(beta,'b'));
  assert.notEqual(airPermissionKey(beta,'a'),airPermissionKey(prod,'a'));
  assert.equal(airPermissionKey(beta,null),null);
  assert.equal(updateAirPermission({workout:true},'workout',false).workout,false);
});
test('Saved model and voice permissions alone never authorize a workout',async()=>{
  let called=0;
  await assert.rejects(()=>invokeAir('health.run.start',{account:'a',grants:new Set(['cloud','microphone']),handlers:{'health.run.start':()=>{called++;}}}));
  assert.equal(called,0);
});
import {airIntent} from '../src/air-core.mjs';
test('Navigation and finishing commands are explicitly routed, without accidental action on negation',()=>{
 assert.equal(airIntent('show my progress'),'health.progress.open');
 assert.equal(airIntent('open messages'),'health.messages.open');
 assert.equal(airIntent('finish my run'),'health.run.finish');
 assert.equal(airIntent('do not finish my run'),null);
});
test('navigation does not imply workout permission, finish still needs the workout grant',async()=>{
 assert.equal(await invokeAir('health.feed.open',{account:'a',grants:new Set(),handlers:{'health.feed.open':()=>true}}),true);
 await assert.rejects(()=>invokeAir('health.run.finish',{account:'a',grants:new Set(),handlers:{'health.run.finish':()=>true}}));
});
