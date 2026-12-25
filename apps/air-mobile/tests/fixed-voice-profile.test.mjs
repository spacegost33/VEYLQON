import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const bridge=read('native/AirWake.kt'),speaker=read('native/AirWakeOverlay.kt'),profile=read('native/AirFixedVoiceProfile.kt'),plugin=read('with-air-wake.js');
test('fixed voice path is shared by wake, replies and background speech and never uses saved choice',()=>{
 assert.match(bridge,/putString\("voiceProfile",AirFixedVoiceProfile\.ID\)/);
 assert.doesNotMatch(bridge,/fun offlineVoices\(|WakeSession\.voice\(|putString\("voice:\$key",voice\)/);
 assert.match(bridge,/remove\("voice:\$key"\)/);
 assert.match(bridge,/replyVoice\.speak\(text\.take\(1800\),locale,20000L\)/);
 assert.match(bridge,/localVoice\.speak\(greeting,locale,if\(ownerRequired\(\)\)2200L else 1400L\)/);
 assert.match(speaker,/AirFixedVoiceProfile\.ordered\(candidates,language\)/);
 assert.match(speaker,/engine\.setPitch\(style\.pitch\)/);
 assert.match(speaker,/engine\.setSpeechRate\(style\.rate\)/);
 assert.doesNotMatch(speaker,/fun listVoices\(|preferred:String|engine\.setLanguage\(/);
 assert.match(plugin,/'AirFixedVoiceProfile\.kt'/);
});
test('fixed voice prefers explicit named male, never claims opaque identifiers are male and filters missing/network voices',()=>{
 assert.match(profile,/if \(female\.containsMatchIn\(normalized\)\) return -1/);
 assert.match(profile,/if \(male\.containsMatchIn\(normalized\)\) return 1/);
 assert.match(profile,/!it\.network && !it\.missingData && it\.locale\.language == language\.language/);
 assert.match(profile,/thenBy \{ it\.name\.lowercase\(Locale\.ROOT\) \}/);
 assert.match(speaker,/voice\.isNetworkConnectionRequired/);
 assert.match(speaker,/TextToSpeech\.Engine\.KEY_FEATURE_NOT_INSTALLED/);
});

test('English prefers one independent neural voice and preserves clean fallback',()=>{
 const neural=read('native/AirNeuralVoice.kt');
 assert.match(profile,/air-crimson-neural-v3/);
 assert.doesNotMatch(speaker,/Equalizer|KEY_PARAM_SESSION_ID/);
 assert.match(speaker,/AirNeuralVoice\.speak\(normalized,limit\)/);
 assert.match(speaker,/if\(ok\|\|started\)finish\(token,ok\) else platform\(\)/);
 assert.match(speaker,/neuralTurn\?\.cancel\(\)/);
 assert.match(neural,/sid\s*=\s*0/);
 assert.match(neural,/model\.numSpeakers\(\) == 1/);
 assert.match(neural,/AudioTrack\.WRITE_NON_BLOCKING/);
 assert.match(neural,/track\.playbackHeadPosition/);
 assert.match(neural,/available\(\).*written/);
 assert.match(neural,/memory\.lowMemory/);
 assert.match(neural,/newSingleThreadExecutor/);
 assert.match(neural,/turn\.cancelled\.get\(\)/);
 assert.match(neural,/ready/);
 assert.match(bridge,/else->"Ready, sir\."/);
 assert.match(bridge,/putString\("neuralVoiceStatus",AirNeuralVoice\.status\(\)\)/);
 assert.match(plugin,/'AirNeuralVoice\.kt'/);
 assert.match(plugin,/AIR_NEURAL_VOICE/);
});
test('one localized voice preview always restores paused wake even on failure',()=>{
 const app=read('App.js');
 assert.match(app,/Copy, sir\. AIR online\. Systems operational\. Awaiting your orders\./);
 assert.match(app,/finally\{if\(paused\)await bridge\.resumeWake\(account\)\.catch\(fail\)\}/);
});
