const {withMainApplication}=require('expo/config-plugins');
const fs=require('node:fs'),path=require('node:path');
module.exports=config=>{
 if(config.android?.package!=='com.veylqon.air')throw new Error('Document workspace is standalone AIR only.');
 // No manifest permissions: Android grants one content URI through the OS picker.
 return withMainApplication(config,c=>{
   const key='PackageList(this).packages.apply {';
   if(!c.modResults.contents.includes(key))throw new Error('Unexpected Expo MainApplication');
   if(!c.modResults.contents.includes('add(AirDocumentWorkspacePackage())'))c.modResults.contents=c.modResults.contents.replace(key,key+'\n          add(AirDocumentWorkspacePackage())');
   const dir=path.join(c.modRequest.platformProjectRoot,'app/src/main/java/com/veylqon/air');fs.mkdirSync(dir,{recursive:true});
   for(const f of ['AirDocumentPolicy.kt','AirDocumentWorkspace.kt'])fs.copyFileSync(path.join(__dirname,'native',f),path.join(dir,f));
   return c;
 });
};
