// GitHub Actions only. Fixed disposable local database, never a production URL.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Client} from 'pg';
import {digest,secret,now} from '../server/core/util.js';
import {start} from '../server/index.js';
import {limiter,withDatabase} from './db.mjs';
import {serve} from './index.mjs';

assert.equal(process.env.GITHUB_ACTIONS,'true');
const connectionString='postgresql://nova_test:disposable@127.0.0.1:5432/nova_test';
process.env.DATABASE_URL=connectionString;
const app=await start(0);
await app.close();
const admin=new Client({connectionString});
await admin.connect();
try {
  await admin.query("CREATE ROLE edge_test LOGIN PASSWORD 'temporary'");
  const access=await readFile(new URL('./access.sql',import.meta.url),'utf8');
  await admin.query(access.replaceAll('REPLACE_WITH_HYPERDRIVE_ROLE','edge_test'));
  const migration=await readFile(new URL('./migrations/veylqon-fitvyn.sql',import.meta.url),'utf8');
  await admin.query(migration); // additive and idempotent with openDb
  await admin.query(await readFile(new URL('./migrations/veylqon-fitvyn-admin-management.sql',import.meta.url),'utf8'));
  await admin.query(await readFile(new URL('./migrations/veylqon-fitvyn-consumer.sql',import.meta.url),'utf8'));
  const fitvynAccess=await readFile(new URL('./fitvyn-access.sql',import.meta.url),'utf8');
  await admin.query(fitvynAccess.replaceAll('REPLACE_WITH_HYPERDRIVE_ROLE','edge_test'));
  const consumerAccess=await readFile(new URL('./fitvyn-consumer-access.sql',import.meta.url),'utf8');
  await admin.query(consumerAccess.replaceAll('REPLACE_WITH_HYPERDRIVE_ROLE','edge_test'));
  const sqMigration=await readFile(new URL('./migrations/veylqon-skilqon.sql',import.meta.url),'utf8');
  await admin.query(sqMigration); await admin.query(sqMigration);
  const sqAccess=await readFile(new URL('./skilqon-access.sql',import.meta.url),'utf8');
  await admin.query(sqAccess.replaceAll('REPLACE_WITH_HYPERDRIVE_ROLE','edge_test'));
  const operator='disposable-fitvyn-owner';
  await admin.query('INSERT INTO nx2_users(id,email,password,name,created,email_verified) VALUES($1,$2,$3,$4,$5,1)',[operator,'fitvyn-owner@example.test','not-a-password','Disposable operator',now()]);
  const bootstrap=await readFile(new URL('./migrations/fitvyn-admin-bootstrap.manual.sql',import.meta.url),'utf8');
  const script=bootstrap.replace('REPLACE_WITH_VERIFIED_EXISTING_USER_ID',operator).replace('REPLACE_WITH_64_HEX_TOKEN_SHA256',digest(secret()));
  await admin.query(script);
  assert.equal((await admin.query("SELECT status FROM fv_admin_members WHERE owner=$1",[operator])).rows[0].status,'pending');
  await assert.rejects(admin.query(script),/already been provisioned/);
  await admin.query('ROLLBACK');
} finally {await admin.end();}
const env={HYPERDRIVE:{connectionString:connectionString.replace('nova_test:disposable','edge_test:temporary')},NOVA_API_ENABLED:'true'};
Object.assign(process.env,{NODE_ENV:'production',APP_ORIGIN:'https://nova-x-ecosystem.pages.dev',
  GMAIL_SENDER:'mail@example.test',GMAIL_CLIENT_ID:'test',GMAIL_CLIENT_SECRET:'test',GMAIL_REFRESH_TOKEN:'test',NOVA_PROXY_SECRET:'a'.repeat(64)});
await withDatabase(env,async db=>{
  assert.equal(Number((await db.query('SELECT price_paise FROM fv_plan WHERE singleton=1')).rows[0].price_paise),1000);
  assert.equal((await db.query('SELECT status FROM fv_admin_members')).rows[0].status,'pending');
  assert.equal(Number((await db.query('SELECT count(*) AS n FROM nh_fitvyn_preferences')).rows[0].n),0);
  assert.equal(Number((await db.query('SELECT count(*) AS n FROM fv_catalogue')).rows[0].n),0);
  await assert.rejects(db.query('UPDATE fv_admin_bootstrap SET owner=?',[secret()]),{code:'42501'});
  await assert.rejects(db.query('DELETE FROM fv_admin_audit'),{code:'42501'});
  assert.equal(Number((await db.query('SELECT count(*) AS n FROM sq_profiles')).rows[0].n),0);
  assert.equal(Number((await db.query('SELECT count(*) AS n FROM sq_content')).rows[0].n),0);
  await assert.rejects(db.query("INSERT INTO sq_admin(owner,role,enabled,created) VALUES(?,'owner',1,?)",['disposable-fitvyn-owner',now()]),{code:'42501'});
  await assert.rejects(db.query('DELETE FROM sq_audit'),{code:'42501'});
  // Verify the new free-launch policy in the restricted Hyperdrive role.
  assert.equal(Number((await db.query('SELECT count(*) AS n FROM sq_commerce_settings')).rows[0].n),0);
  const policy=JSON.stringify({planned:{paidCourses:false,paidCoaching:false,subscriptions:false,trainerPayouts:false},active:{paidCourses:false,paidCoaching:false,subscriptions:false,trainerPayouts:false},refund:{windowDays:0,allowUnstartedCourse:false,allowCoachingCancellation:false,allowSubscriptionCancellation:false}});
  await db.query('INSERT INTO sq_commerce_settings(key,data,revision,updated) VALUES(?,?,0,?)',['launch',policy,now()]);
  await db.query('UPDATE sq_commerce_settings SET revision=revision+1 WHERE key=?',['launch']);
  assert.equal(Number((await db.query('SELECT revision FROM sq_commerce_settings WHERE key=?',['launch'])).rows[0].revision),1);
  await assert.rejects(db.query('DELETE FROM sq_commerce_settings'),{code:'42501'});

  const limit=limiter(db);
  await limit('check',1,60000);
  await assert.rejects(limit('check',1,60000),{status:429});
});
for(const path of ['/ready','/api/session']){
  const response=await serve(new Request('https://example.test'+path,{headers:{'cf-connecting-ip':'192.0.2.1'}}),env);
  assert.equal(response.status,200,path);
}
console.log('Restricted PostgreSQL checks passed');
