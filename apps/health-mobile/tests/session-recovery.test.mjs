import test from 'node:test';import assert from 'node:assert/strict';import {recoveryChoices,recoveryMessage} from '../src/session-recovery.js';
test('empty draft has no recovery actions',()=>assert.deepEqual(recoveryChoices(null),[]));
test('recording draft can resume and save',()=>assert.deepEqual(recoveryChoices({id:'1',runningSince:123}),['Resume recording','Save workout']));
test('paused draft can be reviewed',()=>assert.deepEqual(recoveryChoices({id:'1'}),['Review paused workout','Save workout']));
test('submitted draft retries upload rather than resubmitting as a new workout',()=>assert.deepEqual(recoveryChoices({id:'1',submitted:true}),['Review pending upload','Retry upload']));
test('recovery text includes recorded point count',()=>assert.match(recoveryMessage({id:'1',type:'Run',points:[{},{}]}),/2 GPS points/));
