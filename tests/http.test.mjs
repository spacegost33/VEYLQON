import { readFileSync } from 'node:fs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../server/index.js';
let app, base, A, B, C, goal, task, file, listing, room, key;
process.env.SQLITE_PATH = ':memory:';
delete process.env.DATABASE_URL;
process.env.NODE_ENV = 'test';
process.env.REGISTRATION_ENABLED = 'true';
delete process.env.ADMIN_EMAIL;
async function req(path, method = 'GET', data, cookie, extra = {}) { const r = await fetch(base + path, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extra }, body: data === undefined ? undefined : JSON.stringify(data) }); const b = (r.headers.get('content-type') || '').includes('application/json') ? await r.json() : await r.text(); return { status: r.status, body: b, cookie: r.headers.get('set-cookie')?.split(';')[0] }; }
async function create(kind, data, cookie = A) { const r = await req('/api/records', 'POST', { kind, data }, cookie); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body; }
before(async () => { app = await start(0); base = 'http://localhost:' + app.port; });
after(async () => await app.close());
test('health and PWA static files', async () => { assert.equal((await req('/health')).body.status, 'ok'); assert.equal((await req('/health')).body.version, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version); assert.match((await req('/')).body, /VEYLQON/); assert.equal((await req('/manifest.webmanifest')).status, 200); assert.equal((await req('/server/index.js')).status, 404); });
test('register accounts and persist authenticated cookie', async () => { for (const [name, address] of [['Alice', 'alice@example.test'], ['Bob', 'bob@example.test'], ['Cara', 'cara@example.test']]) {
    const r = await req('/api/register', 'POST', { name, email: address, username:name.toLowerCase(),phone:'+91900000000'+['Alice','Bob','Cara'].indexOf(name),dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(r.cookie);
    assert.equal((await req('/api/account/profile','PATCH',{visibility:'Public'},r.cookie)).status,200);
    if (name === 'Alice')
        A = r.cookie;
    if (name === 'Bob')
        B = r.cookie;
    if (name === 'Cara')
        C = r.cookie;
} assert.equal((await req('/api/session', 'GET', undefined, A)).body.user.name, 'Alice'); assert.equal((await req('/api/records')).status, 401); assert.equal((await req('/api/login', 'POST', { email: 'alice@example.test', password: 'wrong-password-123' })).status, 401); });
test('identity login, privacy, customization and session controls',async()=>{
  const a=(await req('/api/session','GET',undefined,A)).body.user;
  assert.equal(a.username,'alice');assert.match(a.novaId,/^NX-/);assert.equal(a.phone,'+919000000000');
  const u=await req('/api/login','POST',{identifier:'alice',password:'long-password-123',remember:false});assert.equal(u.status,200);
  const m=await req('/api/login','POST',{identifier:a.phone,password:'long-password-123'});assert.equal(m.status,200);
  const sessions=(await req('/api/account/sessions','GET',undefined,A)).body;assert.ok(sessions.length>=3);assert.ok(sessions.every(x=>x.id&&!x.token));
  assert.equal((await req('/api/account/login-activity','GET',undefined,A)).body.length,3);
  const sessionId=(await app.db.query('SELECT public_id FROM nx2_sessions WHERE owner=? AND token=?',[a.id,(await import('../server/core/util.js')).digest(u.cookie.split('=')[1])])).rows[0].public_id;
  assert.equal((await req('/api/account/session/revoke','POST',{id:sessionId},B)).status,200);assert.ok((await req('/api/session','GET',undefined,u.cookie)).body.user);
  assert.equal((await req('/api/account/session/revoke','POST',{id:sessionId},A)).status,200);assert.equal((await req('/api/session','GET',undefined,u.cookie)).body.user,null);
  assert.equal((await req('/api/account/profile','PATCH',{username:'newalice'},A)).status,409);
  assert.equal((await req('/api/account/profile','PATCH',{visibility:'Private',homeServices:['money','health']},A)).status,200);
  assert.equal((await req('/api/account/discover?q='+encodeURIComponent(a.novaId),'GET',undefined,B)).status,404);
  assert.deepEqual((await req('/api/session','GET',undefined,A)).body.user.homeServices,['money','health']);
  assert.equal((await req('/api/account/profile','PATCH',{visibility:'Public'},A)).status,200);
  const publicProfile=await req('/api/account/discover?q=alice','GET',undefined,B);assert.equal(publicProfile.status,200);assert.deepEqual(Object.keys(publicProfile.body).sort(),['name','novaId','username']);
  const form={name:'Invalid',email:'invalid@example.test',username:'invalid',phone:'+919999999999',dob:'2020-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123'};
  assert.equal((await req('/api/register','POST',form)).status,400);
  assert.equal((await req('/api/register','POST',{...form,dob:'2000-02-30'})).status,400);
  assert.equal((await req('/api/register','POST',{...form,dob:'2000-01-01',confirmPassword:'other'})).status,400);
  assert.equal((await req('/api/register','POST',{...form,dob:'2000-01-01',username:'alice'})).status,409);
  assert.equal((await req('/api/auth/forgot','POST',{email:a.email})).status,503);
});
test('owner isolation, linked goals, optimistic revision, task dependency', async () => { goal = await create('lo.goals', { title: 'Goal', target: 10 }); task = await create('lo.tasks', { title: 'Task', goal: goal.id }); assert.equal((await req('/api/records', 'GET', undefined, B)).body.length, 0); assert.equal((await req('/api/records', 'POST', { kind: 'lo.tasks', data: { title: 'Forbidden', goal: goal.id } }, B)).status, 400); assert.equal((await req('/api/records/' + task.id, 'PATCH', { revision: 0, data: { title: 'Changed' } }, B)).status, 404); assert.equal((await req('/api/records/' + task.id, 'PATCH', { revision: 0, data: { ...task, dependency: task.id } }, A)).status, 400); assert.equal((await req('/api/records/' + task.id, 'PATCH', { revision: 0, data: { ...task, status: 'Completed' } }, A)).status, 200); assert.equal((await req('/api/records/' + task.id, 'PATCH', { revision: 0, deleted: true }, A)).status, 409); });
test('invalid events and cross-origin writes rejected', async () => { assert.equal((await req('/api/records', 'POST', { kind: 'lo.events', data: { title: 'Bad', start: '2026-12-07T10:00', end: '2026-12-07T09:00' } }, A)).status, 400); assert.equal((await req('/api/records', 'POST', { kind: 'lo.goals', data: { title: 'CSRF' } }, A, { Origin: 'https://evil.example' })).status, 403); });
test('academic subjects, finance transfer, health records', async () => { const sub = await create('nl.subjects', { title: 'Operating Systems', semester: 5 }); await create('nl.questions', { title: 'What is OS?', subject: sub.id, marks: 5 }); const account = await create('nf.accounts', { title: 'Cash' }), bank = await create('nf.accounts', { title: 'Bank' }); await create('nf.transactions', { title: 'Transfer', type: 'Transfer', date: '2026-12-07', amount: 50, account: account.id, destination: bank.id }); assert.equal((await req('/api/records', 'POST', { kind: 'nf.transactions', data: { title: 'Bad transfer', type: 'Transfer', date: '2026-12-07', amount: 50, account: account.id, destination: account.id } }, A)).status, 400); await create('nh.activities', { title: 'Run', date: '2026-12-07', distance: 5, minutes: 30 }); await create('nh.workouts', { title: 'Pushups', date: '2026-12-07', reps: 10 }); await create('np.records', { title: 'Paid externally', date: '2026-12-07', amount: 20 }); });
test('cloud uploads, sharing, revocation and unrelated account protection', async () => { const r = await req('/api/files', 'POST', { name: 'notes.txt', mime: 'text/plain', data: Buffer.from('hello').toString('base64') }, A); assert.equal(r.status, 201); file = r.body.id; assert.equal((await req('/api/files/' + file, 'GET', undefined, B)).status, 404); assert.equal((await req('/api/files/' + file + '/share', 'POST', { email: 'bob@example.test' }, A)).status, 200); assert.equal((await req('/api/files/' + file, 'GET', undefined, B)).body, 'hello'); assert.equal((await req('/api/files/' + file + '/revoke', 'POST', { email: 'bob@example.test' }, A)).status, 200); assert.equal((await req('/api/files/' + file, 'GET', undefined, B)).status, 404); });
test('direct messaging and user blocking', async () => { assert.equal((await req('/api/connect/messages', 'POST', { identifier: 'bob', message: 'hello' }, A)).status, 201); const r = await req('/api/connect/messages?peer=alice', 'GET', undefined, B); assert.equal(r.body[0].body, 'hello'); assert.equal((await req('/api/connect/messages', 'GET', undefined, C)).body.length, 0); await req('/api/connect/block', 'POST', { identifier: 'alice' }, B); assert.equal((await req('/api/connect/messages', 'POST', { identifier: 'bob', message: 'blocked' }, A)).status, 404); await req('/api/connect/block', 'POST', { identifier: 'alice', unblock: true }, B); });
test('community membership gates messages', async () => { const r = await req('/api/connect/groups', 'POST', { title: 'Study', description: 'Group' }, A); const id = r.body.id; assert.equal(r.status, 201); assert.equal((await req(`/api/connect/groups/${id}/posts`, 'GET', undefined, B)).status, 403); await req(`/api/connect/groups/${id}/join`, 'POST', {}, B); assert.equal((await req(`/api/connect/groups/${id}/posts`, 'POST', { message: 'Hello' }, B)).status, 200); assert.equal((await req(`/api/connect/groups/${id}/posts`, 'GET', undefined, A)).body[0].body, 'Hello'); });
test('meeting signaling access restricted to participants', async () => { const r = await req('/api/meet/rooms', 'POST', { title: 'Meeting', identifier: 'bob' }, A); assert.equal(r.status, 201); room = r.body.id; assert.equal((await req(`/api/meet/rooms/${room}/respond`,'POST',{accept:true},B)).status,200); for(const cookie of [A,B])assert.equal((await req(`/api/meet/rooms/${room}/join`,'POST',{},cookie)).status,200); assert.equal((await req(`/api/meet/rooms/${room}/signals`, 'POST', { type: 'offer', description: { type: 'offer', sdp: 'test' } }, A)).status, 200); assert.equal((await req(`/api/meet/rooms/${room}/signals`, 'GET', undefined, B)).body.length, 1); assert.equal((await req(`/api/meet/rooms/${room}/signals`, 'GET', undefined, C)).status, 404); });
test('free marketplace purchase grants file access; paid checkout blocked', async () => { const l = await req('/api/store/listings', 'POST', { title: 'Free notes', description: 'Test', kind: 'Digital', price: 0, file }, A); assert.equal(l.status, 201); listing = l.body.id; assert.equal((await req('/api/store/orders', 'POST', { listing }, B)).status, 201); assert.equal((await req('/api/files/' + file, 'GET', undefined, B)).body, 'hello'); const paid = await req('/api/store/listings', 'POST', { title: 'Paid', description: 'Test', kind: 'Digital', price: 99, file }, A); assert.equal(paid.status, 201); assert.equal((await req('/api/store/orders', 'POST', { listing: paid.body.id }, B)).status, 409); });
test('read-only API keys scoped to owner and revocable', async () => { const r = await req('/api/developer/keys', 'POST', { label: 'Test key' }, A); assert.equal(r.status, 201); key = r.body; const a = await req('/api/v1/tasks', 'GET', undefined, null, { Authorization: 'Bearer ' + key.token }); assert.equal(a.status, 200); assert.equal(a.body[0].title, 'Task'); assert.equal((await req('/api/developer/keys', 'GET', undefined, A)).body[0].token, undefined); await req('/api/developer/keys/' + key.id, 'DELETE', undefined, A); assert.equal((await req('/api/v1/tasks', 'GET', undefined, null, { Authorization: 'Bearer ' + key.token })).status, 401); });
test('AI disabled without credentials; admin is restricted', async () => { const p = await req('/api/ai/providers', 'GET', undefined, A); assert.equal(p.status, 200); assert.equal(p.body.length, 7); assert.ok(p.body.some(x=>x.id==='veylqon')); assert.equal((await req('/api/ai/chat', 'POST', { provider: 'gemini', consent: false, messages: [{ role: 'user', content: 'Hello' }] }, A)).status, 400); assert.equal((await req('/api/admin/metrics', 'GET', undefined, A)).status, 403); assert.equal((await req('/api/pay/transfer', 'POST', { amount: 100 }, A)).status, 404); });
test('trash, restoration, export and logout', async () => { assert.equal((await req('/api/records/' + task.id, 'PATCH', { revision: 1, deleted: true }, A)).status, 200); assert.equal((await req('/api/records/' + task.id, 'PATCH', { revision: 2, deleted: false }, A)).status, 200); assert.ok((await req('/api/account/export', 'GET', undefined, A)).body.records.length > 0); assert.equal((await req('/api/logout', 'POST', {}, A)).status, 200); assert.equal((await req('/api/records', 'GET', undefined, A)).status, 401); });

test('note version snapshots are private and recoverable', async () => {
    const note = await create('lo.notes', { title: 'Versioned note', body: 'First version' }, B);
    const patch = await req('/api/records/' + note.id, 'PATCH', { revision: 0, data: { ...note, body: 'Second version' } }, B);
    assert.equal(patch.status, 200);
    const history = await req('/api/records/' + note.id + '/history', 'GET', undefined, B);
    assert.equal(history.body[0].body, 'First version');
    assert.equal((await req('/api/records/' + note.id + '/history', 'GET', undefined, C)).body.length, 0);
});
test('administrator bootstrap works with registration closed and role persists', async () => {
    process.env.ADMIN_EMAIL = 'operator@example.test';
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'bootstrap-test-password-123';
    process.env.REGISTRATION_ENABLED = 'false';
    const isolated = await start(0);
    try {
        const origin = 'http://localhost:' + isolated.port;
        const login = await fetch(origin + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_BOOTSTRAP_PASSWORD }) });
        assert.equal(login.status, 200);
        const cookie = login.headers.get('set-cookie').split(';')[0];
        delete process.env.ADMIN_BOOTSTRAP_PASSWORD;
        const s = await (await fetch(origin + '/api/session', { headers: { Cookie: cookie } })).json();
        assert.equal(s.admin, true);
        assert.equal(s.registration, false);
        const metrics = await fetch(origin + '/api/admin/metrics', { headers: { Cookie: cookie } });
        assert.equal(metrics.status, 200);
    } finally {
        await isolated.close();
        delete process.env.ADMIN_EMAIL;
        delete process.env.ADMIN_BOOTSTRAP_PASSWORD;
        process.env.REGISTRATION_ENABLED = 'true';
    }
});

