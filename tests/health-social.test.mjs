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
await invoke(db,'b','/api/health/social/follow/a','POST');feed=await invoke(db,'b','/api/health/social/feed?filter=Following');assert.deepEqual(feed.payload.items.map(x=>x.body),['public','followers']);
await invoke(db,'b',`/api/health/social/posts/${pub.payload.id}/like`,'POST');feed=await invoke(db,'b','/api/health/social/feed?filter=Following');assert.equal(Number(feed.payload.items[0].likes),1);
await invoke(db,'a',`/api/health/social/posts/${pub.payload.id}`,'DELETE');feed=await invoke(db,'b','/api/health/social/feed?filter=Discover');assert.equal(feed.payload.items.some(x=>x.id===pub.payload.id),false);
}finally{await db.close()}});
test('posts reject unsupported activity links and invalid visibility',async()=>{const db=await setup();try{await assert.rejects(invoke(db,'a','/api/health/social/posts','POST',{body:'hello',visibility:'Public',activity_id:'x'}));await assert.rejects(invoke(db,'a','/api/health/social/posts','POST',{body:'hello',visibility:'Anyone'}));}finally{await db.close()}});
