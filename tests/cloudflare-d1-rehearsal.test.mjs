import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('../scripts/rehearse-cloudflare-d1-schema.mjs',import.meta.url));
const env={PATH:process.env.PATH,NODE_ENV:'test'};
test('empty SQLite schema rehearsal contains account, health, seller and separate D1 candidate rate limits',()=>{
 const r=spawnSync(process.execPath,[script],{env,encoding:'utf8',timeout:15000});
 assert.equal(r.status,0,r.stderr);
 assert.match(r.stderr,/Local empty SQLite schema rehearsal passed: \d+ tables/);
 assert.match(r.stdout,/REHEARSAL ONLY/);
 for(const table of ['nx2_users','nx2_sessions','nx2_shop_sellers','nh_social_posts','veylqon_edge_limits']){
  assert.match(r.stdout,new RegExp('CREATE TABLE(?: IF NOT EXISTS)? '+table+'\\('));
 }
 assert.doesNotMatch(r.stdout,/\bINSERT INTO\b|\bDROP TABLE\b|\bGRANT\b/i);
});
test('refuse rehearsal if a database connection or production environment is selected',()=>{
 for(const extra of [{DATABASE_URL:'postgresql://invalid.example/not-used'},{NODE_ENV:'production'}]){
  const r=spawnSync(process.execPath,[script],{env:{...env,...extra},encoding:'utf8',timeout:15000});
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/only with DATABASE_URL unset/);
  assert.equal(r.stdout,'');
 }
});