test('Task Matrix: checklist persistence, date validation, prerequisites and transactional recurring completion',async()=>{
 const p=await create('lo.tasks',{title:'Prerequisite'},B);
 const t=await create('lo.tasks',{title:'Monthly review',start:'2026-12-01',due:'2026-12-31',recurrence:'Monthly',dependency:p.id,checklist:'Legacy item\n- [x] Review notes'},B);
 const patch=(id,revision,data,cookie=B)=>req('/api/records/'+id,'PATCH',{revision,data},cookie);
 assert.equal((await patch(t.id,0,{...t,status:'Completed'})).status,409);
 assert.equal((await patch(t.id,0,{...t,due:'2026-02-30'})).status,400);
 assert.equal((await patch(t.id,0,{...t,start:'2027-01-01'})).status,400);
 assert.equal((await patch(t.id,0,{...t,checklist:'- [x] Legacy item\n- [x] Review notes'})).status,200);
 assert.equal((await patch(t.id,1,{...t,status:'Completed'},C)).status,404);
 assert.equal((await patch(p.id,0,{...p,status:'Completed'})).status,200);
 const data={...t,checklist:'- [x] Legacy item\n- [x] Review notes',status:'Completed',completed:'2026-12-08'};
 const simultaneous=await Promise.all([patch(t.id,1,data),patch(t.id,1,data)]);
 assert.deepEqual(simultaneous.map(x=>x.status).sort(),[200,409]);
 let list=(await req('/api/records','GET',undefined,B)).body;
 let copies=list.filter(x=>x.title==='Monthly review');assert.equal(copies.length,2);
 const next=copies.find(x=>x.id!==t.id);assert.equal(next.due,'2027-01-31');assert.equal(next.status,'Planned');assert.equal(next.checklist,'- [ ] Legacy item\n- [ ] Review notes');
 const original=copies.find(x=>x.id===t.id);
 assert.equal((await patch(t.id,original.revision,{...original,status:'Planned'})).status,200);
 assert.equal((await patch(t.id,original.revision+1,{...original,status:'Completed'})).status,200);
 list=(await req('/api/records','GET',undefined,B)).body;assert.equal(list.filter(x=>x.title==='Monthly review').length,2);
 const bad=await req('/api/records','POST',{kind:'lo.tasks',data:{title:'Bad',start:'2027-01-01',due:'2026-12-01'}},B);assert.equal(bad.status,400);
});

