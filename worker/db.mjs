import {Client} from 'pg';
import {assert,digest} from '../server/core/util.js';

// One connection per invocation. Never share a socket between Worker requests.
export function adapter(client) {
  let chain=Promise.resolve();
  const enqueue=fn=>{
    const result=chain.then(fn);
    chain=result.catch(()=>{});
    return result;
  };
  async function raw(sql,args=[]){
    let i=0;
    const result=await client.query(sql.replace(/\?/g,()=>'$'+(++i)),args);
    return {rows:result.rows,count:result.rowCount};
  }
  return {
    dialect:'postgres',
    query:(sql,args)=>enqueue(()=>raw(sql,args)),
    transaction:fn=>enqueue(async()=>{
      await raw('BEGIN');
      try {
        const result=await fn({query:raw,dialect:'postgres'});
        await raw('COMMIT');
        return result;
      } catch(error){
        await raw('ROLLBACK');
        throw error;
      }
    })
  };
}

export async function withDatabase(env,fn){
  if(!env.HYPERDRIVE?.connectionString)throw Error('missing binding');
  const client=new Client({connectionString:env.HYPERDRIVE.connectionString,connectionTimeoutMillis:10000,query_timeout:15000});
  client.on('error',()=>console.error('Database connection interrupted'));
  try {await client.connect();return await fn(adapter(client));}
  finally {await client.end().catch(()=>{});}
}

export function limiter(db){
  return async(key,max,windowMs)=>{
    const result=await db.query(`INSERT INTO nova_edge.limits AS l (k,hits,until_at)
      VALUES (?,1,now()+CAST(? AS integer)*interval '1 millisecond')
      ON CONFLICT(k) DO UPDATE SET
      hits=CASE WHEN l.until_at<=now() THEN 1 ELSE LEAST(l.hits+1,1000000) END,
      until_at=CASE WHEN l.until_at<=now() THEN excluded.until_at ELSE l.until_at END
      RETURNING hits`,[digest(key),windowMs]);
    assert(Number(result.rows[0].hits)<=max,'Too many requests, try later',429);
  };
}
