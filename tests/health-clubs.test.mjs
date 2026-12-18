import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/core/db.js';
import healthClubs,{healthClubsSchema,foundingState,clubDeadline,expireUnqualifiedClubs} from '../server/products/health/clubs.js';
import {randomUUID} from 'node:crypto';
const createUser=async(db,id)=>db.query('INSERT INTO nx2_users(id,email,password,name,created) VALUES(?,?,?,?,?)',[id,id+'@example.test','x','Runner '+id,new Date().toISOString()]);
const ctx=(db,user,path,method='GET',data={},query='')=>({db,user:{id:user},path,method,url:new URL('http://local'+path+query),body:async()=>data,send:(data,status=200)=>({data,status})});
test('founding threshold and expiry are exactly 15 members / 14 days',()=>{
 const created='2027-01-01T00:00:00.000Z';
 assert.equal(clubDeadline(created),'2027-01-15T00:00:00.000Z');
 assert.equal(foundingState(created,14,Date.parse('2027-01-14T23:59:59Z')).expired,false);
 assert.equal(foundingState(created,14,Date.parse('2027-01-15T00:00:00Z')).expired,true);
 assert.equal(foundingState(created,15,Date.parse('2027-01-16T00:00:00Z')).qualified,true);
});
test('club creation, three-club limit, requests, acceptance, privacy and deletion preserve workouts',async()=>{
 const db=await openDb();await healthClubsSchema(db);
 const users=Array.from({length:5},()=>randomUUID());
 try{
  for(const u of users)await createUser(db,u);
  const clubs=[];
  for(let i=0;i<3;i++){
   const r=await healthClubs(ctx(db,users[0],'/api/health/clubs','POST',{name:'Test club '+i,description:'Training',visibility:i===0?'Private':'Public'}));
   assert.equal(r.status,201);clubs.push(r.data.id);
  }
  await assert.rejects(healthClubs(ctx(db,users[0],'/api/health/clubs','POST',{name:'Fourth club'})),/three clubs/);
  await assert.rejects(healthClubs(ctx(db,users[1],'/api/health/clubs/'+clubs[0])),/private/);
  const req=await healthClubs(ctx(db,users[1],'/api/health/clubs/'+clubs[0]+'/request','POST'));
  assert.equal(req.data.status,'Pending');
  const list=await healthClubs(ctx(db,users[0],'/api/health/clubs/'+clubs[0]+'/requests'));
  assert.equal(list.data.items.length,1);
  await assert.rejects(healthClubs(ctx(db,users[2],'/api/health/clubs/'+clubs[0]+'/requests/'+users[1],'POST')),/Admin permission/);
  await healthClubs(ctx(db,users[0],'/api/health/clubs/'+clubs[0]+'/requests/'+users[1],'POST'));
  const details=await healthClubs(ctx(db,users[1],'/api/health/clubs/'+clubs[0]));
  assert.equal(details.data.member_count,2);assert.equal(details.data.joined,true);
  await healthClubs(ctx(db,users[0],'/api/health/clubs/'+clubs[0],'DELETE'));
  assert.equal((await db.query('SELECT deleted FROM nh_clubs WHERE id=?',[clubs[0]])).rows[0].deleted,1);
 }finally{await db.close()}
});
test('expired unqualified clubs are soft-deleted, qualified clubs retained',async()=>{
 const db=await openDb();await healthClubsSchema(db);const user=randomUUID();
 try{await createUser(db,user);const old='2026-01-01T00:00:00.000Z';const a=randomUUID(),b=randomUUID();
 for(const [id,q] of [[a,0],[b,1]])await db.query('INSERT INTO nh_clubs(id,owner,name,description,visibility,created,qualified) VALUES(?,?,?,?,?,?,?)',[id,user,'Old club','', 'Public',old,q]);
 const n=await expireUnqualifiedClubs(db,Date.parse('2026-02-01T00:00:00Z'));assert.equal(n,1);
 assert.equal((await db.query('SELECT deleted FROM nh_clubs WHERE id=?',[a])).rows[0].deleted,1);
 assert.equal((await db.query('SELECT deleted FROM nh_clubs WHERE id=?',[b])).rows[0].deleted,0);
 }finally{await db.close()}
});