test('Alpha.4: holiday events, custom habit validation, owner-scoped atomic daily total, legacy note retention',async()=>{
 const date=new Date(Date.now()-86400000).toISOString().slice(0,10);
 const g=await create('lo.goals',{title:'Mission',progressMode:'Milestones',milestones:'- [x] First\n- [ ] Second'},B);
 const h=await create('lo.habits',{title:'Reading',starts:date,target:20,unit:'pages',goal:g.id},B);
 const invalid=await req('/api/records','POST',{kind:'lo.habits',data:{title:'Invalid',frequency:'Custom',days:'Monday'}},B);assert.equal(invalid.status,400);
 const event=await create('lo.events',{title:'Personal holiday',start:date+'T00:00',end:date+'T00:00',holiday:true,allDay:true,goal:g.id},B);assert.equal(event.end,date+'T23:59');
 const reminder=await create('lo.reminders',{title:'Remember',due:date+'T08:00',event:event.id},B);assert.equal(reminder.event,event.id);
 const request=(value,cookie=B)=>req('/api/life/habit-checkin','POST',{habit:h.id,date,value},cookie);
 assert.equal((await request(20,C)).status,404);
 const first=await Promise.all([request(20),request(20)]);assert.ok(first.every(r=>r.status===200));
 let rows=(await req('/api/records','GET',undefined,B)).body.filter(r=>r.kind==='lo.habitlogs'&&r.habit===h.id&&!r.deleted);assert.equal(rows.length,1);assert.equal(rows[0].value,20);
 assert.equal((await request(7)).status,200);rows=(await req('/api/records','GET',undefined,B)).body.filter(r=>r.kind==='lo.habitlogs'&&r.habit===h.id&&!r.deleted);assert.equal(rows.length,1);assert.equal(rows[0].value,7);
 assert.equal((await request(0)).status,200);
 const note=await create('lo.notes',{title:'Preserved note',body:'Old data'},B);assert.ok((await req('/api/records','GET',undefined,B)).body.some(r=>r.id===note.id&&r.body==='Old data'));
});

