import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {COMMAND_MODE_DISCLOSURE,commandModeState,commandActionGate} from '../src/command-mode.mjs';
const account='https://veylqon-api.spacegostchess7.workers.dev|user_01';
const other='https://veylqon-api.spacegostchess7.workers.dev|user_02';
const ready={account,available:true,packReady:true,status:'enrolled',enabled:true,commandMode:false};
const active={...ready,commandMode:true};
const matched={account,expectedAccount:account,status:active,voiceTurn:true,verifiedOwner:true,foreground:true,ownerTest:true};

test('Command Mode cannot be enabled or shown active without the current enrolled account and pinned pack',()=>{
 assert.equal(commandModeState(account,ready).state,'ready');
 assert.equal(commandModeState(account,active).active,true);
 for(const status of [null,{...active,account:other},{...active,available:false},{...active,packReady:false},{...active,status:'enrollment_invalid'},{...active,enabled:false}]) {
  assert.equal(commandModeState(account,status).active,false);
  assert.equal(commandModeState(account,status).canActivate,false);
 }
 assert.equal(commandModeState('https://example.com|local-device',active).active,false);
});
test('spoken protected actions require native evidence, mode, foreground and current account',()=>{
 assert.equal(commandActionGate(matched).allowed,true);
 for(const update of [{verifiedOwner:false},{verifiedOwner:undefined},{verifiedOwner:'true'},{voiceTurn:undefined},{voiceTurn:false},{foreground:false},{expectedAccount:other},{status:ready},{status:{...active,account:other}},{status:null},{status:{...active,packReady:false}}])
  assert.equal(commandActionGate({...matched,...update}).allowed,false,JSON.stringify(update));
});
test('a standard typed manual command can run, but not a spoofed spoken command, guest voice, or protected typed action',()=>{
 const manual={account,expectedAccount:account,status:{account,available:false,enabled:false,commandMode:false},voiceTurn:false,verifiedOwner:false,foreground:true,ownerTest:false};
 assert.equal(commandActionGate(manual).allowed,true);
 for(const update of [{voiceTurn:true},{ownerTest:true},{ownerTest:undefined},{status:{...manual.status,enabled:true}},{status:{...manual.status,commandMode:true}},{status:null}])
  assert.equal(commandActionGate({...manual,...update}).allowed,false,JSON.stringify(update));
});
test('mode activation is isolated and requires owner profile, device credential, local model, explicit scope approval',()=>{
 for(const text of ['you permit separately','experimental speaker filter','replayed or synthetic','not secure authentication','device credential','signed-in account and device'])
  assert.ok(COMMAND_MODE_DISCLOSURE.includes(text),text);
 const mod=readFileSync(new URL('../../shared/android/owner-voice/AirOwnerVoiceModule.kt',import.meta.url),'utf8');
 assert.match(mod,/fun setCommandMode\(account:String,active:Boolean,promise:Promise\)/);
 const portion=mod.slice(mod.indexOf('fun setCommandMode('),mod.indexOf('fun captureCommand('));
 assert.match(portion,/requireCredentialChange\(account,promise\)/);
 assert.match(portion,/OwnerVoiceStatus\.ENROLLED/);
 assert.match(portion,/visible\(\)!=null&&unlocked\(\)&&OwnerVoiceRuntime\.setCommandMode\(ctx,account,true\)/);
 assert.match(portion,/if\(!active\)[\s\S]*?if\(operation\.isNotEmpty\(\)\)cancel\(\)/);
 assert.match(mod,/setCommandMode\(ctx,account,false\)&&OwnerVoiceRuntime\.session\(ctx,account\)[\s\S]*?\.revoke\(\)/);
 assert.match(mod,/putString\("account",account\)/);
 const runtime=readFileSync(new URL('../../shared/android/owner-voice/OwnerVoiceRuntime.kt',import.meta.url),'utf8');
 assert.match(runtime,/accountFile\(context,subject,"air-owner-command-v1"\)/);
 assert.match(runtime,/enabled\(context,subject\) && packReady\(context\)/);
 assert.match(runtime,/file\.writeText\("1"\); commandModeActive\(context,subject\)/);
 assert.match(runtime,/if\(!setCommandMode\(context,subject,false\)\)return false/);
});

test('research speaker and ASR native construction fail closed under insufficient/unknown memory',()=>{
 const engine=readFileSync(new URL('../../shared/android/owner-voice/OwnerVoiceEngine.kt',import.meta.url),'utf8');
 const session=readFileSync(new URL('../../shared/android/owner-voice/OwnerVoiceSession.kt',import.meta.url),'utf8');
 assert.match(engine,/MIN_TOTAL_BYTES = 2_000_000_000L/);
 assert.match(engine,/MIN_AVAILABLE_BYTES = 650_000_000L/);
 assert.match(engine,/!lowMemory && total >= MIN_TOTAL_BYTES && available >= MIN_AVAILABLE_BYTES && available <= total/);
 assert.match(engine,/manager\.getMemoryInfo\(info\)[\s\S]*permits\(info\.totalMem, info\.availMem, info\.lowMemory\)/);
 assert.match(engine,/OwnerVoiceAdmission\.requireMemory\(context\)\s*extractor = SpeakerEmbeddingExtractor\(/);
 assert.match(engine,/OwnerVoiceAdmission\.requireMemory\(context\)\s*recognizer = OfflineRecognizer\(/);
 assert.equal((session.match(/!OwnerVoiceAdmission\.permits\(appContext\)/g)||[]).length,2);
 assert.match(COMMAND_MODE_DISCLOSURE,/2 GB reported RAM and at least 650 MB available/);
});

test('only native matched handoffs enable Command Mode actions; explicit wake off disarms',()=>{
 const wake=readFileSync(new URL('../native/AirWake.kt',import.meta.url),'utf8');
 assert.match(wake,/clearHandoff\(\)\{[^\n]*verifiedHandoffOwner=false/);
 assert.match(wake,/verifiedHandoffOwner=transcript!=null&&verifiedOwner/);
 assert.match(wake,/putBoolean\("verifiedOwner",verifiedHandoffOwner\)\s+clearHandoff\(\)/);
 assert.match(wake,/if\(!verifiedOwner\|\|!OwnerVoiceRuntime\.commandModeActive\(this,sessionAccount\)\)/);
 assert.match(wake,/fallback\(text,"Open AIR to continue",verifiedOwner\)/);
 assert.match(wake,/private fun turnOff\(\)\{[\s\S]*?OwnerVoiceRuntime\.setCommandMode\(this,sessionAccount,false\)/);
 const controls=readFileSync(new URL('../native/AirPhoneControls.kt',import.meta.url),'utf8');
 assert.match(controls,/fun controlAllowed\(ctx:Context\):Boolean[\s\S]*?OwnerVoiceRuntime\.commandModeActive\(ctx,account\)/);
 const app=readFileSync(new URL('../App.js',import.meta.url),'utf8');
 assert.match(app,/runRef\.current\(data\.transcript,true,data\.verifiedOwner===true\)/);
 assert.match(app,/commandActionGate\(\{account,expectedAccount:context\.current\.account,status,voiceTurn,verifiedOwner/);
 const workflow=readFileSync(new URL('../../../.github/workflows/veylqon-air-android.yml',import.meta.url),'utf8');
 assert.match(workflow,/inputs\.air_neural_voice && inputs\.air_owner_experimental\) && 'veylqon-air-command-mode-research-signed-apk'/);
});
