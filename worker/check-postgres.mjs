// GitHub Actions only. Fixed disposable local database, never a production URL.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Client} from 'pg';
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
} finally {await admin.end();}
const env={HYPERDRIVE:{connectionString:connectionString.replace('nova_test:disposable','edge_test:temporary')},NOVA_API_ENABLED:'true'};
Object.assign(process.env,{NODE_ENV:'production',APP_ORIGIN:'https://nova-x-ecosystem.pages.dev',
  GMAIL_SENDER:'mail@example.test',GMAIL_CLIENT_ID:'test',GMAIL_CLIENT_SECRET:'test',GMAIL_REFRESH_TOKEN:'test',NOVA_PROXY_SECRET:'a'.repeat(64)});
await withDatabase(env,async db=>{
  const limit=limiter(db);
  await limit('check',1,60000);
  await assert.rejects(limit('check',1,60000),{status:429});
});
for(const path of ['/ready','/api/session']){
  const response=await serve(new Request('https://example.test'+path,{headers:{'cf-connecting-ip':'192.0.2.1'}}),env);
  assert.equal(response.status,200,path);
}
console.log('Restricted PostgreSQL checks passed');
