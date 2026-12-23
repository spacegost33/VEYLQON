import test from 'node:test';
import assert from 'node:assert/strict';
import {lumenPhase,lumenTarget,lumenFrame,lumenGreeting} from '../src/lumen-state.mjs';
test('Lumen closes only at rest; active minimized turns stay open',()=>{
 assert.equal(lumenPhase({minimized:true}),'rest');
 assert.equal(lumenTarget('rest'),0);
 for(const state of ['listening','busy','speaking','greeting','dialog']){
  const phase=lumenPhase({minimized:true,[state]:true});
  assert.equal(lumenTarget(phase),6);
 }
});
test('wake opens Lumen and speech animates mouth, not permission',()=>{
 assert.equal(lumenPhase({greeting:true,listening:true}),'speaking');
 assert.equal(lumenFrame(2,'speaking',true),2);
 assert.equal(lumenFrame(6,'speaking',true),7);
 assert.equal(lumenFrame(6,'speaking',false),6);
 assert.equal(lumenFrame(6,'thinking'),8);
 assert.equal(lumenFrame(0,'rest'),0);
 assert.equal(lumenGreeting('en'),"Hello, sir. I'm listening.");
 assert.notEqual(lumenGreeting('kn'),lumenGreeting('hi'));
});
