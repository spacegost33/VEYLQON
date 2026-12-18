import {randomUUID} from 'node:crypto';
import {assert} from '../../core/util.js';
import {coachPlan} from '../../../apps/health-mobile/src/backyard-coach.js';
export async function healthCoachSchema(db){
 await db.query(`CREATE TABLE IF NOT EXISTS nh_coach_plans(id TEXT PRIMARY KEY,owner TEXT NOT NULL UNIQUE REFERENCES nx2_users(id) ON DELETE CASCADE,goal TEXT NOT NULL,days INTEGER NOT NULL,minutes INTEGER NOT NULL,target_km REAL,low_recovery INTEGER NOT NULL DEFAULT 0,schedule TEXT NOT NULL,created TEXT NOT NULL,updated TEXT NOT NULL)`);
}
export default async function healthCoach({db,path,method,user,send,body}){
 if(!path.startsWith('/api/health/coach/'))return false;
 const owner=user.id;
 if(path==='/api/health/coach/plan'&&method==='GET'){
  const result=await db.query('SELECT id,goal,days,minutes,target_km,low_recovery,schedule,created,updated FROM nh_coach_plans WHERE owner=?',[owner]);
  const p=result.rows[0];return send({plan:p?{...p,schedule:JSON.parse(p.schedule)}:null});
 }
 if(path==='/api/health/coach/plan'&&method==='PUT'){
  const input=await body();assert(input.confirmed===true,'Confirm plan changes before saving',400);
  assert(['Backyard Ultra','Endurance','General fitness'].includes(input.goal),'Invalid training goal',400);
  assert(Number.isInteger(input.days)&&input.days>=2&&input.days<=6,'Training days must be 2–6',400);
  assert(Number.isInteger(input.minutes)&&input.minutes>=10&&input.minutes<=180,'Session minutes must be 10–180',400);
  assert(typeof input.lowRecovery==='boolean','Recovery selection required',400);
  if(input.goal==='Backyard Ultra')assert(typeof input.targetKm==='number'&&Number.isFinite(input.targetKm)&&input.targetKm>0&&input.targetKm<=1000,'Invalid target distance',400);
  const plan=coachPlan(input),time=new Date().toISOString();
  await db.query(`INSERT INTO nh_coach_plans(id,owner,goal,days,minutes,target_km,low_recovery,schedule,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET goal=excluded.goal,days=excluded.days,minutes=excluded.minutes,target_km=excluded.target_km,low_recovery=excluded.low_recovery,schedule=excluded.schedule,updated=excluded.updated`,[randomUUID(),owner,plan.goal,plan.days,plan.minutes,plan.backyard?.targetKm||null,plan.lowRecovery?1:0,JSON.stringify(plan.schedule),time,time]);
  return send({ok:true,plan});
 }
 if(path==='/api/health/coach/plan'&&method==='DELETE'){
  await db.query('DELETE FROM nh_coach_plans WHERE owner=?',[owner]);return send({ok:true});
 }
 return false;
}
