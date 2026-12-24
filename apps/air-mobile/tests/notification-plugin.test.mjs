import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Module from 'node:module';
const require=createRequire(import.meta.url);
test('optional native notification listener is standalone AIR only and adds no general permission',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'air-notification-plugin-'));
 const manifest={manifest:{application:[{}]}};
 const main={contents:'val packageList = PackageList(this).packages.apply {'};
 const fixture={withAndroidManifest:(config,callback)=>{callback({modResults:manifest});return config;},withMainApplication:(config,callback)=>{callback({modResults:main,modRequest:{platformProjectRoot:dir}});return config;}};
 const old=Module._load;const value=process.env.AIR_WAKE_ENABLED;const notification=process.env.AIR_NOTIFICATION_ACCESS_ENABLED;
 try{
  process.env.AIR_WAKE_ENABLED='1';process.env.AIR_NOTIFICATION_ACCESS_ENABLED='1';Module._load=function(request,...args){return request==='expo/config-plugins'?fixture:old.call(this,request,...args)};
  const plugin=require('../with-notifications.js');
  assert.throws(()=>plugin({android:{package:'com.novax.health'}}),/standalone/);
  plugin({android:{package:'com.veylqon.air'}});plugin({android:{package:'com.veylqon.air'}});
  const [service]=manifest.manifest.application[0].service;
  assert.equal(manifest.manifest.application[0].service.length,1);
  assert.equal(service.$['android:exported'],'false');
  assert.equal(service.$['android:permission'],'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE');
  assert.equal(service['intent-filter'][0].action[0].$['android:name'],'android.service.notification.NotificationListenerService');
  assert.equal(manifest.manifest['uses-permission'],undefined);
  assert.doesNotMatch(JSON.stringify(manifest),/BIND_ACCESSIBILITY_SERVICE|QUERY_ALL_PACKAGES|READ_SMS/);
  assert.equal((main.contents.match(/add\(AirNotificationsPackage\(\)\)/g)||[]).length,1);
  const java=join(dir,'app/src/main/java/com/veylqon/air');
  assert.match(await readFile(join(java,'AirNotifications.kt'),'utf8'),/class AirNotificationListener/);
  delete process.env.AIR_NOTIFICATION_ACCESS_ENABLED;
  plugin({android:{package:'com.veylqon.air'}});
  assert.equal(manifest.manifest.application[0].service.length,0);
  assert.doesNotMatch(main.contents,/AirNotificationsPackage/);
  await assert.rejects(readFile(join(java,'AirNotifications.kt'),'utf8'),{code:'ENOENT'});
  await assert.rejects(readFile(join(java,'AirNotificationPolicy.kt'),'utf8'),{code:'ENOENT'});
  assert.doesNotMatch(await readFile(join(java,'AirNotificationStub.kt'),'utf8'),/class AirNotificationListener|ReactPackage/);

 }finally{Module._load=old;if(value===undefined)delete process.env.AIR_WAKE_ENABLED;else process.env.AIR_WAKE_ENABLED=value;if(notification===undefined)delete process.env.AIR_NOTIFICATION_ACCESS_ENABLED;else process.env.AIR_NOTIFICATION_ACCESS_ENABLED=notification;await rm(dir,{recursive:true,force:true})}
});
