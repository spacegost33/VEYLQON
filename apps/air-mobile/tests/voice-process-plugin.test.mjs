import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module,{createRequire} from 'node:module';
const require=createRequire(import.meta.url);
test('neural prebuild avoids bringing up React in the isolated service process',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'air-voice-plugin-'));
 const template=`class MainApplication {
   val host = PackageList(this).packages.apply {
   }
   override fun onCreate() {
     super.onCreate()
     loadReactNative(this)
   }
   override fun onConfigurationChanged(newConfig: Configuration) {
     super.onConfigurationChanged(newConfig)
     ApplicationLifecycleDispatcher.onConfigurationChanged(this, newConfig)
   }
 }`;
 const context={modRequest:{platformProjectRoot:root},modResults:{contents:template}};
 const oldLoad=Module._load,oldExists=fs.existsSync;
 const previous={wake:process.env.AIR_WAKE_ENABLED,neural:process.env.AIR_NEURAL_VOICE};
 try{
   Module._load=function(name,...args){
     if(name==='expo/config-plugins')return {
       AndroidConfig:{Permissions:{withPermissions:c=>c}},
       withAndroidManifest:c=>c,withAppBuildGradle:c=>c,
       withMainApplication:(c,callback)=>{callback(context);return c}
     };
     return oldLoad.call(this,name,...args);
   };
   fs.existsSync=p=>String(p).includes('air-voice-assets')||String(p).includes('air-wake-assets')||oldExists(p);
   process.env.AIR_WAKE_ENABLED='1';
   process.env.AIR_NEURAL_VOICE='1';
   const plugin=require('../with-air-wake.js');
   plugin({});plugin({});
   const result=context.modResults.contents;
   assert.equal((result.match(/AirNeuralVoiceService\.inVoiceProcess\(\)/g)||[]).length,2);
   assert.match(result,/super\.onCreate\(\)\s+if \(AirNeuralVoiceService\.inVoiceProcess\(\)\) return\s+loadReactNative/);
   assert.match(result,/super\.onConfigurationChanged\(newConfig\)\s+if \(AirNeuralVoiceService\.inVoiceProcess\(\)\) return\s+ApplicationLifecycleDispatcher/);
   for(const f of ['AirNeuralVoice.kt','AirNeuralVoiceService.kt','AirSpeechChunks.kt']){
     assert.ok(fs.statSync(path.join(root,'app/src/main/java/com/veylqon/air',f)).size>0);
   }
 }finally{
   Module._load=oldLoad;fs.existsSync=oldExists;
   for(const [key,value] of [['AIR_WAKE_ENABLED',previous.wake],['AIR_NEURAL_VOICE',previous.neural]]){
     if(value===undefined)delete process.env[key];else process.env[key]=value;
   }
   fs.rmSync(root,{recursive:true,force:true});
 }
});