test('Alpha.6 focus retries are idempotent and journal/planner records persist privately',async()=>{
 const {randomUUID}=await import('node:crypto');const day='2026-12-08';const sessionId=randomUUID();const linked=await create('lo.tasks',{title:'Final life OS task'},B);const payload={sessionId,data:{title:'Focus session',date:day,minutes:25,mode:'Focus',task:linked.id}};
 const saved=await Promise.all([req('/api/life/focus-session','POST',payload,B),req('/api/life/focus-session','POST',payload,B)]);assert.ok(saved.every(r=>r.status===200),JSON.stringify(saved));assert.equal(saved[0].body.id,saved[1].body.id);assert.equal((await req('/api/life/focus-session','POST',payload,C)).status,400);assert.equal((await req('/api/life/focus-session','POST',{...payload,sessionId:'bad'},B)).status,400);assert.equal((await req('/api/life/focus-session','POST',{...payload,sessionId:randomUUID(),data:{...payload.data,date:'2026-02-30'}},B)).status,400);
 const journal=await create('lo.journal',{title:'Reflection',date:day,body:'Private reflection',mood:'Good',energy:4,lessons:'Learned a concept'},B);const plan=await create('lo.plans',{title:'Study block',date:day,start:'09:00',minutes:30,task:linked.id},B);assert.equal((await req('/api/records/'+journal.id,'PATCH',{revision:0,data:{...journal,body:'Updated reflection'}},B)).status,200);assert.equal((await req('/api/records/'+plan.id,'PATCH',{revision:0,data:{...plan,done:true}},B)).status,200);assert.equal((await req('/api/records/'+journal.id,'PATCH',{revision:1,data:{...journal,body:'Unauthorized'}},C)).status,404);assert.equal((await req('/api/records','POST',{kind:'lo.plans',data:{title:'Bad block',date:day,start:'23:50',minutes:30}},B)).status,400);
 const records=(await req('/api/records','GET',undefined,B)).body;assert.equal(records.filter(r=>r.id===saved[0].body.id).length,1);assert.equal(records.find(r=>r.id===journal.id).body,'Updated reflection');assert.equal(records.find(r=>r.id===plan.id).done,true);const other=(await req('/api/records','GET',undefined,C)).body;assert.ok(!other.some(r=>[journal.id,plan.id,saved[0].body.id].includes(r.id)));assert.equal((await req('/api/records/'+saved[0].body.id,'PATCH',{revision:0,deleted:true},B)).status,200);assert.equal((await req('/api/life/focus-session','POST',payload,B)).status,409);
});

