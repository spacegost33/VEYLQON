import {randomUUID} from 'node:crypto';
import {assert} from '../../core/util.js';
import {coachPlan} from '../../../apps/health-mobile/src/backyard-coach.js';
export async function healthCoachSchema(db){
 await db.query(`CREATE TABLE IF NOT EXISTS nh_coach_history(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,snapshot TEXT NOT NULL,archived TEXT NOT NULL)`);
 await db.query(`CREATE INDEX IF NOT EXISTS nh_coach_history_owner ON nh_coach_history(owner,archived)`);
 await db.query(`CREATE TABLE IF NOT EXISTS nh_coach_plans(id TEXT PRIMARY KEY,owner TEXT NOT NULL UNIQUE REFERENCES nx2_users(id) ON DELETE CASCADE,goal TEXT NOT NULL,days INTEGER NOT NULL,minutes INTEGER NOT NULL,target_km REAL,low_recovery INTEGER NOT NULL DEFAULT 0,schedule TEXT NOT NULL,created TEXT NOT NULL,updated TEXT NOT NULL)`);
}
export default async function healthCoach({db,path,method,user,send,body}){
 if(!path.startsWith('/api/health/coach/'))return false;
 const owner=user.id;
 if(path==='/api/health/coach/history'&&method==='GET'){const rows=(await db.query('SELECT id,snapshot,archived FROM nh_coach_history WHERE owner=? ORDER BY archived DESC LIMIT 30',[owner])).rows;return send({items:rows.map(r=>({...r,plan:JSON.parse(r.snapshot),snapshot:undefined}))});}
 if(path==='/api/health/coach/plan'&&method==='GET'){
  const result=await db.query('SELECT id,goal,days,minutes,target_km,low_recovery,schedule,created,updated FROM nh_coach_plans WHERE owner=?',[owner]);
  const p=result.rows[0];return send({plan:p?{...p,schedule:JSON.parse(p.schedule)}:null});
 }
 if(path==='/api/health/coach/plan'&&method==='PUT'){
  const input=await body();assert(input.confirmed===true,'Confirm plan changes before saving',400);
  assert(['5K','10K','Half Marathon','Marathon','Backyard Ultra','Endurance','General fitness'].includes(input.goal),'Invalid training goal',400);
  assert(Number.isInteger(input.days)&&input.days>=2&&input.days<=6,'Training days must be 2–6',400);
  assert(Number.isInteger(input.minutes)&&input.minutes>=10&&input.minutes<=180,'Session minutes must be 10–180',400);
  assert(typeof input.lowRecovery==='boolean','Recovery selection required',400);
  if(input.goal==='Backyard Ultra')assert(typeof input.targetKm==='number'&&Number.isFinite(input.targetKm)&&input.targetKm>0&&input.targetKm<=1000,'Invalid target distance',400);
  const plan=coachPlan(input),time=new Date().toISOString();
  await db.transaction(async tx=>{
   await tx.query('SELECT id FROM nx2_users WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[owner]);
   const old=(await tx.query('SELECT goal,days,minutes,target_km,low_recovery,schedule,updated FROM nh_coach_plans WHERE owner=?',[owner])).rows[0];
   if(old){await tx.query('INSERT INTO nh_coach_history VALUES(?,?,?,?)',[randomUUID(),owner,JSON.stringify({...old,schedule:JSON.parse(old.schedule)}),time]);const expired=(await tx.query('SELECT id FROM nh_coach_history WHERE owner=? ORDER BY archived DESC,id DESC LIMIT 100 OFFSET 30',[owner])).rows;for(const row of expired)await tx.query('DELETE FROM nh_coach_history WHERE id=? AND owner=?',[row.id,owner]);}
   await tx.query(`INSERT INTO nh_coach_plans(id,owner,goal,days,minutes,target_km,low_recovery,schedule,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET goal=excluded.goal,days=excluded.days,minutes=excluded.minutes,target_km=excluded.target_km,low_recovery=excluded.low_recovery,schedule=excluded.schedule,updated=excluded.updated`,[randomUUID(),owner,plan.goal,plan.days,plan.minutes,plan.backyard?.targetKm||null,plan.lowRecovery?1:0,JSON.stringify(plan.schedule),time,time]);
  });
  return send({ok:true,plan});
 }
 if(path==='/api/health/coach/plan'&&method==='DELETE'){
  await db.query('DELETE FROM nh_coach_plans WHERE owner=?',[owner]);return send({ok:true});
 }
 return false;
}
