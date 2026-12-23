import test from 'node:test';
import assert from 'node:assert/strict';
import {healthAirReview} from '../src/air-health-review.mjs';
test('cross-app workout link opens a fixed review transcript, not arbitrary commands',()=>{
 assert.equal(healthAirReview('novahealth://air?review=run.start'),'record my run');
 assert.equal(healthAirReview('novahealth://air?review=run.pause'),'pause my run');
 assert.equal(healthAirReview('novahealth://air?review=run.resume'),'resume my run');
 assert.equal(healthAirReview('novahealth://air?review=run.finish'),'finish my run');
 for(const url of ['novahealth://air?review=run.start&force=true','novahealth://air?review=send.message','novahealth://air?review=run.start%20','https://other.test/?review=run.start','novahealth://air?review=RUN.START'])assert.equal(healthAirReview(url),'');
});
