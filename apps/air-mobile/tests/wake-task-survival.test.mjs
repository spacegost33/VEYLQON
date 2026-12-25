import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module,{createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const service=read('native/AirWake.kt');
test('standalone wake plugin upgrades old manifest and remains private, microphone FGS',()=>{
 const before={manifest:{application:[{service:[{$:{'android:name':'.AirWakeService','android:stopWithTask':'true'}},{$:{'android:name':'.OtherService','android:stopWithTask':'true'}}]}]}};
 const fixture={
  AndroidConfig:{Permissions:{withPermissions:c=>c}},
  withAndroidManifest:(c,callback)=>{callback({modResults:before});return c},
  withAppBuildGradle:c=>c,withMainApplication:c=>c
 };
 const load=Module._load,exists=fs.existsSync,previous=process.env.AIR_WAKE_ENABLED,previousNeural=process.env.AIR_NEURAL_VOICE;
 try{
  Module._load=function(name,...args){if(name==='expo/config-plugins')return fixture;return load.call(this,name,...args)};
  let voiceAssets=false;
  fs.existsSync=p=>String(p).includes('air-voice-assets')?voiceAssets:String(p).includes('air-wake-assets')||exists(p);
  process.env.AIR_WAKE_ENABLED='1';
  const plugin=require('../with-air-wake.js');
  process.env.AIR_NEURAL_VOICE='1';
  assert.throws(()=>plugin({}),/AIR neural voice missing verified asset voice.onnx/);
  voiceAssets=true;
  plugin({});
  const voices=before.manifest.application[0].service.filter(s=>s.$['android:name']==='.AirNeuralVoiceService');
  assert.deepEqual(voices,[{$:{'android:name':'.AirNeuralVoiceService','android:exported':'false','android:process':':airvoice'}}]);
  plugin({});
  assert.equal(before.manifest.application[0].service.filter(s=>s.$['android:name']==='.AirNeuralVoiceService').length,1);
  process.env.AIR_NEURAL_VOICE='0';
  plugin({});
  const services=before.manifest.application[0].service;
  assert.equal(services.some(s=>s.$['android:name']==='.AirNeuralVoiceService'),false);
  const wake=services.filter(s=>s.$['android:name']==='.AirWakeService');
  assert.equal(wake.length,1);
  assert.equal(wake[0].$['android:stopWithTask'],'false');
  assert.equal(wake[0].$['android:exported'],'false');
  assert.equal(wake[0].$['android:foregroundServiceType'],'microphone');
  assert.equal(services[1].$['android:stopWithTask'],'true');
  before.manifest.application[0].service=[];
  plugin({});
  assert.equal(before.manifest.application[0].service[0].$['android:stopWithTask'],'false');
 }finally{
  Module._load=load;fs.existsSync=exists;
  if(previous===undefined)delete process.env.AIR_WAKE_ENABLED;else process.env.AIR_WAKE_ENABLED=previous;
  if(previousNeural===undefined)delete process.env.AIR_NEURAL_VOICE;else process.env.AIR_NEURAL_VOICE=previousNeural;
 }
 assert.match(read('../health-mobile/with-air-wake.js'),/android:stopWithTask':'true'/);
});
test('task removal can retain only current consented native background wake',()=>{
 assert.match(service,/fun taskSurvival\(ctx:Context,key:String\)=preference\(ctx,key\)=="background"&&[\s\S]*getBoolean\("keep-after-task-v1:\$key",false\)/);
 assert.match(service,/putBoolean\("keep-after-task-v1:\$key",mode=="background"&&allowTaskSurvival\)/);
 assert.match(service,/save\(ctx,account,mode,allowTaskSurvival=mode=="background"\)/);
 const method=service.slice(service.indexOf('fun retainAfterUiRemoval()'),service.indexOf('override fun onDestroy()',service.indexOf('fun retainAfterUiRemoval()')));
 assert.match(method,/if\(sessionMode!="background"\|\|!valid\(\)\|\|!WakeSession.taskSurvival\(this,sessionAccount\)\)return false/);
 assert.match(method,/conversation.close\(\);pendingAlarm=null;handedVoice=false/);
 assert.match(method,/pendingNonce=null;WakeSession.clearHandoff\(\);notificationManager\(\).cancel\(4522\)/);
 assert.match(method,/cancelCommandCapture\(\);localVoice.stop\(\);releaseTone\(\)/);
 assert.match(method,/if\(!retainAfterUiRemoval\(\)\)shutdown\(\)/);
 assert.doesNotMatch(method,/startForegroundService|startService\(|START_STICKY|AirAccountGate\.set\(/);
 assert.match(service,/return START_NOT_STICKY/);
 assert.match(service,/if\(!valid\(\)\)\{shutdown\(\);return\}/);
 assert.match(service,/fun valid\(\):Boolean=running\.get\(\)&&WakeSession.matches[\s\S]*&&micGranted\(\)&&WakeSession.notifications\(this\)/);
 assert.match(read('App.js'),/Re-select Background wake and confirm/);
});
test('React invalidation leaves only an existing opted-in service; signout and expiry still stop it',()=>{
 assert.match(service,/override fun invalidate\(\)\{[\s\S]*if\(WakeSession.emitter===ctx\)\{[\s\S]*if\(WakeSession.service\?\.retainAfterUiRemoval\(\)!=true\)\{\s+AirAccountGate.set\("",0\);stopService\(\)/);
 assert.match(service,/fun setAuthenticatedAccount\([\s\S]*replyVoice.cancel\(\);stopService\(\)\s+AirAccountGate.set\(account,remaining\)/);
 assert.match(service,/expiryTask=task;ui.postDelayed\(task,remaining\)/);
 assert.match(service,/fun invalidateIfOwner\([\s\S]*if\(generation==epoch&&account==key&&mode==expected\)invalidateSession\(\)/);
 assert.match(service,/fun account\(\):String=key.takeIf\{it.isNotEmpty\(\)&&SystemClock.elapsedRealtime\(\)<deadline\}/);
 assert.match(service,/fun hearingAllowed\(\)=valid\(\)&&unlocked\(\)&&!healthForeground/);
 assert.match(service,/if\(ownerRequired\(\)&&!verifiedOwner\)\{ownerRejection/);
});
