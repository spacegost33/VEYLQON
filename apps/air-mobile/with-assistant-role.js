// Only the explicit Android ACTION_ASSIST entry point; AIR isn't a system
// voice recognition provider and doesn't request assist screenshots/context.
const {withAndroidManifest,withMainApplication}=require('expo/config-plugins');
const fs=require('node:fs'),path=require('node:path');
module.exports=config=>{
 config=withAndroidManifest(config,c=>{
   const app=c.modResults.manifest.application[0];app.activity??=[];
   const name='.AirAssistantActivity';
   if(!app.activity.some(x=>x.$?.['android:name']===name))app.activity.push({
     $:{'android:name':name,'android:exported':'true','android:label':'VEYLQON AIR','android:excludeFromRecents':'true','android:noHistory':'true','android:theme':'@android:style/Theme.Material.NoActionBar'},
     'intent-filter':[{action:[{$:{'android:name':'android.intent.action.ASSIST'}}],category:[{$:{'android:name':'android.intent.category.DEFAULT'}}]}]
   });
   return c;
 });
 return withMainApplication(config,c=>{
   const key='PackageList(this).packages.apply {';
   if(!c.modResults.contents.includes(key))throw Error('Unexpected Expo MainApplication');
   if(!c.modResults.contents.includes('add(AirAssistantRolePackage())'))c.modResults.contents=c.modResults.contents.replace(key,key+'\n          add(AirAssistantRolePackage())');
   const dir=path.join(c.modRequest.platformProjectRoot,'app/src/main/java/com/veylqon/air');
   fs.mkdirSync(dir,{recursive:true});
   fs.copyFileSync(path.join(__dirname,'native/AirAssistantRole.kt'),path.join(dir,'AirAssistantRole.kt'));
   return c;
 });
};
