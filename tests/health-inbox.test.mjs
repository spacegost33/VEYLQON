import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDb} from '../server/core/db.js';
import inbox,{healthInboxSchema,mutualFollow} from '../server/products/health/inbox.js';
import {healthSocialSchema} from '../server/products/health/social.js';
const a=randomUUID(),b=randomUUID(),c=randomUUID();
const invoke=async(db,uid,path,method='GET',data)=>{let result;await inbox({db,path,method,url:new URL(path,'http://local'),user:{id:uid},send:(payload,status=200)=>{result={payload,status};return true},body:async()=>data});return result};
test('mutual follow gate, messages, notifications, unsend and privacy',async()=>{
 const db=await openDb();try{
 await healthSocialSchema(db);await healthInboxSchema(db);
 for(const [id,name] of [[a,'A'],[b,'B'],[c,'C']])await db.query('INSERT INTO nx2_users(id,email,password,name,created) VALUES(?,?,?,?,?)',[id,id+'@test.invalid','hash',name,new Date().toISOString()]);
 await assert.rejects(invoke(db,a,'/api/health/inbox/threads/'+b,'POST',{body:'hi'}),/mutual/);
 await db.query('INSERT INTO nh_social_follows(follower,followed,created) VALUES(?,?,?)',[a,b,new Date().toISOString()]);
 await assert.rejects(invoke(db,a,'/api/health/inbox/threads/'+b,'POST',{body:'hi'}),/mutual/);
 await db.query('INSERT INTO nh_social_follows(follower,followed,created) VALUES(?,?,?)',[b,a,new Date().toISOString()]);
 assert.equal(await mutualFollow(db,a,b),true);
 const sent=await invoke(db,a,'/api/health/inbox/threads/'+b,'POST',{body:'hello'});assert.equal(sent.status,201);
 const thread=await invoke(db,b,'/api/health/inbox/threads/'+a);assert.equal(thread.payload.items[0].body,'hello');
 const notifications=await invoke(db,b,'/api/health/inbox/notifications');assert.equal(notifications.payload.items.length,1);
 await invoke(db,b,'/api/health/inbox/notifications/'+notifications.payload.items[0].id,'PATCH');
 assert.ok((await invoke(db,b,'/api/health/inbox/notifications')).payload.items[0].read_at);
 await invoke(db,a,'/api/health/inbox/messages/'+sent.payload.id+'/unsend','POST');
 assert.equal((await invoke(db,b,'/api/health/inbox/threads/'+a)).payload.items.length,0);
 await db.query('INSERT INTO nx2_blocks(owner,blocked) VALUES(?,?)',[a,b]);
 await assert.rejects(invoke(db,b,'/api/health/inbox/threads/'+a),/unavailable/);
 await assert.rejects(invoke(db,c,'/api/health/inbox/threads/'+a),/mutual/);
 }finally{await db.close()}
});
