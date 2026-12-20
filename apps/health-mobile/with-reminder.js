const {withMainApplication,withAndroidManifest,AndroidConfig}=require('expo/config-plugins');
const fs=require('node:fs'),path=require('node:path');
module.exports=config=>{
 config=AndroidConfig.Permissions.withPermissions(config,['android.permission.POST_NOTIFICATIONS']);
 config=withAndroidManifest(config,c=>{
  const app=c.modResults.manifest.application[0];
  app.receiver??=[];
  if(!app.receiver.some(r=>r.$['android:name']==='.NovaReminderReceiver'))app.receiver.push({$:{'android:name':'.NovaReminderReceiver','android:exported':'false'}});
  return c;
 });
 return withMainApplication(config,c=>{
  const key='PackageList(this).packages.apply {';
  if(!c.modResults.contents.includes(key))throw Error('Unexpected Expo MainApplication');
  if(!c.modResults.contents.includes('add(NovaReminderPackage())'))c.modResults.contents=c.modResults.contents.replace(key,key+'\n          add(NovaReminderPackage())');
  const dir=path.join(c.modRequest.platformProjectRoot,'app/src/main/java/com/novax/health');
  fs.mkdirSync(dir,{recursive:true});
  fs.copyFileSync(path.join(__dirname,'native/NovaReminder.kt'),path.join(dir,'NovaReminder.kt'));
  return c;
 });
};
