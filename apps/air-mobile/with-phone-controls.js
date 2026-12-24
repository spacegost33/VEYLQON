const {withMainApplication,withAndroidManifest,AndroidConfig}=require('expo/config-plugins');
const fs=require('node:fs'), path=require('node:path');
module.exports=config=>{
  if(config.android?.package!=='com.veylqon.air')throw new Error('Phone controls must be configured only in the standalone VEYLQON AIR package.');
  config=AndroidConfig.Permissions.withPermissions(config,['com.android.alarm.permission.SET_ALARM','android.permission.MODIFY_AUDIO_SETTINGS']);
  config=withAndroidManifest(config,c=>{
    const manifest=c.modResults.manifest;
    // Restricted package visibility: no QUERY_ALL_PACKAGES. Only named apps.
    manifest.queries??=[{}];
    const q=manifest.queries[0];q.package??=[];
    for(const name of ['com.spotify.music','com.instagram.android','com.google.android.youtube','com.google.android.apps.youtube.music','com.whatsapp','com.android.chrome','com.novax.health','com.novax.lifeos','com.veylqon.learn','com.veylqon.shop']){
      if(!manifest.queries.some(i=>(i.package||[]).some(p=>p.$['android:name']===name)))q.package.push({$:{'android:name':name}});
    }
    return c;
  });
  return withMainApplication(config,c=>{
    const key='PackageList(this).packages.apply {';
    if(!c.modResults.contents.includes(key))throw new Error('Unexpected Expo MainApplication');
    if(!c.modResults.contents.includes('add(AirPhoneControlsPackage())'))c.modResults.contents=c.modResults.contents.replace(key,key+'\n          add(AirPhoneControlsPackage())');
    const root=path.join(c.modRequest.platformProjectRoot,'app/src/main');
    const dest=path.join(root,'java/com/veylqon/air');fs.mkdirSync(dest,{recursive:true});
    for(const f of ['AirPhoneCommand.kt','AirPhoneControls.kt'])fs.copyFileSync(path.join(__dirname,'native',f),path.join(dest,f));
    return c;
  });
};
