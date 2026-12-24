const fs=require('node:fs'),path=require('node:path');
module.exports=config=>{
 const projectRoot=config._internal?.projectRoot;if(!projectRoot)throw Error('Expo project root unavailable');
 const {withAndroidManifest,withMainApplication}=require(require.resolve('expo/config-plugins',{paths:[projectRoot]}));
 config=withAndroidManifest(config,c=>{
  const m=c.modResults.manifest;m.queries??=[{}];m.queries[0].package??=[];
  if(!m.queries.some(q=>(q.package||[]).some(p=>p.$?.['android:name']==='com.veylqon.air')))m.queries[0].package.push({$:{'android:name':'com.veylqon.air'}});
  return c;
 });
 return withMainApplication(config,c=>{
  const marker='PackageList(this).packages.apply {',entry='add(com.veylqon.shared.airclient.AirClientPackage())';
  if(!c.modResults.contents.includes(marker))throw Error('Unexpected Expo MainApplication');
  if(!c.modResults.contents.includes(entry))c.modResults.contents=c.modResults.contents.replace(marker,marker+'\n          '+entry);
  const dir=path.join(c.modRequest.platformProjectRoot,'app/src/main/java/com/veylqon/shared/airclient');
  fs.mkdirSync(dir,{recursive:true});fs.copyFileSync(path.join(__dirname,'AirClient.kt'),path.join(dir,'AirClient.kt'));
  return c;
 });
};
