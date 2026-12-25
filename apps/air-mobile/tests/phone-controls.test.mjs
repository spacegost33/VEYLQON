import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePhoneCommand,phoneCommandPreview,scopeForPhoneCommand,executePhoneCommand,normalizePhoneNumber,isPhoneControlCommand} from '../src/phone-controls.mjs';
test('exact alarm times, 12 and 24 hour, no guessed ambiguous time',()=>{
 assert.deepEqual(parsePhoneCommand('Hey AIR, set an alarm for 6:30 AM'),{type:'alarm',hour:6,minute:30});
 assert.deepEqual(parsePhoneCommand('set alarm at 23:45'),{type:'alarm',hour:23,minute:45});
 assert.deepEqual(parsePhoneCommand('alarm for 12 pm'),{type:'alarm',hour:12,minute:0});
 assert.deepEqual(parsePhoneCommand('wake me at 12 am'),{type:'alarm',hour:0,minute:0});
 assert.deepEqual(parsePhoneCommand('set alarm at six thirty in'),{type:'clarify',scope:'alarm',message:'Please tell me the exact alarm time, including AM or PM, or use a 24-hour time.'});
 assert.equal(parsePhoneCommand('set alarm at 6').type,'clarify');
 assert.equal(parsePhoneCommand('set alarm at 6:30').type,'clarify');
 assert.deepEqual(parsePhoneCommand('set alarm at 06:30'),{type:'alarm',hour:6,minute:30});
 assert.equal(parsePhoneCommand('set alarm at 27:80').type,'clarify');
 assert.deepEqual(parsePhoneCommand('set alarm at six thirty AM'),{type:'alarm',hour:6,minute:30});
 assert.deepEqual(parsePhoneCommand('set alarm at seven oh five pm'),{type:'alarm',hour:19,minute:5});
});
test('timer range and aliases',()=>{
 assert.deepEqual(parsePhoneCommand('set a timer for five minutes'),{type:'timer',seconds:300});
 assert.deepEqual(parsePhoneCommand('start a timer for 45 seconds'),{type:'timer',seconds:45});
 assert.deepEqual(parsePhoneCommand('set timer for 24 hours'),{type:'timer',seconds:86400});
 assert.equal(parsePhoneCommand('set timer for 25 hours').type,'clarify');
 assert.equal(parsePhoneCommand('set timer for zero minutes').type,'clarify');
 assert.deepEqual(parsePhoneCommand('open Spotify'),{type:'launch',app:'spotify'});
 assert.deepEqual(parsePhoneCommand('Open YouTube Music'),{type:'launch',app:'youtube music'});
 assert.deepEqual(parsePhoneCommand('launch Health'),{type:'launch',app:'veylqon health'});
 assert.deepEqual(parsePhoneCommand('next song'),{type:'media',action:'next'});
 assert.deepEqual(parsePhoneCommand('pause the music'),{type:'media',action:'pause'});
 assert.deepEqual(parsePhoneCommand('next reel'),{type:'clarify',scope:'unavailable',message:'Scrolling other apps is not available in this version, sir.'});
});
test('no compound, negated, invented, arbitrary or broad actions',()=>{
 for(const raw of ['open Instagram and send hello','open com.example.foo','don\'t open Spotify','I said open Spotify','delete app','read my messages','send money to Alice','scroll everything until done','next','tell me how to set an alarm','open instagram then scroll','wake up AIR','set alarm at 6 pm and open Instagram','open https://example.test']) {
  const cmd=parsePhoneCommand(raw);
  assert.equal(cmd?.type==='clarify'||cmd===null,true,raw);
 }
 assert.equal(scopeForPhoneCommand({type:'launch',app:'com.example.arbitrary'}),null);
 assert.equal(scopeForPhoneCommand({type:'alarm',hour:12,minute:99}),null);
 assert.equal(isPhoneControlCommand({type:'scroll',direction:'tap'}),false);
 assert.equal(isPhoneControlCommand({type:'scroll',direction:'forward'}),false);
});
test('message draft preserves text/recipient and validates phone; names require picker',()=>{
 let c=parsePhoneCommand('Send a message to +91 98765 43210 saying See you at 6!');
 assert.deepEqual(c,{type:'message',recipient:'+91 98765 43210',number:'+919876543210',body:'See you at 6!'});
 assert.equal(phoneCommandPreview(c).requiresConfirmation,true);
 assert.match(phoneCommandPreview(c).detail,/See you at 6!/);
 c=parsePhoneCommand('Text Rohan saying Hello, sir!');
 assert.equal(c.number,null);assert.equal(phoneCommandPreview(c).needsRecipient,true);
 assert.equal(parsePhoneCommand('send Instagram message to Rohan saying hi'),null);
 assert.equal(parsePhoneCommand('send money to Rohan saying hi'),null);
 assert.equal(parsePhoneCommand('text +1;1234567890 saying hi'),null);
 assert.equal(normalizePhoneNumber('+91 (98765) 43210'),'+919876543210');
 assert.equal(normalizePhoneNumber('12345'),null);
});
test('no send or permission bypass; no message execution until explicit preview confirmation and resolved number',async()=>{
 const calls=[];
 const module={getPermissions:async()=>({message:true,alarm:false,launch:true}),execute:async c=>{calls.push(c);return 'Opened draft';}};
 const cmd=parsePhoneCommand('text +919876543210 saying Hi!'),name=parsePhoneCommand('text Rohan saying Hi!');
 await assert.rejects(executePhoneCommand(module,cmd),/confirm/i);
 await assert.rejects(executePhoneCommand(module,name,{confirmed:true}),/recipient/i);
 await assert.rejects(executePhoneCommand(module,{type:'timer',seconds:300}),/permission/i);
 assert.equal(calls.length,0);
 assert.equal(await executePhoneCommand(module,cmd,{confirmed:true}),'Opened draft');
 assert.equal(calls[0].confirmed,true);
 assert.equal(calls[0].body,'Hi!');
});

