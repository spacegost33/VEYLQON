const {withAppBuildGradle,withGradleProperties}=require('expo/config-plugins');
module.exports=config=>{
 config=withGradleProperties(config,c=>{
  c.modResults=c.modResults.filter(x=>x.key!=='rnllamaVariants');
  c.modResults.push({type:'property',key:'rnllamaVariants',value:'rnllama,rnllama_v8'});
  return c;
 });
 return withAppBuildGradle(config,c=>{
  if(c.modResults.language!=='groovy')throw Error('Expected Android Groovy project');
  if(!c.modResults.contents.includes('// VEYLQON CPU runtime'))c.modResults.contents+=`
// VEYLQON CPU runtime. Keep the generic loader and baseline ARMv8 fallback.
// Skip the optional DSP assets on clean Expo prebuilds.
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
};
