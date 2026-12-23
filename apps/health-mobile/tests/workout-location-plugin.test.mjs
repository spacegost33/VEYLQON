import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
import helper from '../scripts/patch-health-location.cjs';
const req=createRequire(import.meta.url);
test('the pinned Expo location service receives guarded, app-local notification updates',()=>{
 const src=process.env.EXPO_LOCATION_SOURCE||path.join(path.dirname(req.resolve('expo-location/package.json')),'android/src/main/java/expo/modules/location/services/LocationTaskService.kt');
 const original=fs.readFileSync(src,'utf8');const result=helper.transformLocationService(original);
 assert.match(result,/mChannelId\?\.endsWith\(":nova-health-location-v1"\)/);
 assert.match(result,/ContextCompat.RECEIVER_NOT_EXPORTED/);
 assert.match(result,/notify\(mServiceId, buildServiceNotification\(live\)\)/);
 assert.match(result,/fun stop\(\) \{\s*stopWorkoutUpdates\(\)/);
 assert.match(result,/override fun onDestroy\(\) \{\s*stopWorkoutUpdates\(\)/);
 assert.match(result,/workoutReceiver !== this/);
 assert.match(result,/snapshot < workoutLastSnapshot/);
 assert.match(result,/setUsesChronometer\(ticking\)/);
 assert.equal(helper.transformLocationService(result),result);
});
test('unknown Expo source fails clearly instead of silently applying an unsafe patch',()=>{
 assert.throws(()=>helper.transformLocationService('class DifferentLocationService'),/Unsupported expo-location/);
});
