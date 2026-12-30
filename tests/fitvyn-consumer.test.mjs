import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {start} from '../server/index.js';
const PASSWORD='test-consumer-password-123';
test('Fitvyn authenticated consumer workflow and data isolation via HTTP',async t=>{
 const app=await start(0);t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.port,db=app.db;
 const call=async(path,token,method='GET',data)=>{const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});return {status:r.status,data:await r.json()}};
 const api=(p,t,m,d)=>call('/api/health/fitvyn/'+p,t,m,d);
 const register=async name=>{const n=name==='consumerone'?'112':'113';const r=await call('/api/mobile/register',null,'POST',{name,email:name+'@example.test',username:name,phone:'+919999991'+n,dob:'2000-01-01',gender:'Prefer not to say',password:PASSWORD,confirmPassword:PASSWORD,timezone:'Asia/Kolkata'});assert.equal(r.status,200,JSON.stringify(r));await db.query('UPDATE nx2_users SET email_verified=1 WHERE id=?',[r.data.user.id]);return {id:r.data.user.id,token:r.data.token}};
 const a=await register('consumerone'),b=await register('consumertwo');
 assert.equal((await api('preferences')).status,401);
 const first=await api('preferences',a.token);assert.equal(first.data.revision,0);
 assert.equal((await api('preferences',a.token,'PUT',{revision:0,settings:{onboarded:true,sports:['Run'],units:'metric'}})).status,200);
 assert.equal((await api('preferences',a.token,'PUT',{revision:0,settings:{units:'imperial'}})).status,409);
 assert.equal((await call('/api/health/privacy',a.token)).data.settings.activity_visibility,'Only Me');
 assert.equal((await api('preferences',b.token)).data.settings.onboarded,false);
 const g=await api('gear',a.token,'POST',{name:'Running shoes',sport:'Run',limitKm:600,isDefault:true});assert.equal(g.status,201);const gearId=g.data.item.id;
 assert.equal((await api('gear/'+gearId,b.token,'PATCH',{revision:0,retired:true})).status,404);
 const replacement=await api('gear',a.token,'POST',{name:'Second shoes',sport:'Run',isDefault:true});assert.equal(replacement.status,201);const gearRows=(await api('gear',a.token)).data.items;assert.equal(gearRows.filter(x=>x.isDefault).length,1);assert.equal(gearRows.find(x=>x.isDefault).id,replacement.data.item.id);
 const goal=await api('goals',a.token,'POST',{title:'10 km',sport:'Run',metric:'distance',target:10,period:'week'});assert.equal(goal.status,201);
 const session=randomUUID(),stamp=Date.now()-10000,date=new Date(stamp).toISOString().slice(0,10),data={title:'Morning run',type:'Run',date,distance:0,minutes:2,source:'GPS',gearId,visibility:'Only Me',mapHidden:true,maskStartEndMeters:100,route:JSON.stringify([{lat:12.1,lon:77.1,time:stamp},{lat:12.1001,lon:77.1001,time:stamp+10000}])};
 const record=await call('/api/health/activity-session',a.token,'POST',{sessionId:session,data});assert.equal(record.status,200,JSON.stringify(record));const rid=record.data.id;
 const repeated=await call('/api/health/activity-session',a.token,'POST',{sessionId:session,data});assert.equal(repeated.data.id,rid);
 assert.equal((await api('activities/'+rid,b.token)).status,404);
 const details=await api('activities/'+rid,a.token);assert.equal(details.status,200);assert.equal(details.data.activity.points.length,2);assert.equal(details.data.activity.visibility,'Only Me');
 const list=await api('activities',a.token);assert.equal(list.data.items.length,1);assert.equal(Object.hasOwn(list.data.items[0],'route'),false);
 const stats=await api('summary?period=week&date='+date,a.token);assert.equal(stats.data.totals.activities,1);
 assert.ok((await api('gear',a.token)).data.items.find(x=>x.id===gearId).distanceKm>0);
 const update=await api('activities/'+rid,a.token,'PATCH',{revision:0,title:'Updated title',notes:'Felt good'});assert.equal(update.status,200);assert.equal(update.data.activity.route,data.route);
 assert.equal((await api('activities/'+rid,a.token,'PATCH',{revision:1,distance:100})).status,400);
 await call('/api/health/athletes/me',a.token,'PUT',{bio:'',city:'',visibility:'Public',show_level:true});
 const audience=await api('activities/'+rid,a.token,'PATCH',{revision:1,visibility:'Public'});assert.equal(audience.status,200);
 assert.equal((await db.query('SELECT visibility FROM nh_social_posts WHERE activity_id=?',[rid])).rows[0].visibility,'Only Me');
 assert.equal((await call('/api/health/social/posts/'+rid,b.token)).status,404);

 assert.equal((await api('export?section=activities',b.token)).data.items.length,0);
 assert.equal((await api('activities/'+rid,a.token,'DELETE',{revision:2})).status,200);
 assert.equal((await api('activities/'+rid,a.token)).status,404);
 assert.equal((await db.query('SELECT deleted FROM nx2_records WHERE id=?',[rid])).rows[0].deleted,1);
 const gps=await call('/api/health/activity-session',a.token,'POST',{sessionId:randomUUID(),data:Object.fromEntries(Object.entries(data).filter(([key])=>key!=='gearId'))});assert.equal(gps.status,200);assert.equal(gps.data.gearId,replacement.data.item.id);
 const manual={title:'Manual run',type:'Run',date,distance:2,minutes:20,source:'Manual'};
 const run=await call('/api/records',a.token,'POST',{kind:'nh.activities',data:manual});assert.equal(run.status,201);assert.equal(run.data.gearId,replacement.data.item.id);
 const none=await call('/api/records',a.token,'POST',{kind:'nh.activities',data:{...manual,gearId:''}});assert.equal(none.status,201);assert.equal(none.data.gearId,'');
 assert.equal((await api('gear/'+replacement.data.item.id,a.token,'PATCH',{revision:0,retired:true})).data.item.isDefault,false);
 const after=await call('/api/records',a.token,'POST',{kind:'nh.activities',data:manual});assert.equal(after.data.gearId,'');

});
test('Pinned conversations and client message replay do not disclose other accounts',async t=>{
 const app=await start(0);t.after(()=>app.close());const db=app.db,base='http://127.0.0.1:'+app.port;
 async function request(path,token,method='GET',data){const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});return {status:r.status,data:await r.json()}}
 async function register(i){const name='inboxuser'+i;const r=await request('/api/mobile/register',null,'POST',{name,email:name+'@example.test',username:name,phone:'+919999993'+String(i).padStart(3,'0'),dob:'2000-01-01',gender:'Prefer not to say',password:PASSWORD,confirmPassword:PASSWORD,timezone:'Asia/Kolkata'});assert.equal(r.status,200);await db.query('UPDATE nx2_users SET email_verified=1 WHERE id=?',[r.data.user.id]);return {id:r.data.user.id,token:r.data.token}}
 const a=await register(1),b=await register(2),c=await register(3),now=new Date().toISOString();
 for(const peer of [b,c])for(const [from,to] of [[a,peer],[peer,a]])await db.query('INSERT INTO nh_social_follows(follower,followed,created) VALUES(?,?,?)',[from.id,to.id,now]);
 const clientId=randomUUID(),route='/api/health/inbox/threads/'+b.id;
 const sent=await request(route,a.token,'POST',{body:'hello',clientId});assert.equal(sent.status,201);
 assert.equal((await request(route,a.token,'POST',{body:'hello',clientId})).data.id,sent.data.id);
 assert.equal((await request(route,a.token,'POST',{body:'changed',clientId})).status,409);
 const notif=await request('/api/health/inbox/notifications',b.token);assert.equal(notif.data.items.length,1);
 await request('/api/health/inbox/notifications/read-all',b.token,'POST',{});
 assert.ok((await request('/api/health/inbox/notifications',b.token)).data.items[0].read_at);
 for(let i=0;i<305;i++)await db.query('INSERT INTO nh_direct_messages(id,sender,recipient,body,created) VALUES(?,?,?,?,?)',[randomUUID(),c.id,a.id,'newer',new Date(Date.now()+i+1000).toISOString()]);
 assert.equal((await request('/api/health/inbox/pins/'+b.id,a.token,'PUT',{pinned:true})).status,200);
 const conv=await request('/api/health/inbox/conversations',a.token);assert.equal(conv.data.items.length,2);assert.equal(conv.data.items[0].peer,b.id);assert.equal(conv.data.items[0].pinned,true);
 assert.equal((await request('/api/health/inbox/pins/'+b.id,c.token,'PUT',{pinned:true})).status,404);
 const bExport=await apiExport(b.token),cExport=await apiExport(c.token);assert.equal(bExport.filter(x=>x.body==='hello').length,1);assert.equal(cExport.some(x=>x.body==='hello'),false);
 await request('/api/health/inbox/messages/'+sent.data.id+'/unsend',a.token,'POST',{});
 assert.equal((await apiExport(b.token)).some(x=>x.id===sent.data.id),false);
 async function apiExport(token){return (await request('/api/health/fitvyn/export?section=messages',token)).data.items;}

});
