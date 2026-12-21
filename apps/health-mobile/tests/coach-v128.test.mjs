import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSchedule,validDate,weekOf,sessionsForWeek,planProgress,adjustmentFor} from '../src/coach-schedule.mjs';
const today='2026-12-21';
const input={goal:'10K',days:4,minutes:35,lowRecovery:false,experience:'Intermediate',weekdays:[0,2,4,5],startDate:today,targetDate:'2027-02-14'};
test('plan preserves selected weekdays and covers target date across weeks',()=>{
 const p=buildSchedule(input,today);
 assert.equal(p.weeks,8);assert.deepEqual(p.schedule.filter(s=>s.minutes).map(s=>s.weekday),[0,2,4,5]);assert.equal(weekOf(p,'2026-12-29'),1);assert.equal(sessionsForWeek(p,today,7).at(-1).date,'2027-02-14');
});
test('partial weeks exclude sessions outside plan dates',()=>{const p=buildSchedule({...input,startDate:'2026-12-23'},today);assert.equal(sessionsForWeek(p,today,0)[0].outside,true);assert.equal(sessionsForWeek(p,today,0)[2].outside,false)});
test('completion only counts matching recorded days not fake GPS or future/duplicate workouts',()=>{
 const p=buildSchedule(input,today);
 const list=[{date:today,type:'Run',minutes:10},{date:today,type:'Run',minutes:20},{date:today,type:'Cycle',minutes:50},{date:'2026-12-23',type:'Run',minutes:30},{date:today,type:'Run',minutes:0}];
 const progress=planProgress(p,today,list);assert.equal(progress.done,1);assert.equal(progress.total,32);assert.equal(progress.weekDone,1);assert.equal(progress.weekTotal,4);
});
test('validation rejects overflowing dates, invalid weekdays and excessive targets',()=>{
 assert.equal(validDate('2026-02-30'),false);
 for(const v of [{targetDate:'2026-12-20'},{targetDate:'2028-01-01'},{weekdays:[0,0,2,4]},{weekdays:[0,2,4,8]},{experience:'Unknown'}])assert.throws(()=>buildSchedule({...input,...v},today));
});
test('gentle recovery and beginner schedule cap session duration',()=>{
 const p=buildSchedule({...input,minutes:150,experience:'Beginner'},today);assert.ok(p.schedule.every(x=>x.minutes<=30));
 const gentle=buildSchedule({...input,lowRecovery:true,minutes:90},today);assert.ok(gentle.schedule.every(x=>x.minutes<=20));assert.ok(gentle.schedule.filter(s=>s.minutes).length<=3);
 assert.equal(adjustmentFor({id:'x',goal:'10K',days:4,minutes:35}).basePlanId,'x');assert.equal(adjustmentFor({low_recovery:1}),null);
});
