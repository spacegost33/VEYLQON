import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {serviceFromUrl} from '../apps/air-mobile/src/standalone-model.mjs';
import {healthAirReviewSpec} from '../apps/health-mobile/src/air-health-review.mjs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('product handoffs accept only four fixed, non-command service identifiers',()=>{
 for(const service of ['health','life','learn','shop'])assert.equal(serviceFromUrl('veylqonair://air?service='+service),service);
 for(const url of ['veylqonair://air?service=health&token=secret','veylqonair://air?service=health&command=start','veylqonair://air?service=health#x','veylqonair://air?service=Health','https://other.example/?service=health','veylqonair://air?service=unknown','veylqonair://air?service=health%20'])assert.equal(serviceFromUrl(url),null);
});
test('all connected apps use packaged launch without credentials, implicit URI fallback or microphone setup',()=>{
 for(const app of ['health-mobile','life-os-mobile','learn-mobile','shop-mobile']){
  const a=JSON.parse(read('apps/'+app+'/app.json')).expo;
  assert.ok(a.plugins.includes('../shared/android/air-client/with-air-client.cjs'));
  assert.match(read('apps/'+app+'/App.js'),/import \{openAIR\} from '\.\.\/shared\/air-client'/);
 }
 const client=read('apps/shared/air-client.js'),native=read('apps/shared/android/air-client/AirClient.kt');
 assert.match(native,/setPackage\("com.veylqon.air"\)/);
 assert.match(native,/ReactMethod fun open\(promise: Promise\)/);
 assert.doesNotMatch(native,/putExtra|token|password|command=/);
 assert.doesNotMatch(client,/Linking\.openURL\(['"]veylqonair:/);
 assert.match(client,/https:\/\/veylqon.pages.dev\//);
});
test('Health is recorder and review receiver, not a second assistant',()=>{
 const app=read('apps/health-mobile/App.js'),cfg=JSON.parse(read('apps/health-mobile/app.json')).expo;
 assert.ok(cfg.android.blockedPermissions.includes('android.permission.RECORD_AUDIO'));
 assert.ok(cfg.android.permissions.includes('android.permission.FOREGROUND_SERVICE_LOCATION'));
 assert.ok(!JSON.stringify(cfg.plugins).includes('with-air-wake'));
 assert.ok(!JSON.stringify(cfg.plugins).includes('llama.rn'));
 assert.ok(!JSON.stringify(cfg.plugins).includes('expo-speech-recognition'));
 assert.doesNotMatch(app,/import.*(?:air-panel|air-wake|offline-coach|air-voice|RestingLumen)/);
 assert.match(app,/Confirm workout review/);
 assert.match(app,/sameAccount/);
 assert.match(app,/recorder\.start\(/);
 assert.match(app,/recorder\.stop\(/);
 assert.match(app,/healthAirReviewSpec\(url\)/);
 assert.match(app,/No recording action will run automatically/);
 const host=read('apps/health-mobile/src/stitch-host-model.mjs');
 assert.match(host,/validScreen/);
 assert.doesNotMatch(host,/\/api\/health\/admin/);
 const coach=read('apps/health-mobile/src/coach-experience.js');
 assert.doesNotMatch(coach,/import.*air-voice|confirmSend\(/);
 assert.match(coach,/Read-only history/);
 assert.match(coach,/api\('plan','PUT'/);
 const pkg=JSON.parse(read('apps/health-mobile/package.json'));
 for(const dep of ['llama.rn','expo-speech','expo-speech-recognition'])assert.ok(!pkg.dependencies[dep]);
 assert.doesNotMatch(read('apps/health-mobile/with-reminder.js'),/NovaLocalModel/);
});
test('Health review link is typed, literal, and never direct execution',()=>{
 for(const sport of ['run','walk','cycle','hike'])for(const phase of ['start','pause','resume','finish']){
  const v=healthAirReviewSpec('novahealth://air?review='+sport+'.'+phase);
  assert.equal(v.sport,sport[0].toUpperCase()+sport.slice(1));assert.equal(v.phase,phase);assert.ok(Object.isFrozen(v));
 }
 for(const url of ['novahealth://air','novahealth://air?review=run.start&force=true','novahealth://air?review=run.start#x','novahealth://air?review=run.start%20'])assert.equal(healthAirReviewSpec(url),null);
});

test('each companion bundle explicitly watches shared AIR source and resolves its own modules',()=>{
 for(const app of ['health-mobile','life-os-mobile','learn-mobile','shop-mobile']){
  const config=read('apps/'+app+'/metro.config.js');
  assert.match(config,/getDefaultConfig\(__dirname\)/);
  assert.match(config,/config\.watchFolders=.*path\.resolve\(__dirname,'\.\.\/shared'\)/);
  assert.match(config,/path\.resolve\(__dirname,'\.\.\/air-mobile\/assets'\)/);
  assert.match(config,/config\.resolver\.nodeModulesPaths=\[path\.join\(__dirname,'node_modules'\)\]/);
 }
 assert.match(read('apps/learn-mobile/metro.config.js'),/path\.resolve\(__dirname,'\.\.\/\.\.\/web\/core'\)/);
});
