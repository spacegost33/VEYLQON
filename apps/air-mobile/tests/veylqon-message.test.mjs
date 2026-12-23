import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVeylqonMessenger,parseVeylqonMessage,isVeylqonMessageIntent} from '../src/veylqon-message.mjs';
const origin='https://beta.example.test';
const owner='11111111-1111-1111-1111-111111111111';
const friend='22222222-2222-2222-2222-222222222222';
const other='33333333-3333-3333-3333-333333333333';
const mid='44444444-4444-4444-4444-444444444444';
const session={origin,token:'local-session',user:{id:owner,emailRequired:true,emailVerified:true}};
const person=(id=friend,name='Rohan',username='rohan')=>({id,name,username,avatar:'ignored'});
const response=(status,value)=>({status,ok:status>=200&&status<300,json:async()=>value});
const command=parseVeylqonMessage('Hey AIR, send VEYLQON message to @rohan saying Meet at  6:30. Thanks!');
function fixture(items,postReply=response(201,{id:mid}),timeoutMs=1000){
 const calls=[];
 const messenger=createVeylqonMessenger({origin,timeoutMs,fetcher:async(url,options)=>{
  calls.push({url,options});
  if(options.method==='GET')return response(200,{items});
  if(typeof postReply==='function')return postReply(url,options);
  return postReply;
 }});
 return {messenger,calls};
}
test('strict explicit command preserves body and rejects malformed commands',()=>{
 assert.deepEqual(command,{type:'veylqon-message',recipient:'@rohan',body:'Meet at  6:30. Thanks!'});
 assert.equal(parseVeylqonMessage('send VEYLQON message to Rohan saying hi').recipient,'Rohan');
 assert.equal(isVeylqonMessageIntent('send VEYLQON message to Rohan'),true);
 assert.equal(parseVeylqonMessage('send VEYLQON message to Rohan'),null);
 assert.equal(parseVeylqonMessage('don’t send VEYLQON message to Rohan saying hi'),null);
 assert.equal(parseVeylqonMessage('send Instagram message to Rohan saying hi'),null);
 assert.equal(parseVeylqonMessage('send VEYLQON message to @bad? saying hi'),null);
 assert.equal(parseVeylqonMessage('send VEYLQON message to Rohan saying '+ 'x'.repeat(1001)),null);
});
test('authenticated lookup only and exact scoped confirmation, one POST with exact body',async()=>{
 const {messenger,calls}=fixture([person(other,'Unrelated','rohan123'),person()]);
 await assert.rejects(messenger.prepare({command,session,allowed:false}),/permission/);
 await assert.rejects(messenger.prepare({command,session:{...session,user:{id:owner,emailRequired:true,emailVerified:false}},allowed:true}),/verified/);
 assert.equal(calls.length,0);
 const result=await messenger.prepare({command,session,allowed:true});
 assert.equal(result.status,'ready');assert.equal(result.draft.recipient.username,'rohan');
 assert.deepEqual(Object.keys(result.draft),['recipient','body']);
 assert.equal(Object.isFrozen(result.draft),true);
 assert.equal(calls[0].url,origin+'/api/health/social/people?q=%40rohan');
 assert.equal(calls[0].options.headers.Authorization,'Bearer local-session');
 assert.equal(calls[0].options.body,undefined);
 await assert.rejects(messenger.send({draft:result.draft,session,allowed:true}),/confirm/);
 await assert.rejects(messenger.send({draft:{...result.draft},session,allowed:true,confirmed:true}),/confirm/);
 await assert.rejects(messenger.send({draft:result.draft,session:{...session,token:'another'},allowed:true,confirmed:true}),/confirm/);
 await assert.rejects(messenger.send({draft:result.draft,session,allowed:false,confirmed:true}),/permission/);
 assert.equal(calls.length,1);
 assert.deepEqual(await messenger.send({draft:result.draft,session,allowed:true,confirmed:true}),{id:mid,recipient:'rohan'});
 assert.equal(calls.length,2);
 assert.equal(calls[1].url,origin+'/api/health/inbox/threads/'+friend);
 assert.equal(calls[1].options.method,'POST');
 assert.deepEqual(JSON.parse(calls[1].options.body),{body:command.body});
 assert.equal(calls[1].options.redirect,'error');
 await assert.rejects(messenger.send({draft:result.draft,session,allowed:true,confirmed:true}),/confirm/);
 assert.equal(calls.length,2);
});
test('same names, fuzzy matches, omitted self, and capped result never guess',async()=>{
 let {messenger,calls}=fixture([person(),person(other,'Rohan','rohan2')]);
 const name=parseVeylqonMessage('send VEYLQON message to Rohan saying hi');
 let r=await messenger.prepare({command:name,session,allowed:true});
 assert.equal(r.status,'recipient-needed');assert.deepEqual(r.options.map(p=>p.username),['rohan','rohan2']);assert.equal(calls.length,1);
 ({messenger}=fixture([person(friend,'Rohan Kumar','rohan')]));
 r=await messenger.prepare({command:name,session,allowed:true});assert.equal(r.status,'recipient-needed');
 ({messenger}=fixture([person(owner,'Rohan','rohan')]));
 r=await messenger.prepare({command:name,session,allowed:true});assert.equal(r.status,'recipient-needed');
 const capped=[person(),...Array.from({length:19},(_,i)=>person(i.toString(16).padStart(8,'0')+'-1111-1111-1111-111111111111','Other '+i,'rohan'+i))];
 ({messenger}=fixture(capped));r=await messenger.prepare({command:name,session,allowed:true});assert.equal(r.status,'recipient-needed');
 r=await messenger.prepare({command,session,allowed:true});assert.equal(r.status,'ready');
});
test('rejection, timeout, abort, malformed success all consume once, never fallback or repeat',async()=>{
 for(const post of [response(403,{error:'denied'}),response(500,{}),response(201,{}),async()=>{throw Error('network')} ,async(_url,opt)=>new Promise((_,reject)=>opt.signal.addEventListener('abort',()=>reject(Error('timed out')),{once:true}))]){
  const {messenger,calls}=fixture([person()],post,10);
  const {draft}=await messenger.prepare({command,session,allowed:true});
  await assert.rejects(messenger.send({draft,session,allowed:true,confirmed:true}),e=>/not permitted|could not be confirmed/.test(e.message));
  await assert.rejects(messenger.send({draft,session,allowed:true,confirmed:true}),/confirm/);
  assert.equal(calls.length,2);
  assert.equal(calls.filter(c=>c.options.method==='POST').length,1);
 }
});
test('post response body timeout is uncertain and consumes the review ticket',async()=>{
 const {messenger,calls}=fixture([person()],{status:201,ok:true,json:()=>new Promise(()=>{})},10);
 const {draft}=await messenger.prepare({command,session,allowed:true});
 await assert.rejects(messenger.send({draft,session,allowed:true,confirmed:true}),e=>e.deliveryUncertain===true);
 await assert.rejects(messenger.send({draft,session,allowed:true,confirmed:true}),/confirm/);
 assert.equal(calls.length,2);
});