test('Learn 1: learner profile and lesson progress persist privately; invalid embeds rejected',async()=>{
 const {catalog,catalogData,courseLessons}=await import('../web/core/learn-model.js');const p=await create('nl.profile',{title:'My learning',category:'University student',institution:'VTU',interests:'Python',minutes:45},B);const d=catalogData(catalog[0]);const saved=await create('nl.courses',d,B);const lesson=courseLessons(saved)[0];assert.equal(saved.total,10);assert.equal(saved.completed,0);
 const patch=(id,rev,data,cookie=B)=>req('/api/records/'+id,'PATCH',{revision:rev,data},cookie);
 assert.equal((await patch(saved.id,0,{...saved,completed:100,checkedLessons:lesson.key+'\n'+lesson.key,resumeKey:lesson.key,resumeSeconds:90})).status,200);
 assert.equal((await patch(saved.id,1,{...saved,lessonLines:'Invalid | https://evil.example/embed'},B)).status,400);assert.equal((await patch(saved.id,1,{...saved},C)).status,404);
 const list=(await req('/api/records','GET',undefined,B)).body;const course=list.find(r=>r.id===saved.id);assert.equal(course.completed,1);assert.equal(course.resumeSeconds,90);assert.equal(list.find(r=>r.id===p.id).minutes,45);assert.ok(!(await req('/api/records','GET',undefined,C)).body.some(r=>r.id===saved.id||r.id===p.id));
 const legacy=await create('nl.courses',{title:'Legacy learning record',total:20,completed:12},B);assert.equal(legacy.completed,12);assert.equal((await req('/api/records','POST',{kind:'nl.courses',data:{title:'Invalid',lessonLines:'Bad | javascript:alert(1)'}},B)).status,400);
 const response=await fetch(base+'/');assert.match(response.headers.get('content-security-policy'),/frame-src https:\/\/www\.youtube\.com;/);assert.equal(response.headers.get('referrer-policy'),'strict-origin-when-cross-origin');
});

test('Learn 2: academic records, MCQ validation, linked assignments and path progress',async()=>{
 const subject=await create('nl.subjects',{title:'Operating Systems',code:'OS',exam:'2026-12-25'},B);
 const paper=await create('nl.papers',{title:'Paper 1',subject:subject.id,questions:'What is a process?',year:2025},B);
 const q=await create('nl.questions',{title:'What is a process?',subject:subject.id,format:'MCQ',options:'Program in execution\nFile\nFolder\nCompiler',correctOption:1},B);
 const invalid=await req('/api/records','POST',{kind:'nl.questions',data:{title:'Bad options',subject:subject.id,format:'MCQ',options:'A\nA\nB\nC',correctOption:1}},B);assert.equal(invalid.status,400);
 assert.equal((await req('/api/records','POST',{kind:'nl.questions',data:{title:'Cross account',subject:subject.id}},C)).status,400);
 const task=await create('lo.tasks',{title:'Assignment task',due:'2026-12-24',project:'VEYLQON Learn'},B);const assignment=await create('nl.assignments',{title:'Assignment',subject:subject.id,task:task.id,due:'2026-12-24'},B);
 assert.equal((await req('/api/records/'+assignment.id,'PATCH',{revision:0,data:{...assignment,done:true}},B)).status,200);
 const path=await create('nl.roadmaps',{title:'Python',steps:'One\nTwo',completed:1},B);assert.equal(path.completed,1);assert.match(path.steps,/\[x\] One/);
 const result=await create('nl.results',{title:'MCQ practice',subject:subject.id,date:'2026-12-08',mode:'MCQ',correct:2,total:3},B);assert.equal(result.correct,2);
 assert.equal((await req('/api/records','POST',{kind:'nl.results',data:{title:'Bad score',date:'2026-12-08',correct:4,total:3}},B)).status,400);
 const list=(await req('/api/records','GET',undefined,B)).body;assert.equal(list.find(x=>x.id===assignment.id).done,true);assert.equal(list.find(x=>x.id===q.id).correctOption,1);assert.ok(list.some(x=>x.id===paper.id));assert.ok(!(await req('/api/records','GET',undefined,C)).body.some(x=>[subject.id,q.id,path.id,assignment.id,result.id].includes(x.id)));
});

