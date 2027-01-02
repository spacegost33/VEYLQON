import {skilqonSchema} from '../products/learn/skilqon-schema.js';
import {fitvynConsumerSchema} from '../products/health/fitvyn-consumer-schema.js';
import {fitvynSchema} from '../products/health/fitvyn-membership.js';
import {bookvynSchema} from '../products/store/bookvyn.mjs';
import {airWorkflowSchema} from '../products/ai/air-workflows.js';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {sellerTable,sellerIndexes} from '../products/store/sellers.js';
export async function openDb() {
    let query, close, dialect, transaction;
    if (process.env.DATABASE_URL) {
        const { Pool } = await import('pg');
        const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 10000 });
        const pgQuery = client => async (sql, args = []) => { let i = 0; const result = await client.query(sql.replace(/\?/g, () => `$${++i}`), args); return { rows: result.rows, count: result.rowCount }; };
        query = pgQuery(pool);
        transaction = async work => { const client=await pool.connect(); try { await client.query('BEGIN'); const result=await work({query:pgQuery(client),dialect:'postgres'}); await client.query('COMMIT'); return result; } catch(e){await client.query('ROLLBACK');throw e;} finally{client.release();} };
        close = () => pool.end();
        dialect = 'postgres';
    }
    else {
        if (process.env.NODE_ENV === 'production')
            throw Error('DATABASE_URL is required in production');
        const db = new DatabaseSync(process.env.SQLITE_PATH || 'nova.sqlite');
        db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
        const rawQuery = async (sql, args = []) => { const stmt = db.prepare(sql); if (/^\s*(SELECT|WITH|PRAGMA)/i.test(sql) || /RETURNING\s/i.test(sql))
            return { rows: stmt.all(...args), count: 0 }; const r = stmt.run(...args); return { rows: [], count: Number(r.changes) }; };
        // Serialize local operations so a transaction cannot interleave with another request.
        let queue=Promise.resolve();
        const enqueue=work=>{const pending=queue.then(work);queue=pending.catch(()=>{});return pending;};
        query=(...args)=>enqueue(()=>rawQuery(...args));
        transaction=work=>enqueue(async()=>{db.exec('BEGIN IMMEDIATE');try{const result=await work({query:rawQuery,dialect:'sqlite'});db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}});
        close = async () => {await queue;db.close();};
        dialect = 'sqlite';
    }
    const statements = [
        `CREATE TABLE IF NOT EXISTS nx2_users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,name TEXT NOT NULL,created TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS nx2_admins(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE)`,
        `CREATE TABLE IF NOT EXISTS nx2_sessions(token TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,expires TEXT NOT NULL,created TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS nx2_records(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,kind TEXT NOT NULL,data TEXT NOT NULL,created TEXT NOT NULL,updated TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,deleted INTEGER NOT NULL DEFAULT 0)`,
        `CREATE TABLE IF NOT EXISTS nx2_note_versions(id TEXT PRIMARY KEY,record_id TEXT NOT NULL REFERENCES nx2_records(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,body TEXT NOT NULL,created TEXT NOT NULL)`,
        `CREATE INDEX IF NOT EXISTS nx2_records_owner_kind ON nx2_records(owner,kind,deleted)`,
        `CREATE TABLE IF NOT EXISTS nx2_files(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,data TEXT NOT NULL,created TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS nx2_shares(file_id TEXT NOT NULL REFERENCES nx2_files(id) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,PRIMARY KEY(file_id,recipient))`,
        `CREATE TABLE IF NOT EXISTS nx2_messages(id TEXT PRIMARY KEY,sender TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,body TEXT NOT NULL,created TEXT NOT NULL,read_at TEXT)`,
        `CREATE INDEX IF NOT EXISTS nx2_messages_pair ON nx2_messages(sender,recipient,created)`,
        `CREATE TABLE IF NOT EXISTS nx2_rooms(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,guest TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,title TEXT NOT NULL,created TEXT NOT NULL,status TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS nx2_signals(id TEXT PRIMARY KEY,room TEXT NOT NULL REFERENCES nx2_rooms(id) ON DELETE CASCADE,sender TEXT NOT NULL,body TEXT NOT NULL,created TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS nx2_listings(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,title TEXT NOT NULL,description TEXT NOT NULL,kind TEXT NOT NULL,price INTEGER NOT NULL,file_id TEXT REFERENCES nx2_files(id) ON DELETE SET NULL,active INTEGER NOT NULL,created TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS nx2_orders(id TEXT PRIMARY KEY,buyer TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,seller TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,listing TEXT REFERENCES nx2_listings(id) ON DELETE SET NULL,title TEXT NOT NULL,price INTEGER NOT NULL,status TEXT NOT NULL,tracking TEXT NOT NULL,created TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS nx2_keys(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,digest TEXT UNIQUE NOT NULL,label TEXT NOT NULL,created TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS nx2_blocks(owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,blocked TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,PRIMARY KEY(owner,blocked))`,
        `CREATE TABLE IF NOT EXISTS nx2_groups(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,title TEXT NOT NULL,description TEXT NOT NULL,created TEXT NOT NULL)`,
        `CREATE TABLE IF NOT EXISTS nx2_members(group_id TEXT NOT NULL REFERENCES nx2_groups(id) ON DELETE CASCADE,member TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,PRIMARY KEY(group_id,member))`,
        `CREATE TABLE IF NOT EXISTS nx2_posts(id TEXT PRIMARY KEY,group_id TEXT NOT NULL REFERENCES nx2_groups(id) ON DELETE CASCADE,author TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,body TEXT NOT NULL,created TEXT NOT NULL)`
    ];
    for (const s of statements)
        await query(s);
    for(const s of skilqonSchema) await query(s);
    await query(`CREATE TABLE IF NOT EXISTS nx2_folders(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,parent TEXT NOT NULL DEFAULT '',name TEXT NOT NULL,created TEXT NOT NULL)`);
    await query('CREATE INDEX IF NOT EXISTS nx2_folders_owner ON nx2_folders(owner,parent)');
    // Additive migration; preserve original identities, records and sessions.
    const additions={username:'TEXT',phone:'TEXT',dob:'TEXT',gender:'TEXT',timezone:"TEXT DEFAULT 'UTC'",address:'TEXT',occupation:'TEXT',country:'TEXT',state:'TEXT',city:'TEXT',language:'TEXT',visibility:"TEXT DEFAULT 'Private'",email_verified:'INTEGER DEFAULT 0',email_required:'INTEGER DEFAULT 0',username_changed:'TEXT',home_services:'TEXT',avatar:'TEXT'};
    for(const [table,cols] of [['nx2_users',additions],['nx2_sessions',{device:'TEXT',public_id:'TEXT'}],['nx2_files',{folder:"TEXT DEFAULT ''",starred:'INTEGER DEFAULT 0',archived:'INTEGER DEFAULT 0',updated:'TEXT'}],['nx2_folders',{starred:'INTEGER DEFAULT 0',updated:'TEXT'}],['nx2_messages',{reply_to:'TEXT',edited:'TEXT',removed:'INTEGER NOT NULL DEFAULT 0',client_id:'TEXT'}],['nx2_groups',{kind:"TEXT NOT NULL DEFAULT 'Community'"}],['nx2_rooms',{mode:"TEXT NOT NULL DEFAULT 'Video'",scheduled_at:'TEXT',agenda:"TEXT NOT NULL DEFAULT ''",accepted_at:'TEXT',closed_at:'TEXT',host_joined:'TEXT',guest_joined:'TEXT'}],['nx2_listings',{category:"TEXT NOT NULL DEFAULT 'Other'",stock:'INTEGER',updated:'TEXT',fulfillment:"TEXT NOT NULL DEFAULT 'legacy'"}]]){
      const known=dialect==='sqlite'?(await query('PRAGMA table_info('+table+')')).rows.map(x=>x.name):[];
      for(const [name,type] of Object.entries(cols)){
        if(dialect==='postgres')await query('ALTER TABLE '+table+' ADD COLUMN IF NOT EXISTS '+name+' '+type);
        else if(!known.includes(name))await query('ALTER TABLE '+table+' ADD COLUMN '+name+' '+type);
      }
    }
    await query("UPDATE nx2_rooms SET status='Closed',closed_at=? WHERE status='Open' AND accepted_at IS NULL",[new Date().toISOString()]);
    await query("DELETE FROM nx2_signals WHERE room IN (SELECT id FROM nx2_rooms WHERE status='Closed' OR status='Declined')");
    await query(sellerTable);
    for (const sql of sellerIndexes) await query(sql);
    await query('CREATE TABLE IF NOT EXISTS nx2_store_reviews(listing TEXT NOT NULL REFERENCES nx2_listings(id) ON DELETE CASCADE,buyer TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,rating INTEGER NOT NULL,body TEXT NOT NULL,updated TEXT NOT NULL,PRIMARY KEY(listing,buyer))');
    await query('CREATE TABLE IF NOT EXISTS nx2_file_access(owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,file_id TEXT NOT NULL REFERENCES nx2_files(id) ON DELETE CASCADE,accessed TEXT NOT NULL,PRIMARY KEY(owner,file_id))');
    await query('CREATE UNIQUE INDEX IF NOT EXISTS nx2_message_client ON nx2_messages(sender,client_id)');
    await query('CREATE TABLE IF NOT EXISTS nx2_chat_prefs(owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,peer TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,pinned INTEGER NOT NULL DEFAULT 0,archived INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(owner,peer))');
    await query('CREATE TABLE IF NOT EXISTS nx2_reactions(message TEXT NOT NULL REFERENCES nx2_messages(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,reaction TEXT NOT NULL,PRIMARY KEY(message,owner))');
    await query('CREATE UNIQUE INDEX IF NOT EXISTS nx2_username_unique ON nx2_users(username)');
    await query('CREATE UNIQUE INDEX IF NOT EXISTS nx2_phone_unique ON nx2_users(phone)');
    // Assign separate public revocation handles, never expose session token hashes.
    const legacy=(await query('SELECT token FROM nx2_sessions WHERE public_id IS NULL')).rows;
    for(const r of legacy)await query('UPDATE nx2_sessions SET public_id=? WHERE token=?',[randomUUID(),r.token]);
    await query('CREATE TABLE IF NOT EXISTS nx2_login_activity(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,device TEXT NOT NULL,created TEXT NOT NULL)');
    await query('CREATE TABLE IF NOT EXISTS nx2_mail_tokens(token TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,kind TEXT NOT NULL,expires TEXT NOT NULL)');
    await query('CREATE TABLE IF NOT EXISTS nx2_mobile_code_limits(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,attempts INTEGER NOT NULL DEFAULT 0,last_sent TEXT)');
    await query('CREATE TABLE IF NOT EXISTS nx2_reset_code_limits(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,attempts INTEGER NOT NULL DEFAULT 0,last_sent TEXT)');
    await query('CREATE UNIQUE INDEX IF NOT EXISTS nx2_session_public_id_unique ON nx2_sessions(public_id)');
    await query('CREATE UNIQUE INDEX IF NOT EXISTS nx2_mail_owner_kind_unique ON nx2_mail_tokens(owner,kind)');
    // Community holiday decisions and per-device Web Push registrations (additive).
    for(const sql of [
      `CREATE TABLE IF NOT EXISTS nx2_holiday_proposals(id TEXT PRIMARY KEY,title TEXT NOT NULL,title_key TEXT NOT NULL,day TEXT NOT NULL,scope TEXT NOT NULL,country TEXT NOT NULL,state TEXT NOT NULL,created TEXT NOT NULL,closes TEXT NOT NULL,status TEXT NOT NULL,UNIQUE(day,scope,country,state,title_key))`,
      `CREATE TABLE IF NOT EXISTS nx2_holiday_sponsors(proposal TEXT NOT NULL REFERENCES nx2_holiday_proposals(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,created TEXT NOT NULL,PRIMARY KEY(proposal,owner))`,
      `CREATE TABLE IF NOT EXISTS nx2_holiday_votes(proposal TEXT NOT NULL REFERENCES nx2_holiday_proposals(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,choice TEXT NOT NULL,PRIMARY KEY(proposal,owner))`,
      `CREATE TABLE IF NOT EXISTS nx2_push_config(id TEXT PRIMARY KEY,data TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS nx2_push_devices(endpoint TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,session TEXT NOT NULL REFERENCES nx2_sessions(token) ON DELETE CASCADE,subscription TEXT NOT NULL,created TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS nx2_push_delivery(endpoint TEXT NOT NULL REFERENCES nx2_push_devices(endpoint) ON DELETE CASCADE,tag TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(endpoint,tag))`
    ])await query(sql);
    await query('CREATE TABLE IF NOT EXISTS nx2_object_mirrors(id TEXT PRIMARY KEY,digest TEXT)');
    await query('CREATE INDEX IF NOT EXISTS nx2_files_owner_created_v130 ON nx2_files(owner,created)');
    for(const sql of bookvynSchema)await query(sql);
    for(const sql of airWorkflowSchema)await query(sql);
    for(const sql of fitvynSchema)await query(sql);
    for(const sql of fitvynConsumerSchema)await query(sql);
    return { query, close, dialect, transaction };
}
