import test from 'node:test';
import assert from 'node:assert/strict';
import {healthAirReview} from '../src/air-health-review.mjs';
import {parseHealthWorkoutCommand,healthWorkoutId} from '../src/health-air-activity.mjs';

test('cross-app workout links expose only fixed review transcripts for four named activities',()=>{
 for(const sport of ['run','walk','cycle','hike']){
  for(const phase of ['start','pause','resume','finish']){
   const verb=phase==='start'?'record':phase;
   const transcript=healthAirReview('novahealth://air?review='+sport+'.'+phase);
   assert.equal(transcript,verb+' my '+sport);
   const parsed=parseHealthWorkoutCommand(transcript);
   assert.equal(parsed.phase,phase);
   assert.equal(parsed.sport,sport[0].toUpperCase()+sport.slice(1));
   assert.equal(healthWorkoutId(parsed),'health.'+(sport==='run'?'run':'activity')+'.'+phase);
  }
 }
 for(const url of ['novahealth://air?review=run.start&force=true','novahealth://air?review=send.message','novahealth://air?review=run.start%20','https://other.test/?review=run.start','novahealth://air?review=RUN.START','novahealth://air?review=walk.start%26force=true','novahealth://air?review=walk.start#anything','novahealth://air?review=walk.start&review=run.finish','novahealth://air?review=swim.start'])assert.equal(healthAirReview(url),'');
});
