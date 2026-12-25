import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Module from 'node:module';
const require=createRequire(import.meta.url);
test('standalone plugin registers bounded phone controls with no accessibility service',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'air-phone-plugin-'));
 const manifest={manifest:{application:[{}]}};
 const main={contents:'val packageList = PackageList(this).packages.apply {'};
 const permissions=[];
 const fixture={
   AndroidConfig:{Permissions:{withPermissions:(c,ps)=>{permissions.push(...ps);return c;}}},
   withAndroidManifest:(config,callback)=>{callback({modResults:manifest});return config;},
   withMainApplication:(config,callback)=>{callback({modResults:main,modRequest:{platformProjectRoot:dir}});return config;}
 };
 const loader=Module._load;
 try{
   Module._load=function(request,...args){if(request==='expo/config-plugins')return fixture;return loader.call(this,request,...args);};
   const plugin=require('../with-phone-controls.js');
   assert.throws(()=>plugin({android:{package:'com.novax.health'}}),/standalone/);
   plugin({android:{package:'com.veylqon.air'}});
   plugin({android:{package:'com.veylqon.air'}});
   assert.deepEqual([...new Set(permissions)],['com.android.alarm.permission.SET_ALARM','android.permission.MODIFY_AUDIO_SETTINGS']);
   assert.doesNotMatch(JSON.stringify(manifest),/BIND_ACCESSIBILITY_SERVICE|android.accessibilityservice.AccessibilityService|AirExplicitScrollService/);
   assert.equal(manifest.manifest.queries[0].package.length,10);
   assert.equal((main.contents.match(/add\(AirPhoneControlsPackage\(\)\)/g)||[]).length,1);
   const base=join(dir,'app/src/main');
   await assert.rejects(readFile(join(base,'res/xml/air_explicit_scroll_service.xml'),'utf8'),{code:'ENOENT'});
   const kotlin=await readFile(join(base,'java/com/veylqon/air/AirPhoneControls.kt'),'utf8');
   assert.match(kotlin,/class AirPhoneControlsPackage/);
   assert.match(kotlin,/Settings\.Panel\.ACTION_WIFI/);
   assert.match(kotlin,/Settings\.Panel\.ACTION_INTERNET_CONNECTIVITY/);
   assert.match(kotlin,/Settings\.ACTION_BLUETOOTH_SETTINGS/);
   assert.match(kotlin,/AIR has not changed it/);
   assert.doesNotMatch(kotlin,/setWifiEnabled\(|setDataEnabled\(|BluetoothAdapter\.enable\(|Settings\.(?:Global|System)\.put/);
   assert.match(kotlin,/fun executeBackground\(/);
   assert.match(kotlin,/Intent\.ACTION_SENDTO,Uri.fromParts\("smsto"/);
   assert.doesNotMatch(kotlin,/AccessibilityService|dispatchGesture|openAccessibilitySettings|SmsManager\.|rootInActiveWindow|getRootInActiveWindow|takeScreenshot\(/);
 }finally{Module._load=loader;await rm(dir,{recursive:true,force:true});}
});
