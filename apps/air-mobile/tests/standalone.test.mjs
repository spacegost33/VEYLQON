import test from 'node:test';
import assert from 'node:assert/strict';
import {healthReview,wakeKey,ownerProfileKey,preferenceStorageKey,nonceFromUrl,validNonce,spokenText} from '../src/standalone-model.mjs';
test('Health review is an explicit allowlist and never a raw remote workout command',()=>{
 for(const [raw,review] of [['record my run','run.start'],['pause my run','run.pause'],['resume the run','run.resume'],['finish my run','run.finish'],['open Health',''],['nanna run start madu','run.start'],['ನನ್ನ ಓಟ ದಾಖಲಿಸು','run.start'],['मेरी दौड़ शुरू करो','run.start'],['track this run please','run.start']])assert.equal(healthReview(raw)?.review,review);
 for(const raw of ['do not start my run','start my run and send a message','why start a run?','finish my activity','send my location'])assert.equal(healthReview(raw),null);
});
test('Nonce accepts only own scheme and exact UUID, transcript never in URL',()=>{
 const n='d1b32836-2b4f-8506-cfb0-2d5ce5e698ab';
 assert.equal(nonceFromUrl('veylqonair://air?wake='+n),n);
 assert.ok(validNonce(n));
 assert.equal(nonceFromUrl('novahealth://air?wake='+n),null);
 assert.equal(nonceFromUrl('veylqonair://air?wake='+n+'&text=run'),null);
 assert.equal(wakeKey('http://evil.example'),'');
 assert.equal(wakeKey('https://beta.example'),'https://beta.example|local-device');
});
test('VEYLQON wordmark remains untouched visually; speech gets phonetic spelling',()=>{
 assert.equal(spokenText('Hello, sir. I am VEYLQON AIR.'),'Hello, sir. I am Vayl-kon AIR.');
});

test('wake and preference identities isolate signed-in accounts and origins; guest has no owner enrollment',()=>{
 const origin='https://veylqon.example',a=ownerProfileKey(origin,'user-A'),b=ownerProfileKey(origin,'user-B');
 assert.equal(a,origin+'|user-A');assert.notEqual(a,b);
 assert.notEqual(a,ownerProfileKey('https://beta.example','user-A'));
 for(const id of [null,'','local-device','a|b','x / y'])assert.equal(ownerProfileKey(origin,id),'');
 assert.equal(ownerProfileKey('http://veylqon.example','user-A'),'');
 assert.notEqual(preferenceStorageKey(origin,'user-A'),preferenceStorageKey(origin,'user-B'));
 assert.match(preferenceStorageKey(origin,'user-A'),/^[a-zA-Z0-9._-]+$/);
});

import {tacticalActionReply} from '../src/standalone-model.mjs';

test('AIR tactical wording distinguishes an Android request from verified local result',()=>{
 assert.equal(tacticalActionReply('Requested a Clock timer for 60 seconds.'),'Copy, sir. Requested a Clock timer for 60 seconds.');
 assert.equal(tacticalActionReply('Media volume confirmed at 40 percent.'),'Affirmative, sir. Media volume confirmed at 40 percent.');
 assert.equal(tacticalActionReply('Android could not open that website.'),'Negative, sir. Android could not open that website.');
 assert.equal(tacticalActionReply('84'),'84');
});
