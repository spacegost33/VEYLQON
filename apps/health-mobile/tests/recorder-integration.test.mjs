import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {ingest,elapsed} from '../src/recorder-model.js';
import {routeStats} from '../src/activity-model.js';
import {distanceMetadata,hasDistanceMetadata,addDistanceMetadata,workoutNotification} from '../src/workout-notification-model.js';

// Run the real recorder entry points with in-memory SQLite and deterministic
// Expo task callbacks. Only platform IO (Android, GPS, clock) is mocked.
function fixture(){
 const db=new DatabaseSync(':memory:');
 const dbAdapter={
  execSync(sql){db.exec(sql)},
  getFirstSync(sql,...args){return db.prepare(sql).get(...args)},
  getAllSync(sql,...args){return db.prepare(sql).all(...args)},
  runSync(sql,...args){return db.prepare(sql).run(...args)},
  withTransactionSync(fn){db.exec('BEGIN');try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}
 };
 let now=Date.now()-40000,task=null,registered=false;const notifications=[];
 const location={
  Accuracy:{High:3}, hasServicesEnabledAsync:async()=>true,
  getForegroundPermissionsAsync:async()=>({granted:true,android:{accuracy:'fine'}}),getBackgroundPermissionsAsync:async()=>({granted:true}),
  hasStartedLocationUpdatesAsync:async()=>registered,
  startLocationUpdatesAsync:async()=>{registered=true}, stopLocationUpdatesAsync:async()=>{registered=false}
 };
 let script=fs.readFileSync(new URL('../src/recorder.js',import.meta.url),'utf8')
  .split('\n').filter(line=>!line.startsWith('import ')).join('\n')
  .replace(/\bexport (?=(?:async )?function )/g,'');
 const compile=new Function('AppState','Platform','NativeModules','SQLite','Location','TaskManager','Crypto','ingest','elapsed',
  'distanceMetadata','hasDistanceMetadata','addDistanceMetadata','workoutNotification','Date',script+'\nreturn {start,stop,draft,recover,remove,probe};');
 const api=compile({currentState:'active'},{OS:'android'},{NovaWorkoutNotification:{update(...args){notifications.push(args);return Promise.resolve(true)}}},
  {openDatabaseSync:()=>dbAdapter},location,{defineTask(_name,fn){task=fn},isAvailableAsync:async()=>true},{randomUUID:()=> 'test-draft'},ingest,elapsed,
  distanceMetadata,hasDistanceMetadata,addDistanceMetadata,workoutNotification,{now:()=>now});
 return {db,api,location,notifications,fix(delta,longitude,accuracy=5,speed=1){
   return {timestamp:now+delta,coords:{latitude:12,longitude,accuracy,speed}}
  },advance(ms){now+=ms},callback(locations,error){task({data:{locations},error})},isRegistered(){return registered},killTask(){registered=false},close(){db.close()}};
}
test('start persists draft before GPS callback, live metrics and stop use same committed fixes',async()=>{
 const h=fixture();try{
  h.location.startLocationUpdatesAsync=async()=>{
   assert.ok(h.api.draft('owner').runningSince);
   assert.equal(h.db.prepare('SELECT owner FROM active WHERE slot=1').get().owner,'owner');
   h.callback([h.fix(1000,77),h.fix(10000,77.0002)])
  };
  await h.api.start('owner','Run','2026-12-23');
  const d=h.api.draft('owner');assert.equal(d.points.length,2);
  assert.ok(Math.abs(d.distanceKm-routeStats(d.points).distance)<1e-12);
  h.advance(11000);await h.api.probe('owner',h.api.draft('owner'));
  assert.match(h.notifications.at(-1)[1],new RegExp(d.distanceKm.toFixed(2).replace('.','\\.')+' km'));
  assert.ok(h.notifications.at(-1)[2]>0);
  await h.api.stop('owner');
  h.callback([h.fix(1000,77.0004)]);
  assert.equal(h.api.draft('owner').points.length,2);
  assert.equal(h.api.draft('owner').runningSince,0);
  assert.equal(h.db.prepare('SELECT owner FROM active WHERE slot=1').get(),undefined);
 }finally{h.close();}
});
test('after process death, recovery pauses at the last measured fix rather than adding downtime',async()=>{
 const h=fixture();try{
  await h.api.start('owner','Run','2026-12-23');h.callback([h.fix(1000,77),h.fix(10000,77.0002)]);
  const old=h.api.draft('owner');h.killTask();h.advance(600000);
  const recovered=await h.api.recover('owner');
  assert.equal(recovered.runningSince,0);assert.equal(recovered.elapsed,elapsed(old,old.lastFix));
  assert.deepEqual(recovered.points,old.points);assert.equal(recovered.distanceKm,old.distanceKm);
 }finally{h.close();}
});
test('failed GPS startup keeps measured fixes and clears the active slot',async()=>{
 const h=fixture();try{
  h.location.startLocationUpdatesAsync=async()=>{h.callback([h.fix(1000,77),h.fix(10000,77.0002)]);throw Error('test driver failure')};
  await assert.rejects(h.api.start('owner','Run','2026-12-23'),/Unable to start GPS recording/);
  const d=h.api.draft('owner');assert.equal(d.points.length,2);assert.equal(d.runningSince,0);assert.ok(d.distanceKm>0);
  assert.equal(h.db.prepare('SELECT owner FROM active WHERE slot=1').get(),undefined);
 }finally{h.close();}
});
test('legacy metadata is derived once and later batches retain exact distance',async()=>{
 const h=fixture();try{
  await h.api.start('owner','Run','2026-12-23');h.callback([h.fix(1000,77),h.fix(10000,77.0002)]);
  const row=JSON.parse(h.db.prepare('SELECT data FROM drafts WHERE owner=?').get('owner').data);
  delete row.distanceKm;delete row.distancePointCount;
  h.db.prepare('UPDATE drafts SET data=? WHERE owner=?').run(JSON.stringify(row),'owner');
  h.advance(10000);h.callback([h.fix(10000,77.0004)]);
  const d=h.api.draft('owner');assert.equal(d.points.length,3);
  assert.ok(Math.abs(d.distanceKm-routeStats(d.points).distance)<1e-12);assert.equal(d.distancePointCount,3);
 }finally{h.close();}
});
test('sport subtype label persists before GPS registration and survives recovery',async()=>{
 const h=fixture();try{
  h.location.startLocationUpdatesAsync=async()=>{assert.equal(h.api.draft('owner').sportLabel,'Trail Run');h.callback([h.fix(1000,77),h.fix(10000,77.0002)])};
  await h.api.start('owner','Run','2026-12-23',{sportLabel:'Trail Run'});
  assert.equal(h.api.draft('owner').type,'Run');assert.equal(h.api.draft('owner').sportLabel,'Trail Run');
  h.killTask();h.advance(100000);const recovered=await h.api.recover('owner');
  assert.equal(recovered.sportLabel,'Trail Run');assert.equal(recovered.type,'Run');assert.equal(recovered.runningSince,0);
 }finally{h.close()}
});
