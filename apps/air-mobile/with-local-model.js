const {withMainApplication,withGradleProperties,withAppBuildGradle,AndroidConfig}=require('expo/config-plugins');
const fs=require('node:fs'),path=require('node:path');
module.exports=config=>{
 if(config.android?.package!=='com.veylqon.air')throw Error('AIR local model plugin requires the standalone AIR package.');
 config=AndroidConfig.Permissions.withPermissions(config,['android.permission.ACCESS_NETWORK_STATE']);
 // Match the proven Health packaging: only generic/baseline ARM64 CPU variants.
 config=withGradleProperties(config,c=>{
  c.modResults=c.modResults.filter(x=>x.key!=='rnllamaVariants');
  c.modResults.push({type:'property',key:'rnllamaVariants',value:'rnllama,rnllama_v8'});
  return c;
 });
 config=withAppBuildGradle(config,c=>{
  if(c.modResults.language!=='groovy')throw Error('Expected Android Groovy project');
  if(!c.modResults.contents.includes('// VEYLQON AIR CPU runtime'))c.modResults.contents+=`
// VEYLQON AIR CPU runtime. Keep generic loader and baseline ARMv8 fallback.
tasks.matching { it.name == 'syncRNLlamaHtpAssets' }.configureEach { enabled = false }
android {
    packagingOptions {
        jniLibs {
            excludes += ['**/librnllama_v8_2*.so', '**/librnllama_v8_7*.so',
                         '**/librnllama_jni_v8_2*.so', '**/librnllama_jni_v8_7*.so']
        }
    }
}
`;
  return c;
 });
 return withMainApplication(config,c=>{
  const key='PackageList(this).packages.apply {';
  if(!c.modResults.contents.includes(key))throw Error('Unexpected Expo MainApplication');
  if(!c.modResults.contents.includes('add(AirLocalModelPackage())'))c.modResults.contents=c.modResults.contents.replace(key,key+'\n          add(AirLocalModelPackage())');
  const dir=path.join(c.modRequest.platformProjectRoot,'app/src/main/java/com/veylqon/air');fs.mkdirSync(dir,{recursive:true});
  fs.copyFileSync(path.join(__dirname,'native','AirLocalModel.kt'),path.join(dir,'AirLocalModel.kt'));
  return c;
 });
};