test('scrolling is explicitly unavailable and cannot call native controls',async()=>{
 const module={execute:()=>{throw Error('must not execute')}};
 assert.match(await executePhoneCommand(module,parsePhoneCommand('next reel')), /not available/);
 await assert.rejects(executePhoneCommand(module,{type:'scroll',direction:'forward'}),/Unsupported/);
});
test('sibling VEYLQON apps are explicitly allowlisted and workflows bind native dispatch to original account',async()=>{
 assert.deepEqual(parsePhoneCommand('open Life OS'),{type:'launch',app:'veylqon life os'});
 assert.deepEqual(parsePhoneCommand('open Shop'),{type:'launch',app:'veylqon shop'});
 assert.deepEqual(parsePhoneCommand('open VEYLQON Learn'),{type:'launch',app:'veylqon learn'});
 const calls=[],module={getPermissions:async()=>({launch:true}),execute:async c=>{calls.push(c);return 'Requested to open VEYLQON Learn.'}};
 const cmd=parsePhoneCommand('open Learn');
 await assert.rejects(executePhoneCommand(module,cmd,{expectedAccount:'wrong'}),/account/);
 const account='https://veylqon.example|owner-1';
 await executePhoneCommand(module,cmd,{confirmed:true,expectedAccount:account});
 assert.deepEqual(calls,[{type:'launch',app:'veylqon learn',expectedAccount:account}]);
});
test('Android settings panel launches are finite and never toggle device state',()=>{
 for(const [raw,id] of [['open Wi-Fi settings','wifi settings'],['open Bluetooth settings','bluetooth settings'],['open display settings','display settings'],['open sound settings','sound settings'],['open battery settings','battery saver settings']]){
  assert.deepEqual(parsePhoneCommand(raw),{type:'launch',app:id});
 }
 for(const raw of ['open developer options','open banking settings']){
  assert.equal(parsePhoneCommand(raw),null);
 }
});
test('explicit title search uses only supported music destinations and never executes another action',async()=>{
 const cases=[
 ['play the song Midnight Test on Spotify',{type:'musicSearch',query:'Midnight Test',player:'spotify'}],
 ['open Spotify and play song Midnight Test',{type:'musicSearch',query:'Midnight Test',player:'spotify'}],
 ['could you put on the track Example Title in YouTube Music',{type:'musicSearch',query:'Example Title',player:'youtube music'}],
 ['play song Example Title',{type:'musicSearch',query:'Example Title',player:'default'}]
 ];
 for(const [text,expected] of cases)assert.deepEqual(parsePhoneCommand(text),expected);
 for(const text of ['play chess','don\'t play song Example Title','play song https://example.test','play song X then open Settings','open Spotify and play song X and send SMS','open Spotify and play X on YouTube Music'])assert.equal(parsePhoneCommand(text),null,text);
 const calls=[],cmd=cases[0][1],module={getPermissions:async()=>({media:true}),execute:async c=>{calls.push(c);return 'Requested music search'}};
 assert.equal(scopeForPhoneCommand({...cmd,player:'com.example.evil'}),null);
 assert.equal(scopeForPhoneCommand({...cmd,query:'X; open settings'}),null);
 await assert.rejects(executePhoneCommand({...module,getPermissions:async()=>({media:false})},cmd),/permission/i);
 await executePhoneCommand(module,cmd,{expectedAccount:'https://veylqon.example|owner-1'});
 assert.deepEqual(calls,[{...cmd,expectedAccount:'https://veylqon.example|owner-1'}]);
});
test('natural alarm wrappers and mixed timers, without guessed dates or durations',()=>{
 assert.deepEqual(parsePhoneCommand('Could you wake me up at six thirty in the morning'),{type:'alarm',hour:6,minute:30});
 assert.deepEqual(parsePhoneCommand('set alarm for 7:45 in the evening'),{type:'alarm',hour:19,minute:45});
 assert.deepEqual(parsePhoneCommand('set a timer for 1 minute and 20 seconds'),{type:'timer',seconds:80});
 assert.deepEqual(parsePhoneCommand('timer for 1 hour 30 minutes'),{type:'timer',seconds:5400});
 assert.equal(parsePhoneCommand('timer for 2 minutes 80 seconds'),null);
 assert.equal(parsePhoneCommand('set alarm for 7 tomorrow').type,'clarify');
});
test('AM/PM clarification is single turn, account bound and expires',async()=>{
 const {pendingAlarm,resolveAlarmFollowUp}=await import('../src/phone-controls.mjs');
 const ctx={account:'owner',now:100},p=pendingAlarm('wake me up at six thirty',ctx);
 assert.deepEqual(resolveAlarmFollowUp('in the morning',p,{...ctx,now:200}),{type:'alarm',hour:6,minute:30});
 assert.deepEqual(resolveAlarmFollowUp('PM',p,{...ctx,now:200}),{type:'alarm',hour:18,minute:30});
 assert.equal(resolveAlarmFollowUp('PM',p,{account:'friend',now:200}),null);
 assert.equal(resolveAlarmFollowUp('PM',p,{...ctx,now:45100}),null);
 assert.equal(resolveAlarmFollowUp('PM and open Spotify',p,ctx),null);
 assert.equal(pendingAlarm('alarm at 6 tomorrow',ctx),null);
 assert.equal(pendingAlarm('timer for 0 minutes',ctx),null);
});
test('explicit browser search preserves the requested words and is separately consented',async()=>{
 const cases=[
 ['open Chrome and search for VTU CSE syllabus',{type:'webSearch',query:'VTU CSE syllabus',browser:'chrome'}],
 ['search in Chrome for Kannada words',{type:'webSearch',query:'Kannada words',browser:'chrome'}],
 ['search for Bengaluru chess tournaments on Chrome',{type:'webSearch',query:'Bengaluru chess tournaments',browser:'chrome'}],
 ['Google VEYLQON',{type:'webSearch',query:'VEYLQON',browser:'default'}],
 ['search the web for cats and dogs',{type:'webSearch',query:'cats and dogs',browser:'default'}],
 ['search for ಕನ್ನಡ ಪಾಠ',{type:'webSearch',query:'ಕನ್ನಡ ಪಾಠ',browser:'default'}]
 ];
 for(const [text,cmd] of cases)assert.deepEqual(parsePhoneCommand(text),cmd,text);
 for(const text of ['don’t search for passwords','search for x then send SMS','search for https://example.test','open Chrome and search for x and delete files','search for x; open Settings'])assert.equal(parsePhoneCommand(text),null,text);
 const cmd=cases[0][1],calls=[];
 assert.equal(scopeForPhoneCommand({...cmd,browser:'com.arbitrary'}),null);
 assert.equal(scopeForPhoneCommand({...cmd,query:'x\u202e'}),null);
 const module={getPermissions:async()=>({browser:false,launch:true}),execute:async c=>{calls.push(c);return 'Requested search'}};
 await assert.rejects(executePhoneCommand(module,cmd),/permission/i);
 assert.equal(calls.length,0);
 await executePhoneCommand({...module,getPermissions:async()=>({browser:true})},cmd,{expectedAccount:'https://veylqon.example|owner-1'});
 assert.deepEqual(calls,[{...cmd,expectedAccount:'https://veylqon.example|owner-1'}]);
 const {naturalRequest}=await import('../src/air-natural.mjs');
 const {buildActionPlan}=await import('../src/air-action-plan.mjs');
 assert.equal(naturalRequest(cases[0][0]).text,cases[0][0]);
 assert.equal(buildActionPlan(cases[0][0]),null);
});

