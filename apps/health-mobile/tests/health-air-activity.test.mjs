import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHealthWorkoutCommand,healthWorkoutId} from '../src/health-air-activity.mjs';
import {controlAirWorkout,invokeHealthAir as invokeAir} from '../src/health-air-control.mjs';
import {airReplyEcho} from '../src/air-session-state.mjs';
test('natural requests cover GPS sports, known transcription variants and supported phases',()=>{
 for(const [phrase,sport,phase,confirm=false] of [
 ['start walking activity','Walk','start'],['please start my walking session','Walk','start'],
 ['Can you record my walk now?','Walk','start'],['track me while I am walking','Walk','start'],
 ['I want to start a cycle','Cycle','start'],['record my bike ride','Cycle','start'],
 ['begin tracking my hike','Hike','start'],['record marun','Run','start',true],
 ['Hey AIR record myrun','Run','start',true],['start recording my run','Run','start'],
 ['pause my walking activity','Walk','pause'],['resume my cycle','Cycle','resume'],['finish hiking','Hike','finish'],
 ['nanna walk start madu','Walk','start'],['ನನ್ನ ನಡಿಗೆ ದಾಖಲಿಸು','Walk','start'],['वॉक शुरू करो','Walk','start']
 ]) assert.deepEqual(parseHealthWorkoutCommand(phrase),{phase,sport,confirm},phrase);
 assert.deepEqual(parseHealthWorkoutCommand('pause my workout',{activeSport:'Walk'}),{phase:'pause',sport:'Walk',confirm:false});
 assert.equal(parseHealthWorkoutCommand('start activity').phase,'clarify');
 assert.equal(parseHealthWorkoutCommand('walk'),null);
 assert.equal(parseHealthWorkoutCommand('walk',{awaitingSport:true}).sport,'Walk');
});
test('reject negatives, vague aliases, future requests, other activities and compound commands',()=>{
 for(const phrase of ['do not record marun','start walking tomorrow','start my walk and my run','can I start a walk','how to start walking','record swimming','start walking video','record my friend’s walk','start walking or cycling','record marathon video','walk now','record a workout later','stop my walk and start my run','pause the music'])assert.equal(parseHealthWorkoutCommand(phrase),null,phrase);
});
test('non-run controls require separate grant and never replace existing draft',async()=>{
 const id=healthWorkoutId(parseHealthWorkoutCommand('record my walk'));assert.equal(id,'health.activity.start');
 let called=0;const handlers={[id]:sport=>{assert.equal(sport,'Walk');called++}};
 await assert.rejects(invokeAir(id,{account:'a',grants:new Set(['health.recordWorkout']),handlers,sport:'Walk'}));
 await invokeAir(id,{account:'a',grants:new Set(['health.recordOtherActivity']),handlers,sport:'Walk'});assert.equal(called,1);
 let draft=null;
 const adapter={read:()=>draft,start:async()=>{draft={type:'Walk',runningSince:1}},stop:async()=>{draft={...draft,runningSince:0}},showTrack(){}};
 assert.match(await controlAirWorkout('start','Walk',adapter),/Walk recording started/);
 await assert.rejects(controlAirWorkout('start','Cycle',adapter),/different workout/);
 assert.equal(await controlAirWorkout('pause','Walk',adapter),'Walk paused.');
 assert.match(await controlAirWorkout('resume','Walk',adapter),/Walk resumed/);
});
test('echo detection does not treat short confirmations or unrelated commands as AIR speech',()=>{
 assert.equal(airReplyEcho('I could not identify the activity sir','I could not identify the activity, sir. Try saying start my walk.'),true);
 assert.equal(airReplyEcho('Walk paused','Walk paused.'),true);
 assert.equal(airReplyEcho('confirm','Confirm?'),false);
 assert.equal(airReplyEcho('start my walk','I could not identify the activity, sir. Try saying start my walk.'),false);
});
