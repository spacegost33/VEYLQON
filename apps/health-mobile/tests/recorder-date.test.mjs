import test from 'node:test';
import assert from 'node:assert/strict';
import {day} from '../src/recorder-model.js';
import {validDate,weeklyTotals} from '../src/consistency-model.js';
const when=new Date('2026-12-27T23:00:00Z');
test('day retains the chosen timezone at midnight',()=>{
 assert.equal(day('Asia/Kolkata',when),'2026-12-28');
 assert.equal(day('UTC',when),'2026-12-27');
});
test('malformed platform date parts fall back to a valid UTC calendar date',()=>{
 const original=Intl.DateTimeFormat;
 try{
  Intl.DateTimeFormat=function(){return {formatToParts:()=>[{type:'year',value:'2026'},{type:'month',value:'Dec'},{type:'day',value:'27'}]}};
  const date=day('UTC',when);
  assert.equal(date,'2026-12-27');assert.ok(validDate(date));assert.equal(weeklyTotals([],date).length,8);
 }finally{Intl.DateTimeFormat=original}
});
test('one-digit platform date parts are padded and impossible dates rejected',()=>{
 const original=Intl.DateTimeFormat;
 try{
  Intl.DateTimeFormat=function(){return {formatToParts:()=>[{type:'year',value:'2026'},{type:'month',value:'2'},{type:'day',value:'7'}]}};
  assert.equal(day('UTC',when),'2026-02-07');
  Intl.DateTimeFormat=function(){return {formatToParts:()=>[{type:'year',value:'2026'},{type:'month',value:'2'},{type:'day',value:'30'}]}};
  assert.equal(day('UTC',when),'2026-12-27');
 }finally{Intl.DateTimeFormat=original}
});
