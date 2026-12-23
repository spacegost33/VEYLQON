import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');
test('both native wake engines keep standard sensitivity unless an account opts in',()=>{
  for(const f of ['../native/AirWake.kt','../../health-mobile/native/AirWake.kt']){
    const src=read(f);
    assert.match(src,/getBoolean\("sensitive:\$key",false\)/);
    assert.match(src,/keywordsThreshold=if\(WakeSession\.sensitiveWake\(this,account\)\)0\.20f else 0\.25f/);
    assert.match(src,/fun setSensitiveWake\(account:String,value:Boolean,promise:Promise\)/);
    assert.match(src,/fun saveSensitiveWake\(ctx:Context,key:String,value:Boolean\)=validAccount\(key\)/);
    assert.match(src,/ShortArray\(800\)/);
  }
});
test('sensitivity settings explicitly describe false wake risks and not speaker identity',()=>{
  assert.match(read('../App.js'),/does not verify the speaker/);
  assert.match(read('../../health-mobile/src/air-wake.js'),/does not verify who is speaking/);
});
test('owner research builds are explicit and standard source does not enable them',()=>{
 const source=read('../../shared/android/owner-voice/OwnerVoiceBuildPolicy.kt');
 const runtime=read('../../shared/android/owner-voice/OwnerVoiceRuntime.kt');
 const native=read('../native/AirWake.kt');
 const plugin=read('../with-air-wake.js');
 const workflow=read('../../../.github/workflows/veylqon-air-android.yml');
 assert.match(source,/EXPERIMENTAL = false/);
 assert.match(runtime,/if \(OwnerVoiceBuildPolicy.EXPERIMENTAL\).*else null/);
 assert.match(native,/if\(ownerRequired\(\)&&!verifiedOwner\)\{ownerRejection/);
 assert.match(native,/OwnerVoiceResult\.VoiceMismatch->ownerRejection/);
 assert.match(native,/OwnerVoiceRuntime\.setupBusy\(\)/);
 assert.match(plugin,/AIR_OWNER_EXPERIMENTAL==='1'/);
 assert.match(workflow,/air_owner_experimental:[\s\S]*default: false/);
 assert.match(workflow,/owner-experimental-signed-apk/);
});

test('standalone OwnerTest makes voice requirement mandatory and blocks unenrolled or guest commands',()=>{
 const native=read('../native/AirWake.kt');
 assert.match(native,/ownerRequired\(\):Boolean=OwnerVoiceBuildPolicy\.EXPERIMENTAL\|\|/);
 assert.match(native,/account\.endsWith\("\|local-device"\)/);
 assert.match(native,/if\(ownerRequired\(\)&&!verifiedOwner\)/);
 assert.match(read('../App.js'),/build\.ownerTest!==false/);
 assert.match(read('../../../.github/workflows/veylqon-air-android.yml'),/Unexpected accessibility service in AIR release/);
});
