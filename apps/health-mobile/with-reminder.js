const {withMainApplication,withAndroidManifest,AndroidConfig}=require('expo/config-plugins');
const fs=require('node:fs'),path=require('node:path');
const {patchHealthLocation}=require('./scripts/patch-health-location.cjs');
module.exports=config=>{
 config=AndroidConfig.Permissions.withPermissions(config,['android.permission.POST_NOTIFICATIONS','android.permission.BLUETOOTH','android.permission.BLUETOOTH_CONNECT',...['STEPS','DISTANCE','HEART_RATE','EXERCISE'].map(x=>'android.permission.health.READ_'+x)]);
 config=withAndroidManifest(config,c=>{
  const app=c.modResults.manifest.application[0];
  app.$['android:allowBackup']='false';
  app.activity??=[];
  if(!app.activity.some(x=>x.$['android:name']==='.HealthUsageActivity')){
   app.activity.push({$:{'android:name':'.HealthUsageActivity','android:exported':'true','android:permission':'android.permission.START_VIEW_PERMISSION_USAGE'},'intent-filter':[{action:[{$:{'android:name':'android.intent.action.VIEW_PERMISSION_USAGE'}}],category:[{$:{'android:name':'android.intent.category.HEALTH_PERMISSIONS'}}]}]});
  }
  app.receiver??=[];
  if(!app.receiver.some(r=>r.$['android:name']==='.NovaReminderReceiver'))app.receiver.push({$:{'android:name':'.NovaReminderReceiver','android:exported':'false'}});
  return c;
 });
 return withMainApplication(config,c=>{
  const key='PackageList(this).packages.apply {';
  if(!c.modResults.contents.includes(key))throw Error('Unexpected Expo MainApplication');
  if(!c.modResults.contents.includes('add(NovaReminderPackage())'))c.modResults.contents=c.modResults.contents.replace(key,key+'\n          add(NovaReminderPackage())');
  if(!c.modResults.contents.includes('add(NovaLocalModelPackage())'))c.modResults.contents=c.modResults.contents.replace(key,key+'\n          add(NovaLocalModelPackage())');
  if(!c.modResults.contents.includes('add(NovaWorkoutNotificationPackage())'))c.modResults.contents=c.modResults.contents.replace(key,key+'\n          add(NovaWorkoutNotificationPackage())');
  patchHealthLocation(c.modRequest.projectRoot);
  const dir=path.join(c.modRequest.platformProjectRoot,'app/src/main/java/com/novax/health');
  fs.mkdirSync(dir,{recursive:true});
  fs.copyFileSync(path.join(__dirname,'native/NovaReminder.kt'),path.join(dir,'NovaReminder.kt'));
  fs.copyFileSync(path.join(__dirname,'native/NovaLocalModel.kt'),path.join(dir,'NovaLocalModel.kt'));
  fs.copyFileSync(path.join(__dirname,'native/NovaWorkoutNotification.kt'),path.join(dir,'NovaWorkoutNotification.kt'));
  return c;
 });
};
