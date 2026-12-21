import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {start} from '../server/index.js';
import {sharedLimiter,objectStore,reconcileFiles,cloudBytes} from '../server/core/platform.js';

test('readiness and reversible file migration with interrupted upload and damaged object',async t=>{
 const a=await start(0),db=a.db;
 t.after(()=>a.close());
 for(const path of ['/live','/ready'])assert.equal((await fetch('http://127.0.0.1:'+a.port+path)).status,200);
 assert.equal(await objectStore({}),null);
 const file={id:'f',data:Buffer.from('test').toString('base64')};
 await db.query("INSERT INTO nx2_users(id,email,name,password,created) VALUES('u','a@example.test','A','x','now')");
 await db.query("INSERT INTO nx2_files(id,owner,name,mime,size,data,created) VALUES('f','u','a','text/plain',4,?,'now')",[file.data]);
 const objects=new Map();
 const store={put:(id,b)=>objects.set(id,b),get:id=>objects.get(id),remove:id=>objects.delete(id)};
 await assert.rejects(reconcileFiles(db,{...store,get:()=>Buffer.from('broken')}));
 assert.equal(await reconcileFiles(db,store),1);
 assert.equal(await reconcileFiles(db,store),0);
 assert.equal((await cloudBytes(db,store,file)).toString(),'test');
 objects.set('f',Buffer.from('tampered'));
 assert.equal((await cloudBytes(db,store,file)).toString(),'test');
 assert.equal(await reconcileFiles(db,store),1);
 await db.query("DELETE FROM nx2_files WHERE id='f'");
 await reconcileFiles(db,store);
 assert.equal(objects.size,0);
});
test('independent API instances enforce one Redis window',{skip:!process.env.TEST_REDIS_URL},async t=>{
 const a=await sharedLimiter(process.env.TEST_REDIS_URL),b=await sharedLimiter(process.env.TEST_REDIS_URL);
 t.after(()=>Promise.all([a.close(),b.close()]));
 for(let i=0;i<50&&(!a.ready()||!b.ready());i++)await new Promise(r=>setTimeout(r,100));
 const key=randomUUID();
 await a.check(key,1,500);
 await assert.rejects(b.check(key,1,500),{status:429});
 await new Promise(r=>setTimeout(r,600));
 await b.check(key,1,500);
});
