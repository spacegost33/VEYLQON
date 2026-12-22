import {test} from 'node:test';
import assert from 'node:assert/strict';
import {maySpeakReminder,AIR_REMINDER_MESSAGE,reminderVoiceEnabled,setReminderVoice,speakDueReminder,stopReminderVoice} from '../web/core/air-reminder-voice.js';
const a={clock:'2026-12-22T13:00:30',occ:'2026-12-22T13:00:00'};
const env={enabled:true,visible:true,notificationsAllowed:true,busy:false};
test('spoken reminders require explicit opt-in, visible page, notification permission and freshness',()=>{
 assert.equal(maySpeakReminder(a,{},env),true);
 for(const k of ['enabled','visible','notificationsAllowed'])assert.equal(maySpeakReminder(a,{},{...env,[k]:false}),false);
 assert.equal(maySpeakReminder(a,{},{...env,busy:true}),false);
 assert.equal(maySpeakReminder({...a,clock:'2026-12-22T13:05:00'},{},env),false);
 assert.equal(maySpeakReminder(a,{quietStart:'12:00',quietEnd:'14:00'},env),false);
 const overnight={clock:'2026-12-22T23:00:30',occ:'2026-12-22T23:00:00'};
 assert.equal(maySpeakReminder(overnight,{quietStart:'22:00',quietEnd:'06:00'},env),false);
});
test('speech contains no private data, is account-bound and can be stopped',()=>{
 let spoken=[],cancels=0;
 globalThis.speechSynthesis={speak:s=>spoken.push(s),cancel:()=>cancels++};
 globalThis.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
 globalThis.document={visibilityState:'visible'};
 globalThis.Notification={permission:'granted'};
 try{
  assert.equal(speakDueReminder('one',a,{}),false);
  setReminderVoice('one',true);
  assert.equal(reminderVoiceEnabled('two'),false);
  assert.equal(speakDueReminder('two',a,{}),false);
  assert.equal(speakDueReminder('one',{...a,title:'SECRET'},{}),true);
  assert.equal(spoken[0].text,AIR_REMINDER_MESSAGE);
  assert.equal(spoken[0].text.includes('SECRET'),false);
  assert.equal(speakDueReminder('one',a,{}),false);
  stopReminderVoice();assert.equal(cancels,1);
  globalThis.Notification.permission='denied';
  assert.equal(speakDueReminder('one',a,{}),false);
  setReminderVoice('',false);assert.equal(reminderVoiceEnabled('one'),false);
 }finally{delete globalThis.speechSynthesis;delete globalThis.SpeechSynthesisUtterance;delete globalThis.document;delete globalThis.Notification;setReminderVoice('',false);}
});
