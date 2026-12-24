// Generates EMPTY schema for a future D1 rehearsal, not production migration.
// No secrets, PostgreSQL connections, existing data, Wrangler or network access.
import {DatabaseSync} from 'node:sqlite';
import {openDb} from '../server/core/db.js';
import {healthSocialSchema} from '../server/products/health/social.js';
import {routeSchema} from '../server/products/health/routes.js';
import {athleteSchema} from '../server/products/health/athletes.js';
import {healthInboxSchema} from '../server/products/health/inbox.js';
import {globalSchema} from '../server/products/health/global.js';
import {healthCoachSchema} from '../server/products/health/coach.js';
import {healthCalendarSchema} from '../server/products/health/calendar.js';
import {healthSafetySchema} from '../server/products/health/safety.js';
import {healthImportsSchema} from '../server/products/health/imports.js';
import {healthPrivacySchema} from '../server/products/health/privacy.js';
import {healthClubsSchema} from '../server/products/health/clubs.js';

if(process.env.DATABASE_URL||process.env.NODE_ENV==='production')throw Error('Run only with DATABASE_URL unset and NODE_ENV not production.');
process.env.SQLITE_PATH=':memory:';
const db=await openDb();
try {
  for(const schema of [healthSocialSchema,routeSchema,athleteSchema,healthInboxSchema,globalSchema,healthCoachSchema,healthCalendarSchema,healthSafetySchema,healthImportsSchema,healthPrivacySchema,healthClubsSchema])await schema(db);
  const {rows}=await db.query("SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END,rowid");
  if(!rows.length||rows.some(r=>!['table','index'].includes(r.type)))throw Error('Unexpected schema object; review manually.');
  const statements=rows.map(r=>r.sql+';');
  // New D1-compatible rate-limit schema is deliberately NOT wired to the live
  // Postgres limiter. Atomic, epoch-based logic requires separate testing.
  statements.push('CREATE TABLE veylqon_edge_limits(k TEXT PRIMARY KEY,hits INTEGER NOT NULL,until_ms INTEGER NOT NULL);',
    'CREATE INDEX veylqon_edge_limits_expiry ON veylqon_edge_limits(until_ms);');
  const rehearsal=new DatabaseSync(':memory:');
  try {
    rehearsal.exec('PRAGMA foreign_keys=ON;');
    for(const sql of statements)rehearsal.exec(sql);
    const tableCount=rehearsal.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().n;
    if(tableCount!==rows.filter(x=>x.type==='table').length+1)throw Error('Schema rehearsal table mismatch.');
    if(rehearsal.prepare('PRAGMA foreign_key_check').all().length)throw Error('Rehearsal foreign key check failed.');
    console.error('Local empty SQLite schema rehearsal passed: '+tableCount+' tables.');
    console.log('-- REHEARSAL ONLY: empty schema, no data, no cutover.\n-- D1 transactions and Worker adapter must be migrated and tested separately.\n'+statements.join('\n'));
  }finally{rehearsal.close();}
}finally{await db.close();}
