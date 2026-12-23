import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wakeAccountKey,wakeNonce,canArmWake} from '../src/air-wake-model.mjs';
test('wake permissions do not cross account or API origin boundaries',()=>{
   const beta='https://veylqon-beta.example',prod='https://veylqon.example';
   assert.notEqual(wakeAccountKey(beta,'a'),wakeAccountKey(prod,'a'));
   assert.notEqual(wakeAccountKey(beta,'a'),wakeAccountKey(beta,'b'));
   for(const account of [null,{},'', 'a|b'])assert.equal(wakeAccountKey(beta,account),'');
   assert.equal(wakeAccountKey('http://example.com','a'),'');
});
test('the notification handoff rejects ordinary or malformed deep links',()=>{
   assert.equal(wakeNonce('novahealth://air'),null);
   assert.equal(wakeNonce('novahealth://air?wake=foo'),null);
   const nonce='12345678-1234-1234-1234-123456789012';
   assert.equal(wakeNonce('novahealth://air?wake='+nonce),nonce);
   assert.equal(wakeNonce('novahealth://air?wake='+nonce+'&ignored=true'),null);
});
test('automatic wake never arms while unsigned in, disabled, backgrounded, activated, revoked or OS permission absent',()=>{
   const allowed={key:'https://beta.example|a',enabled:true,active:true,mode:'in_app',mic:true,notifications:true,activated:false};
   assert.equal(canArmWake(allowed),true);
   assert.equal(canArmWake({...allowed,mode:'background'}),true);
   for(const value of [{key:''},{enabled:false},{active:false},{mode:'off'},{mode:'invalid'},{mic:false},{notifications:false},{activated:true}]){
       assert.equal(canArmWake({...allowed,...value}),false);
   }
});
