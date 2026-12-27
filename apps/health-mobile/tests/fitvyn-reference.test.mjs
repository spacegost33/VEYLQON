import test from 'node:test';
import assert from 'node:assert/strict';
import {allSports,catalogSport,catalogSearch,sportTitle,sportDisplay,weekHistory,weekStreak,weekDayMarks,activitySearch,duration,membershipActive,money,routeFilters} from '../src/fitvyn-reference-model.mjs';
test('sport selector covers visible categories and routes native sports only',()=>{
 assert.equal(allSports.length,56); // reference catalog grouped sports
 assert.equal(catalogSport('Trail Run').type,'Run');
 assert.equal(catalogSport('Ride').type,'Cycle');
 assert.equal(catalogSport('Weight Training').gps,false);
 assert.equal(catalogSport('Swim').gps,false);
 assert.equal(catalogSearch('winter').length,1);
 assert.ok(catalogSearch('',true).flatMap(g=>g.items).every(s=>s.gps));
 assert.equal(sportDisplay({type:'Run',title:sportTitle('Trail Run','Evening')}),'Trail Run');
 assert.equal(sportTitle('Trail Run','Trail Run — Evening'),'Trail Run — Evening');
});
test('real week chart excludes future, deleted, invalid and wrong sport records',()=>{
 const a=[{date:'2026-12-21',type:'Run',distance:3,minutes:20},{date:'2026-12-27',type:'Run',distance:2,minutes:10},{date:'2026-12-28',type:'Run',distance:10,minutes:20},{date:'2026-12-22',type:'Cycle',distance:15,minutes:50},{date:'2026-12-20',type:'Run',distance:4,minutes:22},{date:'2026-12-23',type:'Run',distance:50,minutes:20,deleted:true},{date:'bad',type:'Run',distance:20,minutes:20}];
 const w=weekHistory(a,'2026-12-27','Run');assert.equal(w.length,12);assert.deepEqual(w.at(-1),{start:'2026-12-21',end:'2026-12-27',km:5,minutes:30,count:2,gain:null});
 assert.equal(w.at(-2).km,4);assert.equal(weekStreak(a,'2026-12-27'),2);assert.equal(weekDayMarks(a,'2026-12-27').filter(d=>d.done).length,3);
 assert.equal(weekDayMarks(a,'2026-12-27')[0].date,'2026-12-21');
 assert.equal(weekDayMarks(a,'2026-12-27')[6].current,true);
 assert.equal(weekHistory([], '2026-12-27').at(-1).gain,null);
});
test('search and duration maintain precise values',()=>{assert.equal(activitySearch([{type:'Workout',title:'Yoga — Morning',date:'2026-12-26'},{type:'Run',title:'Night Run',date:'2026-12-27'}],'yoga').length,1);assert.equal(duration(71.5),'1h 11m 30s')});
test('membership checks strict server entitlement and expiration',()=>{const now=Date.parse('2026-12-27T00:00:00Z');assert.equal(membershipActive({active:true,expiresAt:'2026-12-28T00:00:00Z'},now),true);assert.equal(membershipActive({active:true,expiresAt:'2026-12-26T00:00:00Z'},now),false);assert.equal(membershipActive({active:'true',expiresAt:'2026-12-28T00:00:00Z'},now),false);assert.equal(membershipActive({active:true,expiresAt:null},now),false);assert.equal(money(1000),'₹10');assert.equal(money(155),'₹1.55')});
test('route filters never fabricate difficulty, surface or elevation',()=>{const r=[{distance:3},{distance:7,elevation:[{m:0},{m:120}],surface:'Paved',difficulty:'Moderate'},{distance:12,elevation:[{m:70},{m:60}],surface:'Unpaved',difficulty:'Easy'}];assert.equal(routeFilters(r,{length:'5–10 km'}).length,1);assert.equal(routeFilters(r,{elevation:'Under 100 m'}).length,1);assert.equal(routeFilters(r,{surface:'Paved'}).length,1);assert.equal(routeFilters(r,{difficulty:'Easy'}).length,1);assert.equal(routeFilters(r,{surface:'Any'}).length,3)});
test('activity list route preview stays normalized and bounded, preserving breaks',async()=>{const {activityPreviewTrace}=await import('../src/fitvyn-reference-model.mjs');const points=Array.from({length:1000},(_,i)=>({lat:12+i*.0001,lon:77+i*.00007,segment:i===500}));const s=activityPreviewTrace(points);assert.ok(s.length<=73);assert.ok(s.some(p=>p.segment));for(const p of s){assert.ok(p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1);assert.equal('lat' in p,false);assert.equal('lon' in p,false)}assert.deepEqual(activityPreviewTrace([]),[])});
