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

test('original Crimson voice color uses a unique positive session, not the system mix',()=>{
 assert.match(profile,/air-crimson-tactical-v2/);
 assert.match(speaker,/manager\.generateAudioSessionId\(\)/);
 assert.match(speaker,/if\(session<=0\)return/);
 assert.match(speaker,/Equalizer\(0,session\)/);
 assert.match(speaker,/AirFixedVoiceProfile\.bandGain/);
 assert.match(speaker,/if\(voiceSession>0&&voiceEffect!=null\)/);
 assert.match(speaker,/putInt\(TextToSpeech\.Engine\.KEY_PARAM_SESSION_ID,voiceSession\)/);
 assert.match(speaker,/effect\?\.release\(\)/);
 assert.doesNotMatch(speaker,/Equalizer\(0,0\)/);
 assert.match(speaker,/style\(language,quick=limit<=2200L\)/);
 assert.match(bridge,/else->"Ready, sir\."/);
});
test('one localized voice preview always restores paused wake even on failure',()=>{
 const app=read('App.js');
 assert.match(app,/Copy, sir\. AIR standing by\. Awaiting your instructions\./);
 assert.match(app,/finally\{if\(paused\)await bridge\.resumeWake\(account\)\.catch\(fail\)\}/);
});
