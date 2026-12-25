import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {appServices} from '../web/core/ecosystem-model.js';
import {catalogApps} from '../web/core/mineral-hub.js';
import {releaseRegistry} from '../server/core/app-releases.js';
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
test('Android products retain update-compatible package IDs and independent release versions',async()=>{
 for(const [app,pkg,code,version] of [['life-os-mobile','com.novax.lifeos',10,'1.36.1'],['health-mobile','com.novax.health',51,'1.36.1'],['air-mobile','com.veylqon.air',13701,'1.37.1']]){
  const c=JSON.parse(await read('apps/'+app+'/app.json')).expo;
  assert.equal(c.version,version);assert.equal(c.android.package,pkg);assert.equal(c.android.versionCode,code);
 }
 assert.equal(appServices[1][0],'ai');
 assert.equal(catalogApps[1].name,'VEYLQON AIR');
 assert.match(await read('web/core/navigation.js'),/air-app\.png/);
 assert.match(await read('web/core/mineral-hub.js'),/androidButton\('ai'\)/);
});
test('exact branded public release tags enable all three marketplace downloads',()=>{
 const items=[['life-os','VEYLQON-Life-OS'],['health','VEYLQON-Health'],['air','VEYLQON-AIR']].map(([tag,name])=>({
  tag_name:tag+'-android-v1.33.3',draft:false,prerelease:false,assets:[{name:name+'-1.33.3.apk',browser_download_url:'https://github.com/spacegost33/VEYLQON/releases/download/'+tag+'-android-v1.33.3/'+name+'-1.33.3.apk',state:'uploaded',size:12345}]
 }));
 const releases=releaseRegistry(items);
 assert.deepEqual(Object.keys(releases).sort(),['ai','health','life']);
 assert.ok(Object.values(releases).every(r=>r.version==='1.33.3'&&r.brandedUrl.includes('/VEYLQON-')));
});
test('Life OS workflow must use separate original signing credentials and fingerprint check',async()=>{
 const workflow=await read('.github/workflows/veylqon-life-android.yml');
 assert.match(workflow,/secrets\.VEYLQON_LIFE_ANDROID_KEYSTORE_BASE64/);
 assert.doesNotMatch(workflow,/secrets\.ANDROID_KEYSTORE_BASE64/);
 assert.match(workflow,/Life OS signer mismatch/);
 assert.match(workflow,/VEYLQON-Life-OS-1\.36\.1\.apk/);
});

test('AIR can publish v1.35.0 without forcing other apps to update',()=>{
 const v='1.35.0',name='VEYLQON-AIR-'+v+'.apk',tag='air-android-v'+v;
 const release=releaseRegistry([{tag_name:tag,draft:false,prerelease:false,assets:[{name,browser_download_url:'https://github.com/spacegost33/VEYLQON/releases/download/'+tag+'/'+name,state:'uploaded',size:12345}]}]);
 assert.equal(release.ai.version,v);
 assert.equal(release.health,undefined);
 assert.equal(release.life,undefined);
});