test('Learn 3: resource tags and favorites persist privately; local SVGs are served',async()=>{
 const resource=await create('nl.resources',{title:'Revision material',type:'Document',link:'https://example.test/course.pdf',tags:'exam, OS'},B);
 assert.equal(resource.favorite,false);assert.equal((await req('/api/records/'+resource.id,'PATCH',{revision:0,data:{...resource,favorite:true}},B)).status,200);
 assert.equal((await req('/api/records/'+resource.id,'PATCH',{revision:1,data:{...resource,title:'Other user edit'}},C)).status,404);
 const own=(await req('/api/records','GET',undefined,B)).body.find(x=>x.id===resource.id);assert.equal(own.tags,'exam, OS');assert.equal(own.favorite,true);assert.ok(!(await req('/api/records','GET',undefined,C)).body.some(x=>x.id===resource.id));
 assert.equal((await req('/api/records','POST',{kind:'nl.resources',data:{title:'Bad URL',link:'javascript:alert(1)'}},B)).status,400);
 const {learnIcons,learnIconPath}=await import('../web/core/learn-icons.js');for(const id of Object.keys(learnIcons)){const r=await fetch(base+learnIconPath(id));assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/image\/svg\+xml/);}
});

test('Finance 3 payment capability endpoint never advertises real money movement',async()=>{assert.equal((await req('/api/pay/capabilities')).status,401);const r=await req('/api/pay/capabilities','GET',undefined,B);assert.equal(r.status,200);assert.equal(r.body.mode,'record-only');for(const k of ['bankLinking','transfer','receive','upiId','wallet','networkVerifiedHistory'])assert.equal(r.body[k],false);assert.equal((await req('/api/pay/transfer','POST',{amount:100},B)).status,404);const vendor=await req('/vendor/jsqr.js');assert.ok([200,503].includes(vendor.status));if(vendor.status===200)assert.match(vendor.body,/jsQR/);});
test('health activity session is retry safe and routes are validated',async()=>{const body={sessionId:'7ee043bb-6166-410d-8a25-5802918bf800',data:{title:'Recorded run',type:'Run',source:'GPS',date:'2026-12-09',distance:99,minutes:5,route:JSON.stringify([{lat:0,lon:0,time:1000},{lat:0,lon:.001,time:31000}])}};const first=await req('/api/health/activity-session','POST',body,B);assert.equal(first.status,200);assert.ok(first.body.distance>.1&&first.body.distance<.12);const retry=await req('/api/health/activity-session','POST',body,B);assert.equal(retry.body.id,first.body.id);const other=await req('/api/health/activity-session','POST',body,C);assert.notEqual(other.body.id,first.body.id);const invalid=await req('/api/health/activity-session','POST',{...body,sessionId:'7ee043bb-6166-410d-8a25-5802918bf801',data:{...body.data,route:'[{"lat":100}]'}},B);assert.equal(invalid.status,400);});
test('health quest check-in uses owner records, rejects forged and premature progress, deduplicates concurrent requests',async()=>{const {wallTime}=await import('../web/core/reminder-model.js');const date=wallTime(new Date(),'Asia/Kolkata').slice(0,10);const rest=String((new Date(date+'T00:00:00Z').getUTCDay()+1)%7);const q=await create('nh.quests',{title:'Daily push-ups',exercise:'Push-ups',target:4,increment:1,start:date,recoveryDays:rest},B);const b={id:q.id,date,recovered:true};assert.equal((await req('/api/health/quest-checkin','POST',b,C)).status,404);assert.equal((await req('/api/health/quest-checkin','POST',b,B)).status,400);assert.equal((await req('/api/records','POST',{kind:'nh.questlogs',data:{title:'Forged',quest:q.id,date,target:1,actual:100,recovered:true}},B)).status,403);const w=await create('nh.workouts',{title:'Workout sets',exercise:'Push-ups',date,setDetails:'3 | 0\n2 | 0'},B);assert.equal(w.reps,5);assert.equal(w.sets,2);const rs=await Promise.all([req('/api/health/quest-checkin','POST',b,B),req('/api/health/quest-checkin','POST',b,B)]);assert.ok(rs.every(r=>r.status===200),JSON.stringify(rs));assert.equal(rs[0].body.id,rs[1].body.id);assert.equal(rs[0].body.actual,5);assert.equal(rs[0].body.target,4);assert.equal((await req('/api/records/'+rs[0].body.id,'PATCH',{revision:0,data:{...rs[0].body,actual:999}},B)).status,403);});
test('health schedule is atomic and retry-safe and camera save is idempotent',async()=>{const date='2026-12-19',rows=[{title:'Health2 test training',activity:'Walk',date,minutes:20}];const bad=await req('/api/health/schedule','POST',{rows:[...rows,{title:'Bad',date:'2026-02-30',minutes:10}]},B);assert.equal(bad.status,400);const first=await req('/api/health/schedule','POST',{rows},B);assert.deepEqual(first.body,{added:1,skipped:0});assert.deepEqual((await req('/api/health/schedule','POST',{rows},B)).body,{added:0,skipped:1});const body={sessionId:'7ee043bb-6166-410d-8a25-5802918bf802',data:{title:'Camera reps',exercise:'Squats',date,reps:5,sets:1,source:'Camera'}};const a=await req('/api/health/camera-session','POST',body,B);assert.equal(a.status,200);assert.equal((await req('/api/health/camera-session','POST',body,B)).body.id,a.body.id);assert.notEqual((await req('/api/health/camera-session','POST',body,C)).body.id,a.body.id);});
test('Health 3 wellness records are private and validated, legacy nutrition remains editable',async()=>{const date='2026-12-09';const n=await create('nh.nutrition',{title:'Manual meal',date,calories:200,protein:10},B);assert.equal(n.servings,1);assert.equal(n.source,'Manual estimate');const f=await create('nh.foods',{title:'Saved label',serving:'1 cup',calories:100,protein:4},B);const goal=await create('nh.targets',{title:'My target',date,waterMl:1800},B);const s=await create('nh.sleep',{title:'Daily sleep',date,hours:7.5,quality:'Good'},B);const m=await create('nh.measurements',{title:'Weight only',date,weight:55},B);const meal=await create('nh.mealplans',{title:'Meal plan',date,diet:'Vegan',goal:'Endurance',meals:'Day 1: rice and dal'},B);assert.equal(m.height,0);assert.equal(s.quality,'Good');assert.equal(goal.waterMl,1800);for(const x of [n,f,goal,s,m,meal]){assert.equal((await req('/api/records/'+x.id,'PATCH',{revision:0,data:{...x,title:'Unauthorized'}},C)).status,404);}for(const [kind,data] of [['nh.water',{title:'Bad',date,ml:-1}],['nh.targets',{title:'Bad',date,waterMl:20000}],['nh.measurements',{title:'Bad',date}],['nh.sleep',{title:'Bad',date,hours:25}],['nh.nutrition',{title:'Bad',date:'2026-02-30',calories:10}]])assert.equal((await req('/api/records','POST',{kind,data},B)).status,400,kind);assert.equal((await req('/api/records/'+n.id,'PATCH',{revision:0,data:{...n,calories:250}},B)).status,200);const other=(await req('/api/records','GET',undefined,C)).body;assert.ok(!other.some(x=>[n,f,goal,s,m,meal].some(y=>y.id===x.id)));});

