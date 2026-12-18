import test from 'node:test';import assert from 'node:assert/strict';import {backyardTarget,coachPlan,validateCoachSave} from '../src/backyard-coach.js';
test('300 km target rounds up to 45 full loops',()=>{const r=backyardTarget(300);assert.equal(r.loops,45);assert.equal(r.distanceKm,301.77);assert.equal(r.hours,45)});
test('invalid targets are rejected',()=>{for(const n of [-1,0,1001,NaN])assert.throws(()=>backyardTarget(n))});
test('plan limits weekly training days',()=>{const r=coachPlan({goal:'Backyard Ultra',days:4,minutes:60,targetKm:300});assert.equal(r.schedule.filter(x=>x.minutes>0).length,4);assert.equal(r.backyard.loops,45)});
test('low recovery reduces training volume',()=>{const r=coachPlan({days:6,minutes:90,lowRecovery:true});assert.ok(r.schedule.filter(x=>x.minutes>0).length<=3);assert.ok(r.schedule.every(x=>x.minutes<=20))});
test('invalid duration and frequency rejected',()=>{assert.throws(()=>coachPlan({days:7,minutes:20}));assert.throws(()=>coachPlan({days:3,minutes:500}))});
test('explicit confirmation is required',()=>{assert.throws(()=>validateCoachSave({goal:'Endurance',days:3,minutes:30}));assert.equal(validateCoachSave({goal:'Endurance',days:3,minutes:30,confirmed:true}).days,3)});
