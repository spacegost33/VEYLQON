import test from 'node:test';
import assert from 'node:assert/strict';
import {wakeReady,wakeTranscript,automaticMic} from '../src/air-session-state.mjs';
test('a minimized conversation allows wake only once every live operation ends',()=>{
  const idle={minimized:true};assert.equal(wakeReady(idle),true);assert.equal(wakeReady({minimized:false}),true);
  for(const flag of ['busy','listening','speaking','settings','dialog','pending'])assert.equal(wakeReady({...idle,[flag]:true}),false,flag);
});
test('a one-time native voice handoff does not start a second microphone turn',()=>{
  assert.equal(wakeTranscript({transcript:' record my run '}),'record my run');
  assert.equal(automaticMic(5,wakeTranscript({transcript:'record my run'})),false);
  assert.equal(automaticMic(5,wakeTranscript(true)),true);
  assert.equal(automaticMic(0,''),false);
  assert.equal(wakeTranscript({transcript:123}),'');assert.equal(wakeTranscript({transcript:'x'.repeat(1400)}).length,1200);
});
import {uncertainVoice} from '../src/air-session-state.mjs';
test('voice confidence is conservative without treating unknown scores as confidence',()=>{
  assert.equal(uncertainVoice([{transcript:'start my run',confidence:.52}]),true);
  assert.equal(uncertainVoice([{transcript:'start my run',confidence:.91},{transcript:'stop my run',confidence:.88}]),true);
  assert.equal(uncertainVoice([{transcript:'Start my run.',confidence:.91},{transcript:'start my run',confidence:.89}]),false);
  assert.equal(uncertainVoice([{transcript:'start my run',confidence:.91},{transcript:'stop my run',confidence:.2}]),false);
  assert.equal(uncertainVoice([{transcript:'start my run',confidence:-1}]),false);
});
