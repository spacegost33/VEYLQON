import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../native/'+f,import.meta.url),'utf8');
const service=read('AirWake.kt'),speech=read('AirWakeOverlay.kt'),window=read('AirConversationWindow.kt');
test('wake recovery retains account, explicit mic grant, and visible unlocked command gate',()=>{
 assert.match(service,/fun hearingAllowed\(\)=valid\(\)&&unlocked\(\)&&!healthForeground/);
 assert.match(service,/if\(ownerRequired\(\)&&!verifiedOwner\)\{ownerRejection/);
 assert.match(service,/acceptsWakeTag\(tag,WakeSession\.bareWake\(this,account\)\)/);
 assert.match(window,/tag in namedWake\|\|\(allowBare&&tag in shortWake\)/);
});
test('mic reconnect retries are bounded and not confused with silence',()=>{
 assert.match(speech,/lastTransientFailure=audioFailure\|\|noSpeech&&!ready/);
 assert.match(speech,/if\(!ready\)lastTransientFailure=true/);
 assert.match(speech,/expirationReason\(\)=if\(lastTransientFailure\)MICROPHONE_RETRY else "No command heard"/);
 assert.match(service,/conversation\.retryMicrophone\(SystemClock\.elapsedRealtime\(\)\)/);
 assert.match(window,/microphoneRecoveries>=2/);
 assert.match(service,/temporaryBlocked&&delay!=null/);
 assert.match(service,/waitingSeq==detectorSeq/);
});
test('duplicate wake phrases cannot dispatch commands or extend their session',()=>{
 const start=service.indexOf('private fun handleCommand'),end=service.indexOf('private fun listen(',start);
 const method=service.slice(start,end);
 assert.ok(method.indexOf('if(AirConversationWindow.isWakeOnly(text))')<method.indexOf('conversation.recordTurn'));
 assert.match(method,/retryWakeOnly[\s\S]+resumeAfterCommand\(300L\)\s+return/);
 assert.match(window,/repeatedWakeAttempts>=2/);
});
test('stale consumed handoff automatically rearms, but not after a reply starts',()=>{
 assert.match(service,/handoffConsumption==consumption&&handedVoice&&pendingNonce==null&&WakeSession\.phase=="suspended"/);
 assert.match(service,/fun suspendTurn\(keepConversation:Boolean=false[\s\S]+handedVoice=false/);
});
