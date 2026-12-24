const {withMainApplication,withAndroidManifest}=require('expo/config-plugins');
const fs=require('node:fs'),path=require('node:path');
module.exports=config=>{
 if(config.android?.package!=='com.veylqon.air')throw Error('Notification access is standalone AIR only.');
 if(process.env.AIR_WAKE_ENABLED!=='1'){if(process.env.AIR_NOTIFICATION_ACCESS_ENABLED==='1')throw Error('Notification assistant requires the AIR wake runtime.');return config;}
 // Optional, separately reviewed distribution only. The ordinary sideload APK
 // contains no notification listener declaration, bridge, or implementation.
 const enabled=process.env.AIR_NOTIFICATION_ACCESS_ENABLED==='1';
 config=withAndroidManifest(config,c=>{
  const app=c.modResults.manifest.application[0];
  app.service=(app.service||[]).filter(s=>s.$?.['android:name']!=='.AirNotificationListener');
  if(enabled)app.service.push({
   $:{'android:name':'.AirNotificationListener','android:label':'VEYLQON AIR notification access','android:exported':'false','android:permission':'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE'},
   'intent-filter':[{action:[{$:{'android:name':'android.service.notification.NotificationListenerService'}}]}]
  });
  return c;
 });
 return withMainApplication(config,c=>{
  const key='PackageList(this).packages.apply {';
  if(!c.modResults.contents.includes(key))throw Error('Unexpected Expo MainApplication');
  c.modResults.contents=c.modResults.contents.replace(/\n\s*add\(AirNotificationsPackage\(\)\)/g,'');
  if(enabled)c.modResults.contents=c.modResults.contents.replace(key,key+'\n          add(AirNotificationsPackage())');
  const dir=path.join(c.modRequest.platformProjectRoot,'app/src/main/java/com/veylqon/air');fs.mkdirSync(dir,{recursive:true});
  const real=['AirNotificationPolicy.kt','AirNotifications.kt'];
  const stub='AirNotificationStub.kt';
  for(const name of [...real,stub])fs.rmSync(path.join(dir,name),{force:true});
  for(const name of enabled?real:[stub])fs.copyFileSync(path.join(__dirname,enabled?'native':'native-disabled',name),path.join(dir,name));
  return c;
 });
};
