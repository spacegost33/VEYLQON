import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import safety,{healthSafetySchema} from '../server/products/health/safety.js';
import calendar,{healthCalendarSchema} from '../server/products/health/calendar.js';
import {healthInboxSchema} from '../server/products/health/inbox.js';
function setup(){
 const sql=new DatabaseSync(':memory:');
 sql.exec("CREATE TABLE nx2_users(id TEXT PRIMARY KEY,username TEXT); INSERT INTO nx2_users VALUES('one','athlete'),('two','friend'),('three','other');CREATE TABLE nh_social_follows(follower TEXT,followed TEXT); INSERT INTO nh_social_follows VALUES('one','two'),('two','one');");
 const db={query:async(q,args=[])=>{const s=sql.prepare(q);return /^SELECT/i.test(q)?{rows:s.all(...args)}:{count:s.run(...args).changes}},transaction:fn=>fn(db)};
 const call=(id,key,data,method)=>{const url=new URL('https://test/api/health/'+key);return (key.startsWith('safety')?safety:calendar)({db,url,user:{id},path:url.pathname,method:method||(data?'POST':'GET'),body:async()=>data,send:x=>x})};
 return {db,call}
}
test('live safety grants one mutual contact only and revokes on stop',async()=>{
 const {db,call}=setup();await healthSafetySchema(db);await healthInboxSchema(db);
 await assert.rejects(call('one','safety/contacts',{name:'other',contact:'@other'}));
 const c=await call('one','safety/contacts',{name:'Friend',contact:'@friend'});
 const s=await call('one','safety/sessions',{minutes:15,contacts:[c.id]});
 const path='safety/sessions/'+s.id+'/';
 await assert.rejects(call('two',path+'position',{lat:1,lon:2}));
 await call('one',path+'position',{lat:12,lon:77});
 assert.equal((await call('two','safety')).incoming[0].lat,12);
 assert.equal((await call('three','safety')).incoming.length,0);
 assert.equal((await call('one',path+'sos',{})).inboxCount,1);
 await call('one',path+'stop',{});
 assert.equal((await call('two','safety')).incoming.length,0);
 await assert.rejects(call('one',path+'position',{lat:1,lon:2}));
});
test('weekly series includes first month, editing is owner restricted',async()=>{
 const {db,call}=setup();await healthCalendarSchema(db);
 const data={date:'2026-12-01',start:'06:30',end:'07:00',sport:'Run',title:'Run',repeat:'Weekly'};
 const {id}=await call('one','calendar',data);
 const edit={...data,id,title:'Faster'};
 await assert.rejects(call('two','calendar',edit));await call('one','calendar',edit);
 const {items}=await call('one','calendar?month=2026-12');
 assert.equal(items.length,5);assert.equal(items[4].title,'Faster');
});
