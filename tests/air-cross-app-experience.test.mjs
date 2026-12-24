import test from 'node:test';
import assert from 'node:assert/strict';
import {naturalRequest,offlineClarification} from '../apps/air-mobile/src/air-natural.mjs';
import {healthReview} from '../apps/air-mobile/src/standalone-model.mjs';
import {healthAirReview} from '../apps/health-mobile/src/air-health-review.mjs';
import {parseHealthWorkoutCommand} from '../apps/health-mobile/src/health-air-activity.mjs';
import {readFileSync} from 'node:fs';

test('natural cross-app workout requests use the same fixed reviewed action contract on AIR and Health',()=>{
 for(const [sport,spoken] of [['run','running'],['walk','walking'],['cycle','cycling'],['hike','hiking']]){
  for(const phase of ['start','pause','resume','finish']){
   const phrase='Could you '+phase+' my '+spoken+' activity, please?';
   // Run uses its existing trained/local parser; explicit supported workout
   // forms normalize using the fixed aliases, not free-form model output.
   const result=naturalRequest(phrase);
   assert.equal(result.kind,'command');
   const reviewed=healthReview(result.text);
   assert.ok(reviewed,phrase);
   assert.equal(reviewed.review,sport+'.'+phase);
   const mapped=healthAirReview('novahealth://air?review='+reviewed.review);
   const workout=parseHealthWorkoutCommand(mapped);
   assert.deepEqual({sport:workout.sport,phase:workout.phase},{sport:sport[0].toUpperCase()+sport.slice(1),phase});
  }
 }
 assert.equal(healthAirReview('novahealth://air?review=walk.start&force=true'),'');
 assert.equal(healthReview('record marun'),null);
 assert.equal(healthReview('start a workout'),null);
 assert.equal(healthReview('nanna walk start madu')?.review,'walk.start');
 assert.equal(healthReview('mera cycle record karo')?.review,'cycle.start');
 const panel=readFileSync(new URL('../apps/health-mobile/src/air-panel.js',import.meta.url),'utf8');
 assert.match(panel,/run\(initialTranscript,true,allowFollowUp\)/);
 assert.match(panel,/if\(inferred&&!await prompt\('action','Confirm action'/);
});

test('ordinary questions remain questions; uncertain speech and compound phone requests do not become workout commands',()=>{
 for(const q of ["Why don't plants grow well in darkness?",'What if I miss the bus?', 'Can you explain why this code does not work?']){
  const result=naturalRequest(q);
  assert.equal(result.kind,'command');
  assert.equal(result.text,q);
  assert.equal(healthReview(result.text),null);
 }
 for(const t of ['record marun','no, not a run','do not start my walk','Open Spotify and send a message']){
  const result=naturalRequest(t);
  assert.equal(result.kind,'clarify');
  assert.equal(result.text,undefined);
 }
 assert.notEqual(offlineClarification('something unclear',''),offlineClarification('something unclear','something unclear'));
});
