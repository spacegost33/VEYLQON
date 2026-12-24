import test from 'node:test';
import assert from 'node:assert/strict';
import {naturalRequest,offlineClarification} from '../src/air-natural.mjs';
import {healthReview} from '../src/standalone-model.mjs';
import {localAgentTool,lifeTaskCommand} from '../src/agent-tools.mjs';
import {parsePhoneCommand} from '../src/phone-controls.mjs';
const normalize=t=>naturalRequest(t).text;
test('polite natural requests remain explicit, scoped, and grounded in actual review actions',()=>{
 assert.equal(healthReview(normalize('Could you start tracking my morning jog?')).review,'run.start');
 for(const [phrase,review] of [['I want to record a walk','walk.start'],['start walking activity','walk.start'],['Could you pause my cycling?','cycle.pause'],['finish my hike','hike.finish']])assert.equal(healthReview(normalize(phrase)).review,review);
 assert.equal(parsePhoneCommand(normalize('can you open Spotify for me please')).app,'spotify');
 assert.equal(localAgentTool(normalize("what's 12 times 7?")).reply,'84');
 assert.equal(localAgentTool(normalize('what is twelve times seven')).reply,'84');
 assert.equal(parsePhoneCommand(normalize('set a timer for ten minutes')).seconds,600);
 for(const phrase of ['Could you set a timer for five minutes please?','Could you set a five-minute timer?', 'start a 5 minute timer','timer for five minutes'])assert.equal(parsePhoneCommand(normalize(phrase)).seconds,300,phrase);
 assert.equal(localAgentTool('what is twelve times my money'),null);
 assert.match(localAgentTool(normalize('how many kilometres is 3 miles?')).reply,/4.828032 km/);
 assert.equal(lifeTaskCommand(normalize('add a task called Finish the Assignment and Open Notes')).title,'Finish the Assignment and Open Notes');
});
test('ambiguous ASR, negation and compounds clarify without guessing an action',()=>{
 for(const phrase of ['record marun','I have class in 10 minutes, set a timer for me','no, not a run','don’t open Instagram','open Spotify and send a message','what are my tasks for today?']){
  assert.equal(naturalRequest(phrase).kind,'clarify',phrase);
 }
 for(const phrase of ["why don't plants grow at night?",'what if I miss my bus?','can you explain why this code does not work?'])assert.equal(naturalRequest(phrase).text,phrase);
 for(const phrase of ['stop talking','go to sleep','that is all'])assert.equal(naturalRequest(phrase).kind,'sleep');
 assert.equal(normalize('send message to Alex saying Please open the file and send me a note.'),'send message to Alex saying Please open the file and send me a note.');
 assert.notEqual(offlineClarification('nonsense',''),offlineClarification('nonsense','nonsense'));
 assert.notEqual(offlineClarification('nonsense','','kn'),offlineClarification('nonsense','nonsense','kn'));
});
