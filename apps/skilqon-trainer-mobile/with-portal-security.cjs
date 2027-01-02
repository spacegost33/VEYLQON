// Defense-in-depth: generated release manifest must disable backup and
// cleartext transport independently of WebView URL checks.
const {withAndroidManifest}=require('expo/config-plugins');
module.exports=function withAdminSecurity(config){
 require('./scripts/harden-webview.cjs')();
 return withAndroidManifest(config,c=>{
   const m=c.modResults.manifest;
   const app=m.application?.[0];
   if(!app)throw Error('Expected Android application manifest');
   app.$=app.$||{};
   app.$['android:allowBackup']='false';
   app.$['android:usesCleartextTraffic']='false';
   return c;
 });
};
