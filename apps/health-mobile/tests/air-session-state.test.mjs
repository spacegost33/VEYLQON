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

import {startVoiceConversation,nextVoiceConversation,airSleepCommand,AIR_CONVERSATION_IDLE_MS,AIR_CONVERSATION_MAX_MS,AIR_CONVERSATION_MAX_TURNS} from '../src/air-session-state.mjs';
test('automatic follow-up starts after each completed spoken reply and keeps wake microphone disabled',()=>{
 const now=1000, options={now:2000,rememberedMicrophone:true,active:true,spoken:true};
 const session=startVoiceConversation(3,'',now);
 assert.equal(session.capture,1);
 assert.equal(wakeReady({conversation:true}),false);
 const follow=nextVoiceConversation(session,options);
 assert.deepEqual(follow,{...session,capture:2,turns:1});
 const another=nextVoiceConversation(follow,{...options,now:3000});
 assert.equal(another.capture,3);assert.equal(another.turns,2);
 assert.equal(wakeReady({conversation:false,minimized:true}),true);
});
test('native initial transcript starts no extra mic before its reply; continuation can start one later',()=>{
 const s=startVoiceConversation(4,'what time',1000);assert.equal(s.capture,0);
 assert.equal(nextVoiceConversation(s,{now:2000,rememberedMicrophone:true,active:true,spoken:true}).capture,1);
 assert.equal(startVoiceConversation(0),null);
});
test('a follow-up cannot silently renew one-time consent or run after failed speech/background',()=>{
 const s=startVoiceConversation(3,'',1000),base={now:2000,rememberedMicrophone:true,active:true,spoken:true};
 for(const key of ['rememberedMicrophone','active','spoken'])assert.equal(nextVoiceConversation(s,{...base,[key]:false}),null,key);
 assert.equal(nextVoiceConversation(s,{...base,now:1000+AIR_CONVERSATION_MAX_MS}),null);
});
test('hard cap and idle timeout are bounded without permanent continuous capture',()=>{
 assert.equal(AIR_CONVERSATION_IDLE_MS,15000);
 let s=startVoiceConversation(2,'',1000);
 for(let i=1;i<AIR_CONVERSATION_MAX_TURNS;i++){
  s=nextVoiceConversation(s,{now:1000+i*500,rememberedMicrophone:true,active:true,spoken:true});
  assert.equal(s.turns,i);
 }
 assert.equal(nextVoiceConversation(s,{now:8000,rememberedMicrophone:true,active:true,spoken:true}),null);
});
test('only explicit sleep/stop-listening phrases end a voice session, not workout or sleep requests',()=>{
 for(const phrase of ['go to sleep','Go to sleep AIR.','AIR sleep now','please stop listening','that’s all','end this conversation','ಮಲಗು','सो जाओ'])assert.equal(airSleepCommand(phrase),true,phrase);
 for(const phrase of ['stop my run','how did I sleep','open sleep history','sleep schedule','turn off notifications','please stop recording'])assert.equal(airSleepCommand(phrase),false,phrase);
});
