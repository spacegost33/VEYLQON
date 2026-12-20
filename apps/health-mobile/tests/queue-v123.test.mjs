import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
test('queue survives failed delivery, is account isolated and cannot be removed by cache purge',async()=>{
 const db=new DatabaseSync(':memory:');
 const wrapper={execSync:s=>db.exec(s),getFirstSync:(s,...a)=>db.prepare(s).get(...a),getAllSync:(s,...a)=>db.prepare(s).all(...a),runSync:(s,...a)=>db.prepare(s).run(...a)};
 const src=readFileSync(new URL('../src/local.js',import.meta.url),'utf8').replace(/^import .*$/gm,'').replace(/export /g,'');
 let calls=0;
 const local=Function('SQLite','request',src+';return {enqueue,pending,flush,remember,read,clear}')({openDatabaseSync:()=>wrapper},async()=>{if(++calls===1)throw Error('Offline');return {id:'one'}});
 local.remember('a','me',{name:'A'});assert.equal(local.read('b','me'),null);
 for(let i=0;i<2;i++)local.enqueue('a',{sessionId:'s1'});
 assert.equal(local.pending('b').length,0);
 assert.equal(await local.flush('a','token'),0);
 local.clear('a');assert.equal(local.pending('a')[0].error,'Offline');
 await Promise.all([local.flush('a','token'),local.flush('a','token')]);
 assert.equal(calls,2);assert.equal(local.pending('a').length,0);db.close()
})
