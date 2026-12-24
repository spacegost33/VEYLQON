import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {notificationIntent,formalNotificationDraft} from '../src/air-notification-intent.mjs';

test('notification helper reserves explicit private reply before model routing',()=>{
 assert.deepEqual(notificationIntent('Hey AIR, reply to latest WhatsApp message saying I will be there soon.'),{kind:'reply',body:'I will be there soon.'});
 assert.deepEqual(notificationIntent('reply to them in official style'),{kind:'reply',body:''});
 assert.deepEqual(notificationIntent('reply professionally saying i will be late'),{kind:'reply',body:'Hello,\n\nI will be late.\n\nThank you.'});
 assert.equal(formalNotificationDraft('Hello, I will be late. Thank you.'),'Hello, I will be late. Thank you.');
 assert.deepEqual(notificationIntent('show my notifications'),{kind:'open',body:''});
 assert.equal(notificationIntent('calculate 12*4'),null);
 assert.equal(notificationIntent('answer a math question'),null);
 assert.equal(notificationIntent('do not reply to my WhatsApp message'),null);
 assert.deepEqual(notificationIntent('reply to WhatsApp saying '+('x'.repeat(501))),{kind:'reply',body:''});
});
test('notification direct reply requires foreground native confirmation, fresh exact app action, and no message body reads',()=>{
 const k=readFileSync(new URL('../native/AirNotifications.kt',import.meta.url),'utf8');
 assert.match(k,/NotificationListenerService\(\)/);
 assert.match(k,/isNotificationListenerAccessGranted/);
 assert.match(k,/AirAccountGate\.allows\(account\)/);
 assert.match(k,/AirPhoneConsent\.unlocked/);
 assert.match(k,/Notification\.CATEGORY_MESSAGE/);
 assert.match(k,/Process\.myUserHandle/);
 assert.match(k,/SEMANTIC_ACTION_REPLY/);
 assert.match(k,/pi\.creatorPackage!=sbn\.packageName/);
 assert.match(k,/pi\.isImmutable/);
 assert.match(k,/tickets\.remove\(id\)/);
 assert.match(k,/it\.postTime==t\.time&&titleOf\(it\)==t\.title/);
 assert.match(k,/setPositiveButton\("Send reply"\)/);
 assert.match(k,/if\(!stillCurrent\(ticket\)\)/);
 assert.doesNotMatch(k,/EXTRA_TEXT|EXTRA_BIG_TEXT|EXTRA_MESSAGES|EXTRA_TEXT_LINES|cancelNotification\(|AccessibilityService|java\.net\.|android\.util\.Log/);
 assert.equal((k.match(/ticket\.action\.pending\.send\(/g)||[]).length,1);
});
test('generic notification speech pauses keyword input before speaking fixed text',()=>{
 const k=readFileSync(new URL('../native/AirWake.kt',import.meta.url),'utf8');
 const a=k.slice(k.indexOf('internal fun announceNotification('),k.indexOf('fun manualTurn()'));
 assert.match(a,/WakeSession\.phase!="wake"/);
 assert.match(a,/paused\.set\(true\)/);
 assert.ok(a.indexOf('awaitRelease')<a.indexOf('localVoice.speak'));
 assert.match(a,/AirNotificationConsent\.mayAnnounce/);
 assert.doesNotMatch(a,/startService\(/);
});
test('private notification branch precedes workflow and cloud model request',()=>{
 const app=readFileSync(new URL('../App.js',import.meta.url),'utf8');
 const branch=app.indexOf('if(notificationRequest){');
 assert.ok(branch>0 && branch<app.indexOf('let modelText=fullRaw'));
 assert.match(app,/notificationRequest\?'Notification request \(private draft\)'/);
 assert.match(app,/if\(!privateNote&&!notificationRequest&&!inboxIntent&&!researchIntent&&localAgentTool/);
});
test('notification assistant JSX compiles, rather than only matching source text',async()=>{
 const {createRequire}=await import('node:module');
 const req=createRequire(import.meta.url),babel=req('@babel/core');
 const source=readFileSync(new URL('../src/air-notifications.js',import.meta.url),'utf8');
 const compiled=babel.transformSync(source,{babelrc:false,configFile:false,plugins:[req.resolve('@babel/plugin-transform-react-jsx')]});
 assert.match(compiled.code,/Notification assistant/);
});
