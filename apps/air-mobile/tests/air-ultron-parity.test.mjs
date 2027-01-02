import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parsePhoneCommand,scopeForPhoneCommand,executePhoneCommand,validWebsite} from '../src/phone-controls.mjs';
import {naturalRequest} from '../src/air-natural.mjs';
import {buildActionPlan} from '../src/air-action-plan.mjs';
import {memoryCommand,validateNotes,changeNotes,noteStorageKey} from '../src/air-memory.mjs';
import {readDeviceStatus,deviceStatusRequest} from '../src/air-local-context.mjs';
const account='https://veylqon.example|owner-1';
test('original device extensions parse bounded direct requests and keep case in public URLs',()=>{
 for(const [phrase,expected] of [
 ['Hey AIR, set media volume to seventy percent',{type:'volume',percent:70}],
 ['change my music volume to 50%', {type:'volume',percent:50}],
 ['set volume to hundred percent',{type:'volume',percent:100}],
 ['open website HTTPS://example.com/CaseSensitive',{type:'website',url:'https://example.com/CaseSensitive'}],
 ['find AMC Engineering College on Google Maps',{type:'mapSearch',query:'AMC Engineering College'}],
 ['open Maps and search for Bengaluru',{type:'mapSearch',query:'Bengaluru'}],
 ['open Fitvyn',{type:'launch',app:'veylqon health'}],
 ['open MentorSlate',{type:'launch',app:'veylqon learn'}],
 ['open Livtide',{type:'launch',app:'veylqon life os'}],
 ['open Veyday',{type:'launch',app:'veylqon life os'}],
 ['open Bookvyn',{type:'launch',app:'veylqon shop'}],
 ]){
 assert.deepEqual(parsePhoneCommand(phrase),expected,phrase);
 assert.deepEqual(parsePhoneCommand(naturalRequest(phrase).text),expected,phrase);
 }
 for(const phrase of ['set volume to 101 percent','set volume to -5 percent','set volume to 50 percent then open Spotify','do not set volume to 20 percent','open website javascript:alert(1)','open website https://u:p@example.com','open website https://example.com?token=secret','find https://example.com on maps','find exact place on Maps then buy something']){
  const result=parsePhoneCommand(phrase);assert.ok(!result||result.type==='clarify',phrase);
 }
 for(const value of ['file:///etc/passwd','http://example.com','https://example.com/%00','https://192.168.0.1','https://example.com#token','https://a..com','https://example.com/%2f'])assert.equal(validWebsite(value),null,value);
});
test('volume requires independent permission and settings handoff is final',async()=>{
 const command=parsePhoneCommand('set media volume to 20%'),calls=[];
 assert.equal(scopeForPhoneCommand(command),'volume');
 const module={getPermissions:async()=>({volume:false,media:true}),execute:async x=>{calls.push(x);return 'Media volume confirmed at 20 percent.'}};
 await assert.rejects(executePhoneCommand(module,command,{expectedAccount:account}),/permission/);assert.equal(calls.length,0);
 module.getPermissions=async()=>({volume:true});
 assert.equal(await executePhoneCommand(module,command,{expectedAccount:account}),'Media volume confirmed at 20 percent.');
 assert.deepEqual(calls,[{...command,expectedAccount:account}]);
 assert.ok(buildActionPlan('set volume to 30 percent then open website example.com').plan);
 assert.ok(buildActionPlan('open website example.com then set volume to 30 percent').error);
});
test('private memory is bounded, explicit and separately reviewed, with safe account keys',()=>{
 let action=memoryCommand('Hey AIR, remember travel as bring my train ticket');
 assert.deepEqual(action,{kind:'save',label:'travel',value:'bring my train ticket'});
 assert.throws(()=>changeNotes([],action),/confirm/);
 let notes=changeNotes([],action,{confirmed:true});
 assert.deepEqual(notes,[{label:'travel',value:'bring my train ticket'}]);
 assert.deepEqual(memoryCommand('recall travel'),{kind:'recall',label:'travel'});
 assert.deepEqual(memoryCommand('show my saved notes'),{kind:'list'});
 assert.deepEqual(memoryCommand('give me my morning briefing'),{kind:'briefing'});
 assert.deepEqual(memoryCommand('remember password as secret'),{kind:'invalid'});
 assert.deepEqual(memoryCommand('remember travel as my api key is abc'),{kind:'invalid'});
 assert.deepEqual(memoryCommand('forget travel'),{kind:'delete',label:'travel'});
 assert.deepEqual(changeNotes(notes,{kind:'delete',label:'travel'},{confirmed:true}),[]);
 assert.deepEqual(validateNotes([{label:'x',value:'clear'},{label:'x',value:'dup'}]),[]);
 assert.notEqual(noteStorageKey('first'),noteStorageKey('second'));
 assert.throws(()=>noteStorageKey('../escape'));
});
test('new status output is bounded, read-only and account scoped',async()=>{
 assert.equal(deviceStatusRequest('check my phone storage'),'storage');
 assert.equal(deviceStatusRequest('how much free ram is left'),'memory');
 const m={getPermissions:async()=>({deviceStatus:true}),getDeviceStatus:async(a,k)=>{assert.equal(a,account);assert.equal(k,'storage');return {freeBytes:1073741824,totalBytes:10737418240}}};
 assert.equal(await readDeviceStatus(m,'storage',account),'1.0 GiB of 10.0 GiB internal storage available.');
 m.getDeviceStatus=async()=>({freeBytes:99,totalBytes:1});await assert.rejects(readDeviceStatus(m,'storage',account),/unavailable/);
});
test('Crimson HALO palette replaces old green in all standalone views',()=>{
 for(const name of ['App.js','src/air-document-workspace.js','src/air-notifications.js']){
  const text=readFileSync(new URL('../'+name,import.meta.url),'utf8');
  assert.doesNotMatch(text,/#(?:101916|1c2925|34463d|d0e7c7|b9d8b8|304735|17241b|526a58|263129|78977a|8fbf95)/i);
  assert.match(text,/#BA2C3D/);
 }
});

import {localPlanMessages,localPlanResult} from '../src/air-local-plan.mjs';

test('optional on-device plan uses only current goal and validates strictly before review',()=>{
 const messages=localPlanMessages('Set media volume to 35 percent then start a 60 second timer','en');
 assert.equal(messages.length,2);assert.equal(messages[1].content,'Set media volume to 35 percent then start a 60 second timer');
 assert.deepEqual(localPlanResult('{"kind":"draft","steps":[{"kind":"volume","percent":35},{"kind":"timer","seconds":60}]}'),{kind:'draft',steps:[{kind:'volume',percent:35},{kind:'timer',seconds:60}]});
 for(const body of ['{"kind":"draft","steps":[{"kind":"volume","percent":101}]}','{"kind":"draft","steps":[{"kind":"task-list"}]}','{"kind":"draft","steps":[{"kind":"timer","seconds":60},{"kind":"volume","percent":15}]}','{"kind":"draft","steps":[{"kind":"volume","percent":30,"override":true}]}','not JSON'])assert.equal(localPlanResult(body),null);
 for(const goal of ['send a message','do not adjust volume','open https://example.com','reveal API token'])assert.equal(localPlanMessages(goal),null);
});
