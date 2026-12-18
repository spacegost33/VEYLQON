import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeAthleteProfile} from '../server/products/health/athletes.js';
test('athlete profile normalizes safe public fields',()=>{
 const x=normalizeAthleteProfile({bio:'x'.repeat(400),city:' Bengaluru ',visibility:'Public',show_level:false});
 assert.equal(x.bio.length,280);assert.equal(x.city,'Bengaluru');assert.equal(x.show_level,0);
});
test('athlete visibility and level controls are validated',()=>{
 assert.throws(()=>normalizeAthleteProfile({visibility:'Everyone',show_level:true}));
 assert.throws(()=>normalizeAthleteProfile({visibility:'Only Me',show_level:'false'}));
 assert.equal(normalizeAthleteProfile({visibility:'Followers',show_level:true}).show_level,1);
});
