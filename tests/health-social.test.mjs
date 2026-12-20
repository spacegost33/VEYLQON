import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/core/db.js';
import social,{healthSocialSchema} from '../server/products/health/social.js';

const user=(id,name)=>[id,`${id}@example.test`,'hash',name,new Date().toISOString()];
async function setup(){const db=await openDb();await healthSocialSchema(db);await db.query("DELETE FROM nx2_users WHERE id IN ('a','b')");await db.query('INSERT INTO nx2_users(id,email,password,name,created) VALUES(?,?,?,?,?)',user('a','Alice'));await db.query('INSERT INTO nx2_users(id,email,password,name,created) VALUES(?,?,?,?,?)',user('b','Bob'));return db}
async function invoke(db,id,path,method='GET',data){let response;const handled=await social({db,path:path.split('?')[0],method,url:new URL(path,'http://local'),user:{id},send:(payload,status=200)=>{response={payload,status};return true},body:async()=>data});assert.equal(handled,true);return response}
test('private social posts stay private; follows reveal follower posts',async()=>{const db=await setup();try{
const only=await invoke(db,'a','/api/health/social/posts','POST',{body:'private',visibility:'Only Me'});assert.equal(only.status,201);
const follower=await invoke(db,'a','/api/health/social/posts','POST',{body:'followers',visibility:'Followers'});assert.equal(follower.status,201);
const pub=await invoke(db,'a','/api/health/social/posts','POST',{body:'public',visibility:'Public'});assert.equal(pub.status,201);
let feed=await invoke(db,'b','/api/health/social/feed?filter=Discover');assert.deepEqual(feed.payload.items.map(x=>x.body),['public']);
await invoke(db,'b','/api/health/social/follow/a','POST');feed=await invoke(db,'b','/api/health/social/feed?filter=Following');assert.deepEqual(feed.payload.items.map(x=>x.body).sort(),['followers','public']);
await invoke(db,'b',`/api/health/social/posts/${pub.payload.id}/like`,'POST');feed=await invoke(db,'b','/api/health/social/feed?filter=Following');assert.equal(Number(feed.payload.items.find(x=>x.id===pub.payload.id).likes),1);
await invoke(db,'a',`/api/health/social/posts/${pub.payload.id}`,'DELETE');feed=await invoke(db,'b','/api/health/social/feed?filter=Discover');assert.equal(feed.payload.items.some(x=>x.id===pub.payload.id),false);
}finally{await db.close()}});
test('posts reject unsupported activity links and invalid visibility',async()=>{const db=await setup();try{await assert.rejects(invoke(db,'a','/api/health/social/posts','POST',{body:'hello',visibility:'Public',activity_id:'x'}));await assert.rejects(invoke(db,'a','/api/health/social/posts','POST',{body:'hello',visibility:'Anyone'}));}finally{await db.close()}});
test('story visibility, unique viewers, likes, replies and expiry',async()=>{const db=await setup();try{
const story=(await invoke(db,'a','/api/health/social/stories','POST',{body:'today run',visibility:'Followers'})).payload;
const path='/api/health/social/stories/'+story.id;
await assert.rejects(invoke(db,'b',path));
await invoke(db,'b','/api/health/social/follow/a','POST');
assert.equal((await invoke(db,'b','/api/health/social/stories')).payload.items.length,1);
await invoke(db,'b',path);await invoke(db,'b',path);
assert.equal((await invoke(db,'a',path+'/viewers')).payload.items.length,1);
await assert.rejects(invoke(db,'b',path+'/viewers'));
await invoke(db,'b',path+'/like','POST');
await assert.rejects(invoke(db,'b',path+'/reply','POST',{body:'nice'}));
await invoke(db,'a','/api/health/social/follow/b','POST');
assert.equal((await invoke(db,'b',path+'/reply','POST',{body:'nice'})).status,201);
await db.query("UPDATE nh_social_stories SET expires='2000-01-01T00:00:00.000Z'");
await assert.rejects(invoke(db,'b',path));
assert.equal((await invoke(db,'b','/api/health/social/stories')).payload.items.length,0);
}finally{await db.close()}});
test('post detail, comment threading, ownership and reports',async()=>{const db=await setup();try{
const p=(await invoke(db,'a','/api/health/social/posts','POST',{body:'run',visibility:'Public'})).payload;
const path='/api/health/social/posts/'+p.id;
assert.equal((await invoke(db,'b',path)).payload.post.body,'run');
const c=(await invoke(db,'b',path+'/comments','POST',{body:'nice'})).payload;
await invoke(db,'a',path+'/comments','POST',{body:'thanks',parent_id:c.id});
const items=(await invoke(db,'b',path+'/comments')).payload.items;
assert.equal(items.length,2);assert.ok(items.some(x=>x.parent_id===c.id));
await assert.rejects(invoke(db,'a','/api/health/social/comments/'+c.id,'PATCH',{body:'bad'}));
await invoke(db,'b','/api/health/social/comments/'+c.id,'PATCH',{body:'great'});
await invoke(db,'b',path+'/report','POST',{reason:'testing report'});
assert.equal((await db.query('SELECT COUNT(*) AS n FROM nh_social_reports')).rows[0].n,1);
await invoke(db,'a',path,'PATCH',{body:'updated',visibility:'Only Me'});
await assert.rejects(invoke(db,'b',path));
}finally{await db.close()}});
test('workouts use owned records and route shapes omit raw coordinates and time; discovery includes profiles by default but respects blocks',async()=>{const db=await setup();try{
const created=new Date().toISOString(),route=[{lat:12.91,lon:77.61,time:1000},{lat:12.92,lon:77.62,time:2000}];
await db.query('INSERT INTO nx2_records(id,owner,kind,data,created,updated) VALUES(?,?,?,?,?,?)',['activity-test','a','nh.activities',JSON.stringify({type:'Run',date:'2026-12-19',distance:2,minutes:13,source:'GPS',route}),created,created]);
await assert.rejects(invoke(db,'b','/api/health/social/posts','POST',{body:'wrong owner',visibility:'Public',activity_id:'activity-test'}));
const first=(await invoke(db,'a','/api/health/social/posts','POST',{visibility:'Public',activity_id:'activity-test'})).payload;
const second=(await invoke(db,'a','/api/health/social/posts','POST',{visibility:'Public',activity_id:'activity-test',share_route:true})).payload;
assert.deepEqual((await invoke(db,'b','/api/health/social/posts/'+first.id)).payload.post.activity.shape,[]);
const workout=(await invoke(db,'b','/api/health/social/posts/'+second.id)).payload.post.activity;
assert.ok(workout.shape.length>1);assert.ok(workout.shape.every(p=>Object.keys(p).every(k=>['x','y','segment'].includes(k))));assert.equal(workout.route,undefined);
assert.equal((await invoke(db,'b','/api/health/social/people?q=Ali')).payload.items.length,1);
await db.query('INSERT INTO nh_athlete_profiles(owner,visibility,updated) VALUES(?,?,?)',['a','Public',created]);
await db.query('INSERT INTO nh_privacy(owner,settings,updated) VALUES(?,?,?)',['a',JSON.stringify({discoverable:true}),created]);
assert.equal((await invoke(db,'b','/api/health/social/people?q=Ali')).payload.items[0].id,'a');
await db.query('INSERT INTO nx2_blocks(owner,blocked) VALUES(?,?)',['a','b']);
assert.equal((await invoke(db,'b','/api/health/social/people?q=Ali')).payload.items.length,0);
await assert.rejects(invoke(db,'b','/api/health/social/posts/'+second.id));
}finally{await db.close()}});