test('Unified Cloud: nested folders, ownership, move, star, archive, restore and export',async()=>{
 const root=await req('/api/cloud/folders','POST',{name:'Study'},B);assert.equal(root.status,201);const parent=root.body.id;
 const child=await req('/api/cloud/folders','POST',{name:'Notes',parent},B);assert.equal(child.status,201);assert.equal((await req('/api/cloud/folders','POST',{name:'Invalid',parent},C)).status,404);
 assert.ok(!(await req('/api/cloud/folders','GET',undefined,C)).body.some(f=>f.id===parent));
 const f=await req('/api/files','POST',{name:'unified.txt',mime:'text/plain',data:Buffer.from('Cloud workspace').toString('base64'),folder:child.body.id},B);assert.equal(f.status,201);const id=f.body.id;
 assert.equal((await req('/api/files/'+id,'PATCH',{starred:true,archived:true},C)).status,404);assert.equal((await req('/api/files/'+id,'PATCH',{starred:true,archived:true},B)).status,200);
 let meta=(await req('/api/files','GET',undefined,B)).body.find(x=>x.id===id);assert.equal(meta.folder,child.body.id);assert.equal(meta.starred,1);assert.equal(meta.archived,1);
 assert.equal((await req('/api/cloud/folders/'+child.body.id,'DELETE',undefined,B)).status,409);assert.equal((await req('/api/files/'+id,'PATCH',{folder:'',archived:false},B)).status,200);assert.equal((await req('/api/cloud/folders/'+child.body.id,'DELETE',undefined,B)).status,200);assert.equal((await req('/api/cloud/folders/'+parent,'DELETE',undefined,C)).status,404);
 const data=(await req('/api/account/export','GET',undefined,B)).body;assert.ok(data.folders.some(x=>x.id===parent));assert.ok(data.files.some(x=>x.id===id&&x.starred===1&&!x.archived));assert.equal((await req('/api/files/'+id,'GET',undefined,B)).body,'Cloud workspace');
});
test('Unified Store: cart owner isolation, duplicate protection and concurrent free order',async()=>{
 const f=await req('/api/files','POST',{name:'product.txt',mime:'text/plain',data:Buffer.from('free sample').toString('base64')},C);assert.equal(f.status,201);
 const l=await req('/api/store/listings','POST',{title:'Unified digital download',description:'Free item',kind:'Digital',price:0,file:f.body.id},C);assert.equal(l.status,201);
 const data={kind:'ns.cart',data:{title:'Unified digital download',listing:l.body.id}};const added=await Promise.all([req('/api/records','POST',data,B),req('/api/records','POST',data,B)]);assert.deepEqual(added.map(r=>r.status).sort(),[201,409]);const item=added.find(r=>r.status===201).body;
 assert.equal((await req('/api/records','POST',data,C)).status,400);assert.equal((await req('/api/records/'+item.id,'PATCH',{revision:0,deleted:true},C)).status,404);
 const orders=await Promise.all([req('/api/store/orders','POST',{listing:l.body.id},B),req('/api/store/orders','POST',{listing:l.body.id},B)]);assert.deepEqual(orders.map(x=>x.status).sort(),[200,201]);assert.equal(orders[0].body.id,orders[1].body.id);assert.equal((await req('/api/files/'+f.body.id,'GET',undefined,B)).body,'free sample');
});
test('Unified Learn: private lesson notes use a valid owned course and lesson',async()=>{const {catalog,catalogData,courseLessons}=await import('../web/core/learn-model.js');const course=await create('nl.courses',catalogData(catalog[0]),B);const data={title:'Class notes',course:course.id,lesson:courseLessons(course)[0].key,body:'Private study note'};const note=await create('nl.lessonnotes',data,B);assert.equal(note.body,'Private study note');assert.equal((await req('/api/records','POST',{kind:'nl.lessonnotes',data},C)).status,400);assert.equal((await req('/api/records','POST',{kind:'nl.lessonnotes',data:{...data,lesson:'invalid'}},B)).status,400);});
test('Unified Developer: issues and deployments link only to owned projects',async()=>{const project=await create('nd.projects',{title:'Project test'},B);const issue=await create('nd.issues',{title:'Fix UI',project:project.id},B);const deployment=await create('nd.deployments',{title:'Release',project:project.id,status:'Successful'},B);assert.equal(issue.status,'Open');assert.equal(deployment.status,'Successful');assert.equal((await req('/api/records','POST',{kind:'nd.issues',data:{title:'Unauthorized',project:project.id}},C)).status,400);});