test('offline connectivity and power controls open only finite Android panels and retain requested direction',async()=>{
 const cases=[
   ['turn on wifi','wifi','on'],
   ['Hey AIR, switch Wi-Fi off','wifi','off'],
   ['Could you enable mobile data for me?','data','on'],
   ['turn my cellular data off','data','off'],
   ['disable bluetooth','bluetooth','off'],
   ['turn on blue tooth','bluetooth','on'],
   ['open mobile data settings','data','open'],
   ['show internet controls','internet','open'],
   ['show bluetooth settings','bluetooth','open'],
   ['open control panel','wireless','open'],
   ['show quick settings','wireless','open'],
   ['set flight mode to off','airplane','off'],
   ['enable power saving mode','batterySaver','on']
 ];
 for(const [text,setting,requested] of cases){
   const command={type:'settingsPanel',setting,requested};
   assert.deepEqual(parsePhoneCommand(text),command,text);
   assert.equal(scopeForPhoneCommand(command),'launch');
   if(requested!=='open')assert.match(phoneCommandPreview(command).detail,/yourself in Android/);
 }
 for(const text of ['don’t turn on wifi','do not enable bluetooth','turn on wifi and mobile data','turn on wifi then open instagram','turn bluetooth off; enable wifi','what if I turn off wifi','is mobile data on','how to turn on wifi','enable admin','turn on airplane mode and disable bluetooth','turn off control panel','enable quick settings','switch location on']){
   assert.equal(parsePhoneCommand(text),null,text);
 }
 const cmd=parsePhoneCommand('turn on mobile data'),calls=[];
 const module={getPermissions:async()=>({launch:false}),execute:async c=>{calls.push(c);return 'Requested Mobile data controls. Switch on in Android Settings yourself; AIR has not changed it.';}};
 await assert.rejects(executePhoneCommand(module,cmd),/permission/i);
 await assert.rejects(executePhoneCommand(module,{...cmd,setting:'developer'}),/invalid/i);
 await assert.rejects(executePhoneCommand(module,{...cmd,requested:'toggle'}),/invalid/i);
 assert.equal(calls.length,0);
 const expectedAccount='https://veylqon.example|owner-1';
 assert.match(await executePhoneCommand({...module,getPermissions:async()=>({launch:true})},cmd,{expectedAccount}),/has not changed it/);
 assert.deepEqual(calls,[{...cmd,expectedAccount}]);
 const {naturalRequest}=await import('../src/air-natural.mjs');
 assert.equal(naturalRequest('turn on mobile data').kind,'command');
 const {validateSuggestedDraft}=await import('../src/air-plan-schema.mjs');
 assert.throws(()=>validateSuggestedDraft({kind:'draft',steps:[{kind:'settingsPanel',setting:'data',requested:'on'}]}),/Unsupported/);
});
test('explicit media mute is a scoped volume change, not ringer or DND control',()=>{
 for(const text of ['mute media volume','mute my music','turn off media volume'])assert.deepEqual(parsePhoneCommand(text),{type:'volume',percent:0},text);
 for(const text of ['mute phone','mute notifications','turn off alarm volume','unmute media volume','do not mute music'])assert.equal(parsePhoneCommand(text),null,text);
});
