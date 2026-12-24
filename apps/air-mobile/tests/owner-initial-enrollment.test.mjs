import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initialVoicePrompt,canStartInitialVoice,initialVoiceDisclosure} from '../../health-mobile/src/owner-voice-enrollment.mjs';

test('initial voice practice uses four natural, non-empty and different prompts in each supported language',()=>{
    for(const language of ['en','kn','hi']){
        const prompts=Array.from({length:4},(_,index)=>initialVoicePrompt(language,index+1));
        assert.equal(new Set(prompts).size,4);
        assert.ok(prompts.every(prompt=>prompt.length>15));
    }
    assert.equal(initialVoicePrompt('auto',1),initialVoicePrompt('en',1));
    for(const step of [0,5,1.5,null,undefined])assert.equal(initialVoicePrompt('en',step),'');
});
test('initial capture cannot begin without active signed-in identity and verified model pack',()=>{
    const valid={account:'owner-1',status:{available:true,packReady:true},foreground:true,busy:false,disabled:false};
    assert.equal(canStartInitialVoice(valid),true);
    for(const a of [{account:''},{account:null},{account:1},{status:null},{status:{available:false,packReady:true}},{status:{available:true,packReady:false}},{foreground:false},{busy:true},{disabled:true}])
        assert.equal(canStartInitialVoice({...valid,...a}),false);
});
test('initial disclosure includes practice-only use, final confirmation, account-safe authentication limit, and local-only storage',()=>{
    const copy=initialVoiceDisclosure();
    for(const phrase of ['not executed','not sent to a server','device credentials','independent voice match','final confirmation','encrypted numerical template','experimental filter','no ongoing conversation'])
        assert.ok(copy.includes(phrase),phrase);
});
test('native initial-command bridge captures guided rehearsals and enables filter only after enrolled result',()=>{
    const source=readFileSync(new URL('../../shared/android/owner-voice/AirOwnerVoiceModule.kt',import.meta.url),'utf8');
    assert.match(source,/fun enrollInitialCommands\(account:String,promise:Promise\)=startEnrollment\(account,true,true,promise\)/);
    assert.match(source,/if\(requireOnSave&&result==OwnerVoiceResult\.Enrolled\)\{/);
    assert.match(source,/visible\(\)!=null&&unlocked\(\)&&OwnerVoiceRuntime\.setEnabled\(ctx,account,true\)/);
    const session=readFileSync(new URL('../../shared/android/owner-voice/OwnerVoiceSession.kt',import.meta.url),'utf8');
    assert.ok(session.indexOf('prompt(5)')<session.indexOf('store.save('));
    assert.ok(session.indexOf('prompt(5)')>=0);
});
test('owner UI never launches practice automatically without an explicit entry token and consent',()=>{
    const ui=readFileSync(new URL('../../health-mobile/src/owner-voice-settings.js', import.meta.url),'utf8');
    assert.match(ui,/autoStartToken==null/);
    assert.match(ui,/if\(!await consent\(/);
    assert.match(ui,/if\(!alive.current\|\|latest.current!==account\|\|!operation.current\|\|AppState.currentState!=='active'\)/);
    assert.match(ui,/Confirm, save and require my voice/);
    assert.match(ui,/No command runs/);
});