test('Cloud 1: folders move and star without cycles or cross-account destinations',async()=>{
 const a=(await req('/api/cloud/folders','POST',{name:'Cloud parent'},B)).body.id;
 const b=(await req('/api/cloud/folders','POST',{name:'Cloud child',parent:a},B)).body.id;
 const other=(await req('/api/cloud/folders','POST',{name:'Foreign folder'},C)).body.id;
 assert.equal((await req('/api/cloud/folders/'+a,'PATCH',{parent:b},B)).status,409);
 assert.equal((await req('/api/cloud/folders/'+a,'PATCH',{parent:a},B)).status,409);
 assert.equal((await req('/api/cloud/folders/'+b,'PATCH',{parent:other},B)).status,404);
 assert.equal((await req('/api/cloud/folders/'+b,'PATCH',{parent:'',starred:true},B)).status,200);
 const row=(await req('/api/cloud/folders','GET',undefined,B)).body.find(x=>x.id===b);assert.equal(row.parent,'');assert.equal(row.starred,1);assert.ok(row.updated);
});
test('Cloud 1: copies, private access history and atomic batch rollback',async()=>{
 const f=await req('/api/files','POST',{name:'Cloud test.txt',mime:'text/plain',data:Buffer.from('private copy').toString('base64')},B);assert.equal(f.status,201);const id=f.body.id;
 const cp=await req('/api/files/'+id+'/copy','POST',{},B);assert.equal(cp.status,201);assert.notEqual(cp.body.id,id);assert.equal((await req('/api/files/'+cp.body.id,'GET',undefined,B)).body,'private copy');
 assert.equal((await req('/api/files/'+id+'/copy','POST',{},C)).status,404);
 const foreign=(await req('/api/files','POST',{name:'Foreign.txt',data:'YQ=='},C)).body.id;
 assert.equal((await req('/api/cloud/batch','POST',{ids:[id,foreign],action:'star'},B)).status,404);
 assert.equal((await req('/api/files','GET',undefined,B)).body.find(x=>x.id===id).starred,0);
 assert.equal((await req('/api/cloud/batch','POST',{ids:[id,cp.body.id],action:'archive'},B)).status,200);
 assert.equal((await req('/api/cloud/batch','POST',{ids:[id,cp.body.id],action:'restore'},B)).status,200);
 assert.equal((await req('/api/cloud/batch','POST',{ids:[id,id],action:'star'},B)).status,400);
 assert.equal((await req('/api/files/'+id+'/share','POST',{email:'cara@example.test'},B)).status,200);
 let cfiles=(await req('/api/files','GET',undefined,C)).body;assert.equal(cfiles.find(x=>x.id===id).accessed,null);
 assert.equal((await req('/api/files/'+id,'GET',undefined,C)).body,'private copy');
 cfiles=(await req('/api/files','GET',undefined,C)).body;assert.ok(cfiles.find(x=>x.id===id).accessed);
 assert.equal((await req('/api/files','GET',undefined,B)).body.find(x=>x.id===id).accessed,null);
 assert.equal((await req('/api/files/'+id+'/revoke','POST',{email:'cara@example.test'},B)).status,200);
 assert.ok(!(await req('/api/files','GET',undefined,C)).body.some(x=>x.id===id));
 assert.equal((await req('/api/files','POST',{name:'bad.txt',data:'YQ'},B)).status,400);
});
test('Cloud 1: files linked to store orders retain access',async()=>{
 const f=await req('/api/files','POST',{name:'Retained product.txt',data:'YQ=='},C);assert.equal(f.status,201);const id=f.body.id;
 const l=await req('/api/store/listings','POST',{title:'Protected product',description:'Free download',kind:'Digital',price:0,file:id},C);assert.equal(l.status,201);
 assert.equal((await req('/api/store/orders','POST',{listing:l.body.id},B)).status,201);
 assert.equal((await req('/api/files/'+id+'/revoke','POST',{email:'bob@example.test'},C)).status,409);
 assert.equal((await req('/api/files/'+id,'DELETE',undefined,C)).status,409);
 assert.equal((await req('/api/files/'+id,'GET',undefined,B)).body,'a');
});
