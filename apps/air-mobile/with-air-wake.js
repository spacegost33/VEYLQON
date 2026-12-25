const {withMainApplication,withAndroidManifest,withAppBuildGradle,AndroidConfig}=require('expo/config-plugins');
const fs=require('node:fs'),path=require('node:path');
module.exports=config=>{
 if(process.env.AIR_WAKE_ENABLED!=='1'){if(process.env.AIR_OWNER_EXPERIMENTAL==='1')throw Error('Owner voice research requires the local wake runtime.');return config}
 const src=path.join(__dirname,'air-wake-assets');
 const neural=process.env.AIR_NEURAL_VOICE==='1';
 const voiceSrc=path.join(__dirname,'air-voice-assets');
 if(neural)for(const f of ['voice.onnx','tokens.txt','MODEL_CARD','ATTRIBUTION.txt','espeak-ng-data/phontab','espeak-ng-data/en_dict'])if(!fs.existsSync(path.join(voiceSrc,f)))throw Error('AIR neural voice missing verified asset '+f);
 const files=['sherpa-onnx.aar','encoder.onnx','decoder.onnx','joiner.onnx','tokens.txt','keywords.txt','keywords-bare.txt','sherpa-license.txt','onnx-license.txt','onnx-notices.txt','model-readme.txt'];
 for(const f of files)if(!fs.existsSync(path.join(src,f)))throw Error('AIR wake enabled but missing verified asset '+f);
 config=AndroidConfig.Permissions.withPermissions(config,['android.permission.RECORD_AUDIO','android.permission.FOREGROUND_SERVICE','android.permission.FOREGROUND_SERVICE_MICROPHONE','android.permission.POST_NOTIFICATIONS','android.permission.SYSTEM_ALERT_WINDOW']);
 config=withAndroidManifest(config,c=>{
   const manifest=c.modResults.manifest;
   const app=manifest.application[0];app.service??=[];
   manifest.permission??=[];
   if(!manifest.permission.some(p=>p.$?.['android:name']==='com.veylqon.air.permission.HEALTH_MIC'))manifest.permission.push({$:{'android:name':'com.veylqon.air.permission.HEALTH_MIC','android:protectionLevel':'signature'}});
   manifest.queries??=[{}];
   const queries=manifest.queries[0];queries.intent??=[];queries.package??=[];if(!queries.package.some(p=>p.$?.['android:name']==='com.novax.health'))queries.package.push({$:{'android:name':'com.novax.health'}});
   for(const name of ['android.speech.RecognitionService','android.intent.action.TTS_SERVICE']){
     if(!manifest.queries.some(q=>(q.intent||[]).some(i=>(i.action||[]).some(a=>a.$?.['android:name']===name))))queries.intent.push({action:[{$:{'android:name':name}}]});
   }
   // An explicitly enabled, already-running background service can survive
   // removing the Activity task. Native code still stops in-app mode and
   // any background account that has not opted in to this behavior.
   const existingWake=app.service.find(x=>x.$?.['android:name']==='.AirWakeService');
   const wakeAttributes={'android:name':'.AirWakeService','android:exported':'false','android:foregroundServiceType':'microphone','android:stopWithTask':'false'};
   if(existingWake)existingWake.$={...existingWake.$,...wakeAttributes};
   else app.service.push({$:wakeAttributes});
   // A native TTS fault must never terminate the React UI or wake process.
   app.service=app.service.filter(s=>!['.AirNeuralVoiceService','com.veylqon.air.AirNeuralVoiceService'].includes(s.$?.['android:name']));
   if(neural)app.service.push({$:{'android:name':'.AirNeuralVoiceService','android:exported':'false','android:process':':airvoice'}});
   return c;
 });
 config=withAppBuildGradle(config,c=>{
   const libs=path.join(c.modRequest.platformProjectRoot,'app/libs');fs.mkdirSync(libs,{recursive:true});fs.copyFileSync(path.join(src,'sherpa-onnx.aar'),path.join(libs,'sherpa-onnx.aar'));
   const dst=path.join(c.modRequest.platformProjectRoot,'app/src/main/assets/air-kws');fs.mkdirSync(dst,{recursive:true});
   for(const f of files.slice(1))fs.copyFileSync(path.join(src,f),path.join(dst,f));
   if(neural){const voiceDst=path.join(c.modRequest.platformProjectRoot,'app/src/main/assets/air-voice');fs.mkdirSync(voiceDst,{recursive:true});fs.cpSync(voiceSrc,voiceDst,{recursive:true});}
   const haloDir=path.join(c.modRequest.platformProjectRoot,'app/src/main/assets/air-halo');fs.mkdirSync(haloDir,{recursive:true});
   for(let i=0;i<=8;i++){const f='halo_'+String(i).padStart(2,'0')+'.png';fs.copyFileSync(path.join(__dirname,'assets/halo',f),path.join(haloDir,f));}
   if(!c.modResults.contents.includes('libs/sherpa-onnx.aar'))c.modResults.contents+=`
// AIR optional keyword JNI uses only libonnxruntime and libsherpa-onnx-jni.
// Inspected official ARM64 DT_NEEDED dependencies; no C API libraries needed.
dependencies { implementation files('libs/sherpa-onnx.aar') }
android { packagingOptions { jniLibs { excludes += ['**/libsherpa-onnx-c-api.so', '**/libsherpa-onnx-cxx-api.so'] } } }
`;
   const proguard=path.join(c.modRequest.platformProjectRoot,'app/proguard-rules.pro');
   const keep='-keep class com.k2fsa.sherpa.onnx.** { *; }';
   if(!fs.existsSync(proguard)||!fs.readFileSync(proguard,'utf8').includes(keep))fs.appendFileSync(proguard,'\n'+keep+'\n');
   return c;
 });
 return withMainApplication(config,c=>{
   const key='PackageList(this).packages.apply {';
   if(!c.modResults.contents.includes(key))throw Error('Unexpected Expo MainApplication');
   if(!c.modResults.contents.includes('add(AirWakePackage())'))c.modResults.contents=c.modResults.contents.replace(key,key+'\n          add(AirWakePackage())');
   if(neural&&!c.modResults.contents.includes('AirNeuralVoiceService.inVoiceProcess()')){
     const create='super.onCreate()';
     const changed='super.onConfigurationChanged(newConfig)';
     if(!c.modResults.contents.includes(create)||!c.modResults.contents.includes(changed))throw Error('Unexpected Expo MainApplication for isolated AIR voice');
     c.modResults.contents=c.modResults.contents.replace(create,create+'\n    if (AirNeuralVoiceService.inVoiceProcess()) return');
     c.modResults.contents=c.modResults.contents.replace(changed,changed+'\n    if (AirNeuralVoiceService.inVoiceProcess()) return');
   }
   const dir=path.join(c.modRequest.platformProjectRoot,'app/src/main/java/com/veylqon/air');fs.mkdirSync(dir,{recursive:true});
   for(const f of ['AirWake.kt','AirWakeOverlay.kt','AirFixedVoiceProfile.kt','AirNeuralVoice.kt','AirNeuralVoiceService.kt','AirSpeechChunks.kt','AirConversationWindow.kt'])fs.copyFileSync(path.join(__dirname,'native',f),path.join(dir,f));
   const ownerSrc=path.join(__dirname,'../shared/android/owner-voice');
   const ownerDst=path.join(c.modRequest.platformProjectRoot,'app/src/main/java/com/veylqon/ownervoice');fs.mkdirSync(ownerDst,{recursive:true});
   for(const f of fs.readdirSync(ownerSrc).filter(x=>x.endsWith('.kt'))){
     let text=fs.readFileSync(path.join(ownerSrc,f),'utf8');
     if(f==='OwnerVoiceBuildPolicy.kt'&&process.env.AIR_OWNER_EXPERIMENTAL==='1')text=text.replace('EXPERIMENTAL = false','EXPERIMENTAL = true');
     fs.writeFileSync(path.join(ownerDst,f),text);
   }
   if(!c.modResults.contents.includes('add(com.veylqon.ownervoice.AirOwnerVoicePackage())'))c.modResults.contents=c.modResults.contents.replace(key,key+'\n          add(com.veylqon.ownervoice.AirOwnerVoicePackage())');
   return c;
 });
};
