import test from 'node:test';
import assert from 'node:assert/strict';
import {athleteCanAppearInSearch,athleteSafeSettings} from '../server/products/health/athletes.js';
test('athlete discovery is opt-in and requires a public profile',()=>{
 assert.equal(athleteCanAppearInSearch({visibility:'Public'},undefined),false);
 assert.equal(athleteCanAppearInSearch({visibility:'Public'},{discoverable:false}),false);
 assert.equal(athleteCanAppearInSearch({visibility:'Only Me'},{discoverable:true}),false);
 assert.equal(athleteCanAppearInSearch({visibility:'Followers'},{discoverable:true}),false);
 assert.equal(athleteCanAppearInSearch({visibility:'Public'},{discoverable:true}),true);
});
test('invalid and missing privacy JSON fail closed',()=>{
 for(const value of [undefined,'','null','[]','{"discoverable":false}','{"discoverable":"true"}']){
  const settings=athleteSafeSettings(value);
  assert.notEqual(settings.discoverable,true);
 }
 assert.equal(athleteSafeSettings('{"discoverable":true}').discoverable,true);
});
